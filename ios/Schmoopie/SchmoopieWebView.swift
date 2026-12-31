import Combine
import Foundation
import LocalAuthentication
import SwiftUI
import UIKit
import WebKit

@MainActor
final class SchmoopieWebViewModel: ObservableObject {
  @Published var isLoading = true
  @Published var hasInitialLoadCompleted = false
  @Published var errorMessage: String?
  @Published var activeOrigin = SchmoopieConfig.primaryOrigin

  private var triedFallback = false
  fileprivate weak var webView: WKWebView?
  private let authSession = SchmoopieAuthSession()
  private var pendingURLBeforeReady: URL?
  fileprivate var pendingSharedPhotosJSON: String?
  private var cancellables = Set<AnyCancellable>()

  init() {
    NotificationCenter.default.publisher(for: .schmoopiePushStateDidChange)
      .receive(on: DispatchQueue.main)
      .sink { [weak self] note in
        guard let self else { return }
        let permission = (note.userInfo?["permission"] as? String) ?? SchmoopiePushManager.shared.permissionStatus
        let token = (note.userInfo?["token"] as? String) ?? SchmoopiePushManager.shared.fcmToken
        let error = note.userInfo?["error"] as? String
        self.dispatchNativePushState(permission: permission, token: token, error: error)
      }
      .store(in: &cancellables)

    NotificationCenter.default.publisher(for: .schmoopieOpenNotificationHref)
      .receive(on: DispatchQueue.main)
      .sink { [weak self] note in
        guard let self,
              let href = note.userInfo?["href"] as? String,
              let targetURL = URL(string: "\(self.activeOrigin)\(href)")
        else { return }
        _ = SchmoopiePushManager.shared.consumePendingNotificationHref()
        self.errorMessage = nil
        if self.webView == nil {
          self.pendingURLBeforeReady = targetURL
          return
        }
        self.load(url: targetURL)
      }
      .store(in: &cancellables)
  }

  func loadInitialURL() {
    var target = pendingURLBeforeReady
    if target == nil,
       let pendingHref = SchmoopiePushManager.shared.consumePendingNotificationHref(),
       let pushURL = URL(string: "\(activeOrigin)\(pendingHref)")
    {
      target = pushURL
    }
    pendingURLBeforeReady = nil
    errorMessage = nil
    isLoading = true
    load(url: target ?? SchmoopieConfig.primaryURL)
  }

  func retry() {
    errorMessage = nil
    isLoading = true
    let retryURL = webView?.url ?? URL(string: activeOrigin) ?? SchmoopieConfig.primaryURL
    load(url: retryURL)
  }

  func handleIncomingURL(_ incomingURL: URL) {
    guard let resolved = SharePayloadStore.resolveIncomingDeepLink(
      incomingURL,
      activeOrigin: activeOrigin
    ) else { return }

    errorMessage = nil
    if webView == nil {
      pendingURLBeforeReady = resolved
      return
    }
    load(url: resolved)
  }

  func startGoogleSignIn() {
    authSession.startGoogleSignIn(activeOrigin: activeOrigin) { [weak self] resolvedURL in
      guard let self else { return }
      self.errorMessage = nil
      self.load(url: resolvedURL)
    }
  }

  func startAppleSignIn() {
    authSession.startAppleSignIn(activeOrigin: activeOrigin) { [weak self] resolvedURL in
      guard let self else { return }
      self.errorMessage = nil
      self.load(url: resolvedURL)
    }
  }

  func startPasskeySignIn() {
    authSession.startPasskeySignIn(activeOrigin: activeOrigin) { [weak self] resolvedURL in
      guard let self else { return }
      self.errorMessage = nil
      self.load(url: resolvedURL)
    }
  }

  func startPasskeySetup(setupToken: String) {
    guard !setupToken.isEmpty else { return }
    authSession.startPasskeySetup(setupToken: setupToken, activeOrigin: activeOrigin) { [weak self] resolvedURL in
      guard let self else { return }
      self.errorMessage = nil
      self.load(url: resolvedURL)
    }
  }

  func openExternalUrl(_ raw: String) {
    guard let url = URL(string: raw) else { return }
    UIApplication.shared.open(url)
  }

  func openPrivateSnap(
    messageId: String,
    dataUrl: String,
    durationSeconds: Int,
    senderName: String,
    caption: String
  ) {
    let base64Part: String
    if let commaIndex = dataUrl.firstIndex(of: ",") {
      base64Part = String(dataUrl[dataUrl.index(after: commaIndex)...])
    } else {
      base64Part = dataUrl
    }
    guard let imgData = Data(base64Encoded: base64Part, options: .ignoreUnknownCharacters),
          let image = UIImage(data: imgData)
    else { return }

    let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
    var top = scenes.flatMap(\.windows).first(where: { $0.isKeyWindow })?.rootViewController
    while let presented = top?.presentedViewController {
      top = presented
    }
    guard let presenter = top else { return }

    let viewer = SchmoopieSnapViewerController(
      messageId: messageId,
      image: image,
      durationSeconds: durationSeconds,
      senderName: senderName,
      caption: caption
    ) { [weak self] flaggedMessageId in
      self?.dispatchSnapScreenshotAlert(messageId: flaggedMessageId)
    }
    presenter.present(viewer, animated: true)
  }

  private func dispatchSnapScreenshotAlert(messageId: String) {
    let escaped = messageId
      .replacingOccurrences(of: "\\", with: "\\\\")
      .replacingOccurrences(of: "'", with: "\\'")
    let js = "window.dispatchEvent(new CustomEvent('schmoopie:snap-screenshot', { detail: { messageId: '\(escaped)' } }));"
    webView?.evaluateJavaScript(js, completionHandler: nil)
  }

  static func currentAppVersion() -> String {
    let short = Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "1.2.9"
    let build = Bundle.main.infoDictionary?["CFBundleVersion"] as? String ?? "1"
    return "\(short) (\(build))"
  }

  static func currentBiometricAvailability() -> String {
    let context = LAContext()
    var error: NSError?
    if context.canEvaluatePolicy(.deviceOwnerAuthentication, error: &error) {
      return "available"
    }
    if let laError = error as? LAError,
       laError.code == .biometryNotEnrolled || laError.code == .passcodeNotSet
    {
      return "none"
    }
    return "unavailable"
  }

  func authenticateBiometrics(reason: String) {
    let context = LAContext()
    var error: NSError?
    guard context.canEvaluatePolicy(.deviceOwnerAuthentication, error: &error) else {
      dispatchBiometricResult(success: false, error: error?.localizedDescription ?? "Biometrics unavailable.")
      return
    }
    context.evaluatePolicy(.deviceOwnerAuthentication, localizedReason: reason.isEmpty ? "Unlock Schmoopie" : reason) { [weak self] success, evalError in
      Task { @MainActor in
        self?.dispatchBiometricResult(
          success: success,
          error: success ? nil : (evalError?.localizedDescription ?? "Authentication cancelled.")
        )
      }
    }
  }

  private func dispatchBiometricResult(success: Bool, error: String? = nil) {
    guard let webView else { return }
    var payload: [String: Any] = ["success": success]
    if let error, !error.isEmpty {
      payload["error"] = error
    }
    guard let data = try? JSONSerialization.data(withJSONObject: payload),
          let json = String(data: data, encoding: .utf8)
    else { return }
    let js = "window.dispatchEvent(new CustomEvent('schmoopie:biometric-result', { detail: \(json) }));"
    webView.evaluateJavaScript(js, completionHandler: nil)
  }

  func requestNativePushPermission() {
    SchmoopiePushManager.shared.requestAuthorization()
  }

  func dispatchNativePushState(permission: String, token: String, error: String? = nil) {
    guard let webView else { return }
    var payload: [String: Any] = [
      "permission": permission,
      "token": token,
    ]
    if let error, !error.isEmpty {
      payload["error"] = error
    }
    guard let data = try? JSONSerialization.data(withJSONObject: payload),
          let json = String(data: data, encoding: .utf8)
    else { return }

    let escapedPerm = permission.replacingOccurrences(of: "'", with: "\\'")
    let escapedTok = token.replacingOccurrences(of: "'", with: "\\'")
    let js = """
    window.__schmoopiePushStatus = '\(escapedPerm)';
    window.__schmoopiePushToken = '\(escapedTok)';
    window.dispatchEvent(new CustomEvent('schmoopie:native-push-token', { detail: \(json) }));
    """
    webView.evaluateJavaScript(js, completionHandler: nil)
  }

  func attachWebView(_ webView: WKWebView) {
    self.webView = webView
    loadInitialURL()
  }

  func tryFallbackIfNeeded(failingURL: URL?) -> Bool {
    guard !triedFallback,
          let failing = failingURL?.absoluteString,
          failing.hasPrefix(SchmoopieConfig.primaryOrigin)
    else { return false }

    triedFallback = true
    activeOrigin = SchmoopieConfig.fallbackOrigin
    errorMessage = nil
    isLoading = true
    load(url: SchmoopieConfig.fallbackURL)
    return true
  }

  private func load(url: URL) {
    guard let webView else {
      pendingURLBeforeReady = url
      return
    }

    // If incoming share includes photos, stage one-shot payload to inject on page finish
    if let components = URLComponents(url: url, resolvingAgainstBaseURL: false),
       components.queryItems?.contains(where: { $0.name == "sharePhotos" && $0.value == "1" }) == true
    {
      pendingSharedPhotosJSON = SharePayloadStore.consumePendingPhotosJSON()
    }

    webView.load(URLRequest(url: url))
  }

  fileprivate func flushPendingSharedPhotosIfNeeded(into webView: WKWebView) {
    guard let json = pendingSharedPhotosJSON else { return }
    pendingSharedPhotosJSON = nil
    let escaped = json
      .replacingOccurrences(of: "\\", with: "\\\\")
      .replacingOccurrences(of: "'", with: "\\'")
      .replacingOccurrences(of: "\n", with: "\\n")
      .replacingOccurrences(of: "\r", with: "")

    let scriptSource = "window.__schmoopiePendingSharedPhotos = '\(escaped)';"
    webView.evaluateJavaScript(scriptSource, completionHandler: nil)
  }
}

struct SchmoopieWebView: UIViewRepresentable {
  @ObservedObject var viewModel: SchmoopieWebViewModel

  func makeCoordinator() -> Coordinator {
    Coordinator(viewModel: viewModel)
  }

  func makeUIView(context: Context) -> WKWebView {
    let config = WKWebViewConfiguration()
    config.allowsInlineMediaPlayback = true
    config.mediaTypesRequiringUserActionForPlayback = []
    config.defaultWebpagePreferences.allowsContentJavaScript = true

    let contentController = WKUserContentController()
    contentController.add(context.coordinator, name: "SchmoopieIOS")

    // Expose window.SchmoopieIOS at document start for mobile-app detection,
    // native Google Sign-In via ASWebAuthenticationSession, shared photo handoff,
    // and native iOS push notification hooks.
    let initialPerm = SchmoopiePushManager.shared.permissionStatus.replacingOccurrences(of: "'", with: "\\'")
    let initialToken = SchmoopiePushManager.shared.fcmToken.replacingOccurrences(of: "'", with: "\\'")
    let initialBio = SchmoopieWebViewModel.currentBiometricAvailability()
    let appVersion = SchmoopieWebViewModel.currentAppVersion().replacingOccurrences(of: "'", with: "\\'")
    let bridgeJS = """
    (function() {
      window.__schmoopiePushStatus = window.__schmoopiePushStatus || '\(initialPerm)';
      window.__schmoopiePushToken = window.__schmoopiePushToken || '\(initialToken)';
      window.__schmoopieBiometricStatus = '\(initialBio)';
      window.SchmoopieIOS = {
        platform: 'ios',
        getAppVersion: function() {
          return '\(appVersion)';
        },
        startGoogleSignIn: function() {
          try {
            window.webkit.messageHandlers.SchmoopieIOS.postMessage({ action: 'startGoogleSignIn' });
          } catch (e) {}
        },
        startAppleSignIn: function() {
          try {
            window.webkit.messageHandlers.SchmoopieIOS.postMessage({ action: 'startAppleSignIn' });
          } catch (e) {}
        },
        startPasskeySignIn: function() {
          try {
            window.webkit.messageHandlers.SchmoopieIOS.postMessage({ action: 'startPasskeySignIn' });
          } catch (e) {}
        },
        startPasskeySetup: function(setupToken) {
          try {
            window.webkit.messageHandlers.SchmoopieIOS.postMessage({ action: 'startPasskeySetup', setupToken: setupToken || '' });
          } catch (e) {}
        },
        openExternalUrl: function(url) {
          try {
            window.webkit.messageHandlers.SchmoopieIOS.postMessage({ action: 'openExternalUrl', url: url || '' });
          } catch (e) {}
        },
        isBiometricAvailable: function() {
          return window.__schmoopieBiometricStatus || 'unavailable';
        },
        authenticateBiometrics: function(reason) {
          try {
            window.webkit.messageHandlers.SchmoopieIOS.postMessage({ action: 'authenticateBiometrics', reason: reason || 'Unlock Schmoopie' });
          } catch (e) {}
        },
        consumePendingSharedPhotos: function() {
          var raw = window.__schmoopiePendingSharedPhotos || '[]';
          window.__schmoopiePendingSharedPhotos = '[]';
          return raw;
        },
        getNativePushStatus: function() {
          return window.__schmoopiePushStatus || 'default';
        },
        getNativePushToken: function() {
          return window.__schmoopiePushToken || '';
        },
        requestNativePushPermission: function() {
          try {
            window.webkit.messageHandlers.SchmoopieIOS.postMessage({ action: 'requestNativePushPermission' });
          } catch (e) {}
        },
        openPrivateSnap: function(payloadJson) {
          try {
            window.webkit.messageHandlers.SchmoopieIOS.postMessage({ action: 'openPrivateSnap', payloadJson: payloadJson || '{}' });
          } catch (e) {}
        }
      };
    })();
    """
    contentController.addUserScript(
      WKUserScript(source: bridgeJS, injectionTime: .atDocumentStart, forMainFrameOnly: true)
    )
    config.userContentController = contentController

    let webView = WKWebView(frame: .zero, configuration: config)
    webView.navigationDelegate = context.coordinator
    webView.uiDelegate = context.coordinator
    webView.allowsBackForwardNavigationGestures = true
    webView.isOpaque = false
    webView.backgroundColor = UIColor(red: 10 / 255, green: 10 / 255, blue: 18 / 255, alpha: 1)
    webView.scrollView.backgroundColor = UIColor(red: 10 / 255, green: 10 / 255, blue: 18 / 255, alpha: 1)
    webView.scrollView.contentInsetAdjustmentBehavior = .automatic

    // Clean Safari-like User-Agent suffix so web APIs & OAuth pages render cleanly
    let shortVersion = Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "1.2.9"
    webView.customUserAgent =
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1 SchmoopieIOS/\(shortVersion)"

    // Native pull-to-refresh
    let refreshControl = UIRefreshControl()
    refreshControl.tintColor = UIColor(red: 168 / 255, green: 85 / 255, blue: 247 / 255, alpha: 1)
    refreshControl.addTarget(
      context.coordinator,
      action: #selector(Coordinator.handleRefresh(_:)),
      for: .valueChanged
    )
    webView.scrollView.refreshControl = refreshControl

    viewModel.attachWebView(webView)
    return webView
  }

  func updateUIView(_ uiView: WKWebView, context: Context) {
    // State updates are driven imperatively via SchmoopieWebViewModel
  }

  final class Coordinator: NSObject, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler {
    private let viewModel: SchmoopieWebViewModel

    init(viewModel: SchmoopieWebViewModel) {
      self.viewModel = viewModel
    }

    @objc func handleRefresh(_ sender: UIRefreshControl) {
      viewModel.webView?.reload()
      DispatchQueue.main.asyncAfter(deadline: .now() + 0.8) {
        sender.endRefreshing()
      }
    }

    // MARK: - WKScriptMessageHandler

    func userContentController(
      _ userContentController: WKUserContentController,
      didReceive message: WKScriptMessage
    ) {
      guard message.name == "SchmoopieIOS",
            let payload = message.body as? [String: Any],
            let action = payload["action"] as? String
      else { return }

      Task { @MainActor in
        if action == "startGoogleSignIn" {
          viewModel.startGoogleSignIn()
        } else if action == "startAppleSignIn" {
          viewModel.startAppleSignIn()
        } else if action == "startPasskeySignIn" {
          viewModel.startPasskeySignIn()
        } else if action == "startPasskeySetup" {
          let token = (payload["setupToken"] as? String) ?? ""
          viewModel.startPasskeySetup(setupToken: token)
        } else if action == "openExternalUrl" {
          let url = (payload["url"] as? String) ?? ""
          viewModel.openExternalUrl(url)
        } else if action == "requestNativePushPermission" {
          viewModel.requestNativePushPermission()
        } else if action == "authenticateBiometrics" {
          let reason = (payload["reason"] as? String) ?? "Unlock Schmoopie"
          viewModel.authenticateBiometrics(reason: reason)
        } else if action == "openPrivateSnap" {
          var parsed: [String: Any] = payload
          if let jsonStr = payload["payloadJson"] as? String,
             let jsonData = jsonStr.data(using: .utf8),
             let obj = try? JSONSerialization.jsonObject(with: jsonData) as? [String: Any]
          {
            parsed = obj
          }
          let messageId = (parsed["messageId"] as? String) ?? ""
          let dataUrl = (parsed["dataUrl"] as? String) ?? ""
          let duration = (parsed["durationSeconds"] as? Int) ?? Int((parsed["durationSeconds"] as? Double) ?? 10)
          let senderName = (parsed["senderName"] as? String) ?? "Your Schmoopie"
          let caption = (parsed["caption"] as? String) ?? ""
          if !dataUrl.isEmpty {
            viewModel.openPrivateSnap(
              messageId: messageId,
              dataUrl: dataUrl,
              durationSeconds: duration,
              senderName: senderName,
              caption: caption
            )
          }
        }
      }
    }

    // MARK: - WKNavigationDelegate

    func webView(
      _ webView: WKWebView,
      decidePolicyFor navigationAction: WKNavigationAction,
      decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
    ) {
      guard let url = navigationAction.request.url else {
        decisionHandler(.allow)
        return
      }

      let scheme = url.scheme?.lowercased() ?? ""

      if scheme == SchmoopieConfig.urlScheme {
        Task { @MainActor in
          viewModel.handleIncomingURL(url)
        }
        decisionHandler(.cancel)
        return
      }

      if scheme == "tel" || scheme == "sms" || scheme == "mailto" {
        UIApplication.shared.open(url)
        decisionHandler(.cancel)
        return
      }

      if scheme == "http" || scheme == "https" {
        if !SchmoopieConfig.isAllowedInAppHost(url.host) {
          // Only hijack top-level navigations to external sites; keep embedded frames intact
          if navigationAction.targetFrame == nil || navigationAction.targetFrame?.isMainFrame == true {
            UIApplication.shared.open(url)
            decisionHandler(.cancel)
            return
          }
        }
      }

      decisionHandler(.allow)
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
      webView.scrollView.refreshControl?.endRefreshing()
      Task { @MainActor in
        viewModel.flushPendingSharedPhotosIfNeeded(into: webView)
        if viewModel.errorMessage == nil {
          viewModel.isLoading = false
          viewModel.hasInitialLoadCompleted = true
        }
      }
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
      let failingURL = (error as NSError).userInfo[NSURLErrorFailingURLErrorKey] as? URL ?? webView.url
      handleNavigationError(error, failingURL: failingURL)
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
      handleNavigationError(error, failingURL: webView.url)
    }

    private func handleNavigationError(_ error: Error, failingURL: URL?) {
      let nsError = error as NSError
      // Ignore benign cancellation errors (e.g., rapid redirects or user navigation)
      if nsError.domain == NSURLErrorDomain && nsError.code == NSURLErrorCancelled {
        return
      }
      // Ignore WebKit frame load interrupted by policy change (external link handoff)
      if nsError.domain == "WebKitErrorDomain" && nsError.code == 102 {
        return
      }

      Task { @MainActor in
        viewModel.webView?.scrollView.refreshControl?.endRefreshing()
        if viewModel.tryFallbackIfNeeded(failingURL: failingURL) {
          return
        }
        viewModel.isLoading = false
        viewModel.errorMessage = error.localizedDescription
      }
    }

    // MARK: - WKUIDelegate

    func webView(
      _ webView: WKWebView,
      createWebViewWith configuration: WKWebViewConfiguration,
      for navigationAction: WKNavigationAction,
      windowFeatures: WKWindowFeatures
    ) -> WKWebView? {
      if let url = navigationAction.request.url {
        if SchmoopieConfig.isAllowedInAppHost(url.host) {
          webView.load(navigationAction.request)
        } else {
          UIApplication.shared.open(url)
        }
      }
      return nil
    }

    @available(iOS 15.0, *)
    func webView(
      _ webView: WKWebView,
      requestMediaCapturePermissionFor origin: WKSecurityOrigin,
      initiatedByFrame frame: WKFrameInfo,
      type: WKMediaCaptureType,
      decisionHandler: @escaping (WKPermissionDecision) -> Void
    ) {
      if SchmoopieConfig.isAllowedInAppHost(origin.host) {
        decisionHandler(.grant)
      } else {
        decisionHandler(.deny)
      }
    }

    func webView(
      _ webView: WKWebView,
      runJavaScriptAlertPanelWithMessage message: String,
      initiatedByFrame frame: WKFrameInfo,
      completionHandler: @escaping () -> Void
    ) {
      guard let presenter = topViewController() else {
        completionHandler()
        return
      }
      let alert = UIAlertController(title: "Schmoopie", message: message, preferredStyle: .alert)
      alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler() })
      presenter.present(alert, animated: true)
    }

    func webView(
      _ webView: WKWebView,
      runJavaScriptConfirmPanelWithMessage message: String,
      initiatedByFrame frame: WKFrameInfo,
      completionHandler: @escaping (Bool) -> Void
    ) {
      guard let presenter = topViewController() else {
        completionHandler(false)
        return
      }
      let alert = UIAlertController(title: "Schmoopie", message: message, preferredStyle: .alert)
      alert.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in completionHandler(false) })
      alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler(true) })
      presenter.present(alert, animated: true)
    }

    private func topViewController() -> UIViewController? {
      let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
      var top = scenes.flatMap(\.windows).first(where: { $0.isKeyWindow })?.rootViewController
      while let presented = top?.presentedViewController {
        top = presented
      }
      return top
    }
  }
}

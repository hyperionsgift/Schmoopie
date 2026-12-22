import Combine
import Foundation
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

  func loadInitialURL() {
    let target = pendingURLBeforeReady ?? SchmoopieConfig.primaryURL
    pendingURLBeforeReady = nil
    errorMessage = nil
    isLoading = true
    load(url: target)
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

    // If incoming share includes photos, inject the JSON payload before navigating
    if let components = URLComponents(url: url, resolvingAgainstBaseURL: false),
       components.queryItems?.contains(where: { $0.name == "sharePhotos" && $0.value == "1" }) == true
    {
      let photosJSON = SharePayloadStore.consumePendingPhotosJSON()
      injectPendingPhotos(json: photosJSON, into: webView) {
        webView.load(URLRequest(url: url))
      }
      return
    }

    webView.load(URLRequest(url: url))
  }

  private func injectPendingPhotos(json: String, into webView: WKWebView, completion: @escaping () -> Void) {
    let escaped = json
      .replacingOccurrences(of: "\\", with: "\\\\")
      .replacingOccurrences(of: "'", with: "\\'")
      .replacingOccurrences(of: "\n", with: "\\n")
      .replacingOccurrences(of: "\r", with: "")

    let scriptSource = "window.__schmoopiePendingSharedPhotos = '\(escaped)';"
    let userScript = WKUserScript(
      source: scriptSource,
      injectionTime: .atDocumentStart,
      forMainFrameOnly: true
    )
    webView.configuration.userContentController.addUserScript(userScript)
    webView.evaluateJavaScript(scriptSource) { _, _ in
      completion()
    }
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
    // native Google Sign-In via ASWebAuthenticationSession, and shared photo handoff.
    let bridgeJS = """
    (function() {
      window.SchmoopieIOS = {
        platform: 'ios',
        startGoogleSignIn: function() {
          try {
            window.webkit.messageHandlers.SchmoopieIOS.postMessage({ action: 'startGoogleSignIn' });
          } catch (e) {}
        },
        consumePendingSharedPhotos: function() {
          var raw = window.__schmoopiePendingSharedPhotos || '[]';
          window.__schmoopiePendingSharedPhotos = '[]';
          return raw;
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
    webView.customUserAgent =
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1 SchmoopieIOS/1.0"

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
        if viewModel.errorMessage == nil {
          viewModel.isLoading = false
          viewModel.hasInitialLoadCompleted = true
        }
      }
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
      handleNavigationError(error, failingURL: webView.url)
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

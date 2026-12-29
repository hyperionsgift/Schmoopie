import Foundation
import UIKit
import UserNotifications

#if canImport(FirebaseCore)
import FirebaseCore
#endif

#if canImport(FirebaseMessaging)
import FirebaseMessaging
#endif

extension Notification.Name {
  static let schmoopiePushStateDidChange = Notification.Name("SchmoopiePushStateDidChange")
  static let schmoopieOpenNotificationHref = Notification.Name("SchmoopieOpenNotificationHref")
}

@MainActor
final class SchmoopiePushManager: NSObject {
  static let shared = SchmoopiePushManager()

  private let tokenKey = "schmoopie_ios_fcm_token"
  private(set) var permissionStatus: String = "default"
  private(set) var fcmToken: String = ""
  private var pendingNotificationHref: String?

  func setPendingNotificationHref(_ href: String) {
    pendingNotificationHref = href
  }

  func consumePendingNotificationHref() -> String? {
    let href = pendingNotificationHref
    pendingNotificationHref = nil
    return href
  }

  func clearBadgeCount() {
    if #available(iOS 16.0, *) {
      UNUserNotificationCenter.current().setBadgeCount(0) { _ in }
    } else {
      UIApplication.shared.applicationIconBadgeNumber = 0
    }
  }

  private override init() {
    super.init()
    self.fcmToken = UserDefaults.standard.string(forKey: tokenKey) ?? ""
    refreshAuthorizationStatus()
  }

  func refreshAuthorizationStatus(broadcast: Bool = false) {
    UNUserNotificationCenter.current().getNotificationSettings { [weak self] settings in
      let mapped: String
      switch settings.authorizationStatus {
      case .authorized, .provisional, .ephemeral:
        mapped = "granted"
      case .denied:
        mapped = "denied"
      case .notDetermined:
        mapped = "default"
      @unknown default:
        mapped = "default"
      }

      Task { @MainActor in
        guard let self else { return }
        self.permissionStatus = mapped
        if mapped == "granted" {
          UIApplication.shared.registerForRemoteNotifications()
          self.fetchFcmTokenIfAvailable()
        }
        if broadcast {
          self.broadcastState()
        }
      }
    }
  }

  func requestAuthorization() {
    UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .badge, .sound]) {
      [weak self] granted, error in
      Task { @MainActor in
        guard let self else { return }
        self.permissionStatus = granted ? "granted" : "denied"
        if granted {
          UIApplication.shared.registerForRemoteNotifications()
          self.fetchFcmTokenIfAvailable()
          self.broadcastState()
        } else {
          self.broadcastState(error: error?.localizedDescription)
        }
      }
    }
  }

  func updateFcmToken(_ token: String) {
    let trimmed = token.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !trimmed.isEmpty else { return }
    fcmToken = trimmed
    UserDefaults.standard.set(trimmed, forKey: tokenKey)
    broadcastState()
  }

  func handleDeviceToken(_ deviceToken: Data) {
    #if canImport(FirebaseMessaging)
    Messaging.messaging().apnsToken = deviceToken
    fetchFcmTokenIfAvailable()
    #endif
  }

  private func fetchFcmTokenIfAvailable() {
    #if canImport(FirebaseMessaging)
    Messaging.messaging().token { [weak self] token, _ in
      guard let token, !token.isEmpty else { return }
      Task { @MainActor in
        self?.updateFcmToken(token)
      }
    }
    #endif
  }

  func broadcastState(error: String? = nil) {
    var info: [String: Any] = [
      "permission": permissionStatus,
      "token": fcmToken,
    ]
    if let error, !error.isEmpty {
      info["error"] = error
    }
    NotificationCenter.default.post(name: .schmoopiePushStateDidChange, object: nil, userInfo: info)
  }
}

final class SchmoopieAppDelegate: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate {
  func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    #if canImport(FirebaseCore)
    if Bundle.main.path(forResource: "GoogleService-Info", ofType: "plist") != nil {
      FirebaseApp.configure()
    }
    #endif

    #if canImport(FirebaseMessaging)
    Messaging.messaging().delegate = self
    #endif

    UNUserNotificationCenter.current().delegate = self
    Task { @MainActor in
      SchmoopiePushManager.shared.clearBadgeCount()
      SchmoopiePushManager.shared.refreshAuthorizationStatus(broadcast: false)
    }
    return true
  }

  func application(
    _ application: UIApplication,
    didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data
  ) {
    Task { @MainActor in
      SchmoopiePushManager.shared.handleDeviceToken(deviceToken)
    }
  }

  func application(
    _ application: UIApplication,
    didFailToRegisterForRemoteNotificationsWithError error: Error
  ) {
    Task { @MainActor in
      SchmoopiePushManager.shared.broadcastState(error: error.localizedDescription)
    }
  }

  // Show notification banner + sound even while Schmoopie is in the foreground
  func userNotificationCenter(
    _ center: UNUserNotificationCenter,
    willPresent notification: UNNotification,
    withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void
  ) {
    completionHandler([.banner, .sound, .badge])
  }

  // Deep-link straight to the target route when user taps a push notification
  func userNotificationCenter(
    _ center: UNUserNotificationCenter,
    didReceive response: UNNotificationResponse,
    withCompletionHandler completionHandler: @escaping () -> Void
  ) {
    let userInfo = response.notification.request.content.userInfo
    if let href = userInfo["href"] as? String, href.hasPrefix("/") {
      Task { @MainActor in
        SchmoopiePushManager.shared.clearBadgeCount()
        SchmoopiePushManager.shared.setPendingNotificationHref(href)
        NotificationCenter.default.post(
          name: .schmoopieOpenNotificationHref,
          object: nil,
          userInfo: ["href": href]
        )
      }
    }
    completionHandler()
  }
}

#if canImport(FirebaseMessaging)
extension SchmoopieAppDelegate: MessagingDelegate {
  func messaging(_ messaging: Messaging, didReceiveRegistrationToken fcmToken: String?) {
    guard let fcmToken, !fcmToken.isEmpty else { return }
    Task { @MainActor in
      SchmoopiePushManager.shared.updateFcmToken(fcmToken)
    }
  }
}
#endif

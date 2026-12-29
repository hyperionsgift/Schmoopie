import AuthenticationServices
import Foundation
import UIKit

@MainActor
final class SchmoopieAuthSession: NSObject, ASWebAuthenticationPresentationContextProviding {
  private var activeSession: ASWebAuthenticationSession?

  func startGoogleSignIn(activeOrigin: String, onComplete: @escaping (URL) -> Void) {
    startWebAuth(path: "/mobile-google-auth", activeOrigin: activeOrigin, onComplete: onComplete)
  }

  func startAppleSignIn(activeOrigin: String, onComplete: @escaping (URL) -> Void) {
    startWebAuth(path: "/mobile-apple-auth", activeOrigin: activeOrigin, onComplete: onComplete)
  }

  func startPasskeySignIn(activeOrigin: String, onComplete: @escaping (URL) -> Void) {
    startWebAuth(path: "/mobile-passkey-auth", activeOrigin: activeOrigin, onComplete: onComplete)
  }

  func startPasskeySetup(setupToken: String, activeOrigin: String, onComplete: @escaping (URL) -> Void) {
    let encoded = setupToken.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? setupToken
    startWebAuth(path: "/mobile-passkey-setup?token=\(encoded)", activeOrigin: activeOrigin, onComplete: onComplete)
  }

  private func startWebAuth(path: String, activeOrigin: String, onComplete: @escaping (URL) -> Void) {
    guard let authURL = URL(string: "\(activeOrigin)\(path)") else { return }

    activeSession?.cancel()
    let session = ASWebAuthenticationSession(
      url: authURL,
      callbackURLScheme: SchmoopieConfig.urlScheme
    ) { [weak self] callbackURL, _ in
      Task { @MainActor in
        self?.activeSession = nil
        guard let callbackURL,
              let resolved = SharePayloadStore.resolveIncomingDeepLink(
                callbackURL,
                activeOrigin: activeOrigin
              )
        else { return }
        onComplete(resolved)
      }
    }

    session.presentationContextProvider = self
    session.prefersEphemeralWebBrowserSession = false
    activeSession = session
    session.start()
  }

  func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
    let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
    if let keyWindow = scenes.flatMap(\.windows).first(where: { $0.isKeyWindow }) {
      return keyWindow
    }
    if let firstWindow = scenes.flatMap(\.windows).first {
      return firstWindow
    }
    return ASPresentationAnchor()
  }
}

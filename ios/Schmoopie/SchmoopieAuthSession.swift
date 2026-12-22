import AuthenticationServices
import Foundation
import UIKit

@MainActor
final class SchmoopieAuthSession: NSObject, ASWebAuthenticationPresentationContextProviding {
  private var activeSession: ASWebAuthenticationSession?

  func startGoogleSignIn(activeOrigin: String, onComplete: @escaping (URL) -> Void) {
    guard let authURL = URL(string: "\(activeOrigin)/mobile-google-auth") else { return }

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

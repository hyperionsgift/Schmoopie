import Foundation

enum SchmoopieConfig {
  static let primaryOrigin = "https://schmoopie.app"
  static let fallbackOrigin = "https://studio--schmoopie-shared-moments.us-central1.hosted.app"
  static let primaryURL = URL(string: primaryOrigin)!
  static let fallbackURL = URL(string: fallbackOrigin)!
  static let urlScheme = "schmoopie"
  static let appGroupIdentifier = "group.app.schmoopie.ios"

  static let allowedInAppHosts: Set<String> = [
    "schmoopie.app",
    "www.schmoopie.app",
    "studio--schmoopie-shared-moments.us-central1.hosted.app",
    "schmoopie-shared-moments.firebaseapp.com",
    "accounts.google.com",
    "localhost",
    "127.0.0.1",
  ]

  static func isAllowedInAppHost(_ host: String?) -> Bool {
    guard let lower = host?.lowercased(), !lower.isEmpty else { return false }
    return allowedInAppHosts.contains { allowed in
      lower == allowed || lower.hasSuffix(".\(allowed)")
    }
  }
}

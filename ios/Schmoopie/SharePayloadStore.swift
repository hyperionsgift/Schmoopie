import Foundation
import UIKit

enum SharePayloadStore {
  private static let photosFilename = "pending_shared_photos.json"
  private static let defaultsKey = "schmoopie_pending_shared_photos_json"
  static let maxPhotos = 6
  static let maxDimension: CGFloat = 1600

  private static func sharedFileURL() -> URL? {
    if let container = FileManager.default.containerURL(
      forSecurityApplicationGroupIdentifier: SchmoopieConfig.appGroupIdentifier
    ) {
      return container.appendingPathComponent(photosFilename)
    }
    return nil
  }

  static func savePendingPhotos(dataURIs: [String]) {
    let trimmed = Array(dataURIs.prefix(maxPhotos))
    guard let data = try? JSONSerialization.data(withJSONObject: trimmed, options: []),
          let json = String(data: data, encoding: .utf8)
    else { return }

    if let fileURL = sharedFileURL() {
      try? data.write(to: fileURL, options: .atomic)
    }
    if let groupDefaults = UserDefaults(suiteName: SchmoopieConfig.appGroupIdentifier) {
      groupDefaults.set(json, forKey: defaultsKey)
      groupDefaults.synchronize()
    }
    UserDefaults.standard.set(json, forKey: defaultsKey)
  }

  static func consumePendingPhotosJSON() -> String {
    var result: String?

    if let fileURL = sharedFileURL(),
       let data = try? Data(contentsOf: fileURL),
       let json = String(data: data, encoding: .utf8),
       !json.isEmpty
    {
      result = json
      try? FileManager.default.removeItem(at: fileURL)
    }

    if let groupDefaults = UserDefaults(suiteName: SchmoopieConfig.appGroupIdentifier) {
      if result == nil, let stored = groupDefaults.string(forKey: defaultsKey), !stored.isEmpty {
        result = stored
      }
      groupDefaults.removeObject(forKey: defaultsKey)
      groupDefaults.synchronize()
    }

    if result == nil, let local = UserDefaults.standard.string(forKey: defaultsKey), !local.isEmpty {
      result = local
    }
    UserDefaults.standard.removeObject(forKey: defaultsKey)

    return result ?? "[]"
  }

  static func encodeImageAsJPEGDataURI(_ image: UIImage) -> String? {
    let resized = resizeImageIfNeeded(image, maxDimension: maxDimension)
    guard let jpegData = resized.jpegData(compressionQuality: 0.85) else { return nil }
    return "data:image/jpeg;base64,\(jpegData.base64EncodedString())"
  }

  private static func resizeImageIfNeeded(_ image: UIImage, maxDimension: CGFloat) -> UIImage {
    let size = image.size
    guard size.width > 0, size.height > 0 else { return image }
    let longest = max(size.width, size.height)
    guard longest > maxDimension else { return image }

    let ratio = maxDimension / longest
    let targetSize = CGSize(
      width: max(1, floor(size.width * ratio)),
      height: max(1, floor(size.height * ratio))
    )

    let format = UIGraphicsImageRendererFormat.default()
    format.scale = 1.0
    let renderer = UIGraphicsImageRenderer(size: targetSize, format: format)
    return renderer.image { _ in
      image.draw(in: CGRect(origin: .zero, size: targetSize))
    }
  }

  static func buildShareDeepLink(
    shareURL: String?,
    shareTitle: String?,
    shareText: String?,
    hasPhotos: Bool
  ) -> URL? {
    var components = URLComponents()
    components.scheme = SchmoopieConfig.urlScheme
    components.host = "share"

    var items: [URLQueryItem] = [URLQueryItem(name: "shareIncoming", value: "1")]
    if let url = shareURL?.trimmingCharacters(in: .whitespacesAndNewlines), !url.isEmpty {
      items.append(URLQueryItem(name: "shareUrl", value: url))
    }
    if let title = shareTitle?.trimmingCharacters(in: .whitespacesAndNewlines), !title.isEmpty {
      items.append(URLQueryItem(name: "shareTitle", value: String(title.prefix(240))))
    }
    if let text = shareText?.trimmingCharacters(in: .whitespacesAndNewlines), !text.isEmpty {
      items.append(URLQueryItem(name: "shareText", value: String(text.prefix(1000))))
    }
    if hasPhotos {
      items.append(URLQueryItem(name: "sharePhotos", value: "1"))
    }
    components.queryItems = items
    return components.url
  }

  static func resolveIncomingDeepLink(_ incomingURL: URL, activeOrigin: String) -> URL? {
    let scheme = incomingURL.scheme?.lowercased() ?? ""

    if scheme == SchmoopieConfig.urlScheme {
      let host = incomingURL.host?.lowercased() ?? ""
      let components = URLComponents(url: incomingURL, resolvingAgainstBaseURL: false)
      let queryItems = components?.queryItems ?? []

      if host == "auth-callback" {
        if let token = queryItems.first(where: { $0.name == "token" })?.value, !token.isEmpty {
          var target = URLComponents(string: "\(activeOrigin)/mobile-google-auth/complete")
          target?.queryItems = [URLQueryItem(name: "token", value: token)]
          return target?.url
        }
        return URL(string: "\(activeOrigin)/login")
      }

      if host == "share" {
        var target = URLComponents(string: "\(activeOrigin)/dashboard")
        var forwarded = queryItems
        if !forwarded.contains(where: { $0.name == "shareIncoming" }) {
          forwarded.insert(URLQueryItem(name: "shareIncoming", value: "1"), at: 0)
        }
        target?.queryItems = forwarded
        return target?.url
      }

      if host == "open" {
        let path = queryItems.first(where: { $0.name == "path" })?.value ?? "/dashboard"
        let cleanPath = path.hasPrefix("/") ? path : "/\(path)"
        return URL(string: "\(activeOrigin)\(cleanPath)")
      }

      return URL(string: activeOrigin)
    }

    if (scheme == "https" || scheme == "http"),
       SchmoopieConfig.isAllowedInAppHost(incomingURL.host)
    {
      return incomingURL
    }

    return nil
  }
}

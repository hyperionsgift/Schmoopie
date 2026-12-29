import ImageIO
import UIKit
import UniformTypeIdentifiers

final class ShareViewController: UIViewController {
  private var didStartProcessing = false
  private var didCompleteExtension = false
  private let imageDecodeQueue = DispatchQueue(label: "app.schmoopie.share.decode", qos: .userInitiated)

  override func viewDidLoad() {
    super.viewDidLoad()
    view.backgroundColor = UIColor(red: 10 / 255, green: 10 / 255, blue: 18 / 255, alpha: 0.92)

    let spinner = UIActivityIndicatorView(style: .large)
    spinner.color = UIColor(red: 168 / 255, green: 85 / 255, blue: 247 / 255, alpha: 1)
    spinner.translatesAutoresizingMaskIntoConstraints = false
    spinner.startAnimating()

    let label = UILabel()
    label.text = "Opening in Schmoopie..."
    label.textColor = .white
    label.font = .systemFont(ofSize: 15, weight: .semibold)
    label.translatesAutoresizingMaskIntoConstraints = false

    let stack = UIStackView(arrangedSubviews: [spinner, label])
    stack.axis = .vertical
    stack.alignment = .center
    stack.spacing = 12
    stack.translatesAutoresizingMaskIntoConstraints = false

    view.addSubview(stack)
    NSLayoutConstraint.activate([
      stack.centerXAnchor.constraint(equalTo: view.centerXAnchor),
      stack.centerYAnchor.constraint(equalTo: view.centerYAnchor),
    ])
  }

  override func viewDidAppear(_ animated: Bool) {
    super.viewDidAppear(animated)
    guard !didStartProcessing else { return }
    didStartProcessing = true
    processIncomingShare()
  }

  private func downsampleImage(from data: Any?) -> UIImage? {
    let maxPixel = Int(SharePayloadStore.maxDimension)
    let options: [CFString: Any] = [
      kCGImageSourceCreateThumbnailFromImageAlways: true,
      kCGImageSourceShouldCacheImmediately: true,
      kCGImageSourceCreateThumbnailWithTransform: true,
      kCGImageSourceThumbnailMaxPixelSize: maxPixel,
    ]

    if let fileURL = data as? URL,
       let src = CGImageSourceCreateWithURL(fileURL as CFURL, nil),
       let cgImg = CGImageSourceCreateThumbnailAtIndex(src, 0, options as CFDictionary)
    {
      return UIImage(cgImage: cgImg)
    }

    if let raw = data as? Data,
       let src = CGImageSourceCreateWithData(raw as CFData, nil),
       let cgImg = CGImageSourceCreateThumbnailAtIndex(src, 0, options as CFDictionary)
    {
      return UIImage(cgImage: cgImg)
    }

    if let directImage = data as? UIImage {
      return directImage
    }

    return nil
  }

  private func processIncomingShare() {
    guard let items = extensionContext?.inputItems as? [NSExtensionItem], !items.isEmpty else {
      completeExtension()
      return
    }

    var extractedURL: String?
    var extractedTitle: String?
    var extractedTexts: [String] = []
    var encodedPhotos: [String] = []

    let lock = NSLock()
    let group = DispatchGroup()

    for item in items {
      if let attrTitle = item.attributedTitle?.string.trimmingCharacters(in: .whitespacesAndNewlines),
         !attrTitle.isEmpty,
         extractedTitle == nil
      {
        extractedTitle = attrTitle
      }

      let providers = item.attachments ?? []
      for provider in providers {
        if provider.hasItemConformingToTypeIdentifier(UTType.image.identifier) {
          group.enter()
          provider.loadItem(forTypeIdentifier: UTType.image.identifier, options: nil) { [weak self] data, _ in
            guard let self else {
              group.leave()
              return
            }
            // Serialize & downsample via ImageIO to stay well under the ~120 MB extension memory limit
            self.imageDecodeQueue.async {
              defer { group.leave() }
              autoreleasepool {
                lock.lock()
                let alreadyFull = encodedPhotos.count >= SharePayloadStore.maxPhotos
                lock.unlock()
                guard !alreadyFull else { return }

                if let image = self.downsampleImage(from: data),
                   let uri = SharePayloadStore.encodeImageAsJPEGDataURI(image)
                {
                  lock.lock()
                  if encodedPhotos.count < SharePayloadStore.maxPhotos {
                    encodedPhotos.append(uri)
                  }
                  lock.unlock()
                }
              }
            }
          }
          continue
        }

        if provider.hasItemConformingToTypeIdentifier(UTType.url.identifier) {
          group.enter()
          provider.loadItem(forTypeIdentifier: UTType.url.identifier, options: nil) { data, _ in
            defer { group.leave() }
            var urlString: String?
            if let url = data as? URL {
              urlString = url.absoluteString
            } else if let str = data as? String {
              urlString = str
            }
            if let urlString, urlString.hasPrefix("http") {
              lock.lock()
              if extractedURL == nil {
                extractedURL = urlString
              }
              lock.unlock()
            }
          }
          continue
        }

        if provider.hasItemConformingToTypeIdentifier(UTType.plainText.identifier) {
          group.enter()
          provider.loadItem(forTypeIdentifier: UTType.plainText.identifier, options: nil) { data, _ in
            defer { group.leave() }
            if let text = (data as? String)?.trimmingCharacters(in: .whitespacesAndNewlines),
               !text.isEmpty
            {
              lock.lock()
              extractedTexts.append(text)
              lock.unlock()
            }
          }
        }
      }
    }

    group.notify(queue: .main) { [weak self] in
      guard let self else { return }

      var combinedText = extractedTexts.joined(separator: "\n")
      if extractedURL == nil, let foundURL = self.firstHTTPURL(in: combinedText) {
        extractedURL = foundURL
        combinedText = combinedText
          .replacingOccurrences(of: foundURL, with: "")
          .trimmingCharacters(in: .whitespacesAndNewlines)
      }

      if !encodedPhotos.isEmpty {
        SharePayloadStore.savePendingPhotos(dataURIs: encodedPhotos)
      }

      if let deepLink = SharePayloadStore.buildShareDeepLink(
        shareURL: extractedURL,
        shareTitle: extractedTitle,
        shareText: combinedText.isEmpty ? nil : combinedText,
        hasPhotos: !encodedPhotos.isEmpty
      ) {
        self.openContainingApp(url: deepLink) {
          self.completeExtension()
        }
      } else {
        self.completeExtension()
      }
    }
  }

  private func firstHTTPURL(in text: String) -> String? {
    guard let detector = try? NSDataDetector(types: NSTextCheckingResult.CheckingType.link.rawValue) else {
      return nil
    }
    let range = NSRange(text.startIndex..<text.endIndex, in: text)
    let matches = detector.matches(in: text, options: [], range: range)
    for match in matches {
      if let url = match.url, let scheme = url.scheme?.lowercased(), scheme == "http" || scheme == "https" {
        return url.absoluteString
      }
    }
    return nil
  }

  private func openContainingApp(url: URL, completion: @escaping () -> Void) {
    // Safety net in case completionHandler never fires on a future iOS release
    DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) {
      completion()
    }

    var responder: UIResponder? = self
    while let current = responder {
      if let application = current as? UIApplication {
        application.open(url, options: [:]) { _ in
          DispatchQueue.main.async {
            completion()
          }
        }
        return
      }
      responder = current.next
    }

    extensionContext?.open(url) { _ in
      DispatchQueue.main.async {
        completion()
      }
    }
  }

  private func completeExtension() {
    guard !didCompleteExtension else { return }
    didCompleteExtension = true
    extensionContext?.completeRequest(returningItems: nil, completionHandler: nil)
  }
}

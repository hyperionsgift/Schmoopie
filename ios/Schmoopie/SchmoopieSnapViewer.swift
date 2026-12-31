import UIKit

/// Full-screen, screenshot-protected single-view Private Snap viewer for iOS:
/// 1. Hosts the decoded UIImage inside a UITextField secure canvas (`isSecureTextEntry = true`)
///    so iOS blanks the image to black in screenshots and screen recordings.
/// 2. Blocks viewing whenever `UIScreen.main.isCaptured` is true (screen recording / AirPlay).
/// 3. Listens for `UIApplication.userDidTakeScreenshotNotification` and notifies JS to alert sender.
/// 4. Enforces press-and-hold reveal with countdown timer and wipes image memory on close/background.
@MainActor
final class SchmoopieSnapViewerController: UIViewController {
  private let messageId: String
  private let senderName: String
  private let caption: String
  private let totalDuration: TimeInterval
  private var snapImage: UIImage?
  private let onScreenshotDetected: (String) -> Void

  private var remainingSeconds: TimeInterval
  private var isHolding = false
  private var hasEverHeld = false
  private var countdownTimer: Timer?

  private let secureField = UITextField()
  private var secureCanvas: UIView?
  private let imageView = UIImageView()
  private let holdOverlay = UIView()
  private let holdTitleLabel = UILabel()
  private let holdSubtitleLabel = UILabel()
  private let captureBlockedOverlay = UIView()
  private let captionLabel = UILabel()
  private let timerPill = UILabel()
  private let progressFill = UIView()
  private var progressWidthConstraint: NSLayoutConstraint?

  init(
    messageId: String,
    image: UIImage,
    durationSeconds: Int,
    senderName: String,
    caption: String,
    onScreenshotDetected: @escaping (String) -> Void
  ) {
    self.messageId = messageId
    self.snapImage = image
    self.totalDuration = TimeInterval(max(3, min(15, durationSeconds)))
    self.remainingSeconds = self.totalDuration
    self.senderName = senderName.isEmpty ? "Your Schmoopie" : senderName
    self.caption = caption
    self.onScreenshotDetected = onScreenshotDetected
    super.init(nibName: nil, bundle: nil)
    modalPresentationStyle = .fullScreen
    modalTransitionStyle = .crossDissolve
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) {
    fatalError("init(coder:) has not been implemented")
  }

  override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }

  override func viewDidLoad() {
    super.viewDidLoad()
    view.backgroundColor = .black

    setupSecureCanvas()
    setupOverlays()
    setupTopBar()
    setupHoldGesture()
    registerObservers()
    updateCaptureState()
  }

  deinit {
    NotificationCenter.default.removeObserver(self)
  }

  private func setupSecureCanvas() {
    secureField.isSecureTextEntry = true
    secureField.isUserInteractionEnabled = false
    secureField.backgroundColor = .black
    secureField.translatesAutoresizingMaskIntoConstraints = false
    view.addSubview(secureField)

    NSLayoutConstraint.activate([
      secureField.topAnchor.constraint(equalTo: view.topAnchor),
      secureField.bottomAnchor.constraint(equalTo: view.bottomAnchor),
      secureField.leadingAnchor.constraint(equalTo: view.leadingAnchor),
      secureField.trailingAnchor.constraint(equalTo: view.trailingAnchor),
    ])

    // Locate UIKit's internal secure layout container subview
    let canvas = secureField.subviews.first ?? view!
    canvas.isUserInteractionEnabled = false
    secureCanvas = canvas

    imageView.contentMode = .scaleAspectFit
    imageView.backgroundColor = .black
    imageView.alpha = 0
    imageView.translatesAutoresizingMaskIntoConstraints = false
    canvas.addSubview(imageView)

    NSLayoutConstraint.activate([
      imageView.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor, constant: 62),
      imageView.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.bottomAnchor, constant: -24),
      imageView.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 8),
      imageView.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -8),
    ])

    // Optional caption inside secure canvas so caption is also protected
    captionLabel.text = caption
    captionLabel.textColor = .white
    captionLabel.font = .systemFont(ofSize: 15, weight: .semibold)
    captionLabel.numberOfLines = 4
    captionLabel.textAlignment = .center
    captionLabel.backgroundColor = UIColor.black.withAlphaComponent(0.65)
    captionLabel.layer.cornerRadius = 14
    captionLabel.layer.masksToBounds = true
    captionLabel.alpha = 0
    captionLabel.isHidden = caption.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    captionLabel.translatesAutoresizingMaskIntoConstraints = false
    canvas.addSubview(captionLabel)

    NSLayoutConstraint.activate([
      captionLabel.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.bottomAnchor, constant: -20),
      captionLabel.leadingAnchor.constraint(greaterThanOrEqualTo: view.leadingAnchor, constant: 24),
      captionLabel.trailingAnchor.constraint(lessThanOrEqualTo: view.trailingAnchor, constant: -24),
      captionLabel.centerXAnchor.constraint(equalTo: view.centerXAnchor),
    ])
  }

  private func setupOverlays() {
    // Press-and-hold prompt overlay (visible whenever finger is NOT held down)
    holdOverlay.backgroundColor = UIColor(red: 10 / 255, green: 10 / 255, blue: 18 / 255, alpha: 0.96)
    holdOverlay.isUserInteractionEnabled = false
    holdOverlay.translatesAutoresizingMaskIntoConstraints = false
    view.addSubview(holdOverlay)

    let badge = UIView()
    badge.backgroundColor = UIColor(red: 168 / 255, green: 85 / 255, blue: 247 / 255, alpha: 0.25)
    badge.layer.cornerRadius = 24
    badge.layer.borderWidth = 1
    badge.layer.borderColor = UIColor.white.withAlphaComponent(0.2).cgColor
    badge.translatesAutoresizingMaskIntoConstraints = false

    let icon = UIImageView(image: UIImage(systemName: "flame.fill"))
    icon.tintColor = UIColor(red: 232 / 255, green: 121 / 255, blue: 249 / 255, alpha: 1)
    icon.contentMode = .scaleAspectFit
    icon.translatesAutoresizingMaskIntoConstraints = false
    badge.addSubview(icon)

    holdTitleLabel.text = "Press & Hold to View"
    holdTitleLabel.textColor = .white
    holdTitleLabel.font = .systemFont(ofSize: 21, weight: .bold)
    holdTitleLabel.textAlignment = .center

    holdSubtitleLabel.text = "Single view · Screenshot-protected · Permanently erased when closed"
    holdSubtitleLabel.textColor = UIColor.white.withAlphaComponent(0.72)
    holdSubtitleLabel.font = .systemFont(ofSize: 13, weight: .medium)
    holdSubtitleLabel.numberOfLines = 0
    holdSubtitleLabel.textAlignment = .center

    let stack = UIStackView(arrangedSubviews: [badge, holdTitleLabel, holdSubtitleLabel])
    stack.axis = .vertical
    stack.alignment = .center
    stack.spacing = 12
    stack.translatesAutoresizingMaskIntoConstraints = false
    holdOverlay.addSubview(stack)

    NSLayoutConstraint.activate([
      holdOverlay.topAnchor.constraint(equalTo: view.topAnchor),
      holdOverlay.bottomAnchor.constraint(equalTo: view.bottomAnchor),
      holdOverlay.leadingAnchor.constraint(equalTo: view.leadingAnchor),
      holdOverlay.trailingAnchor.constraint(equalTo: view.trailingAnchor),
      badge.widthAnchor.constraint(equalToConstant: 76),
      badge.heightAnchor.constraint(equalToConstant: 76),
      icon.centerXAnchor.constraint(equalTo: badge.centerXAnchor),
      icon.centerYAnchor.constraint(equalTo: badge.centerYAnchor),
      icon.widthAnchor.constraint(equalToConstant: 36),
      icon.heightAnchor.constraint(equalToConstant: 36),
      stack.centerXAnchor.constraint(equalTo: holdOverlay.centerXAnchor),
      stack.centerYAnchor.constraint(equalTo: holdOverlay.centerYAnchor),
      stack.leadingAnchor.constraint(greaterThanOrEqualTo: holdOverlay.leadingAnchor, constant: 32),
      stack.trailingAnchor.constraint(lessThanOrEqualTo: holdOverlay.trailingAnchor, constant: -32),
    ])

    // Screen-recording / AirPlay blocked shield
    captureBlockedOverlay.backgroundColor = .black
    captureBlockedOverlay.isHidden = true
    captureBlockedOverlay.translatesAutoresizingMaskIntoConstraints = false
    view.addSubview(captureBlockedOverlay)

    let shieldIcon = UIImageView(image: UIImage(systemName: "eye.slash.fill"))
    shieldIcon.tintColor = .systemRed
    shieldIcon.contentMode = .scaleAspectFit
    shieldIcon.translatesAutoresizingMaskIntoConstraints = false

    let blockTitle = UILabel()
    blockTitle.text = "Screen Capture Detected"
    blockTitle.textColor = .white
    blockTitle.font = .systemFont(ofSize: 20, weight: .bold)

    let blockSub = UILabel()
    blockSub.text = "Stop screen recording or AirPlay mirroring to view this Private Snap."
    blockSub.textColor = UIColor.white.withAlphaComponent(0.75)
    blockSub.font = .systemFont(ofSize: 14)
    blockSub.numberOfLines = 0
    blockSub.textAlignment = .center

    let blockStack = UIStackView(arrangedSubviews: [shieldIcon, blockTitle, blockSub])
    blockStack.axis = .vertical
    blockStack.alignment = .center
    blockStack.spacing = 12
    blockStack.translatesAutoresizingMaskIntoConstraints = false
    captureBlockedOverlay.addSubview(blockStack)

    NSLayoutConstraint.activate([
      captureBlockedOverlay.topAnchor.constraint(equalTo: view.topAnchor),
      captureBlockedOverlay.bottomAnchor.constraint(equalTo: view.bottomAnchor),
      captureBlockedOverlay.leadingAnchor.constraint(equalTo: view.leadingAnchor),
      captureBlockedOverlay.trailingAnchor.constraint(equalTo: view.trailingAnchor),
      shieldIcon.widthAnchor.constraint(equalToConstant: 44),
      shieldIcon.heightAnchor.constraint(equalToConstant: 44),
      blockStack.centerXAnchor.constraint(equalTo: captureBlockedOverlay.centerXAnchor),
      blockStack.centerYAnchor.constraint(equalTo: captureBlockedOverlay.centerYAnchor),
      blockStack.leadingAnchor.constraint(greaterThanOrEqualTo: captureBlockedOverlay.leadingAnchor, constant: 32),
      blockStack.trailingAnchor.constraint(lessThanOrEqualTo: captureBlockedOverlay.trailingAnchor, constant: -32),
    ])
  }

  private func setupTopBar() {
    let topBar = UIView()
    topBar.translatesAutoresizingMaskIntoConstraints = false
    view.addSubview(topBar)

    let nameLabel = UILabel()
    nameLabel.text = senderName
    nameLabel.textColor = .white
    nameLabel.font = .systemFont(ofSize: 15, weight: .bold)

    let subLabel = UILabel()
    subLabel.text = "Private Snap · Single view"
    subLabel.textColor = UIColor.white.withAlphaComponent(0.7)
    subLabel.font = .systemFont(ofSize: 11, weight: .medium)

    let titleStack = UIStackView(arrangedSubviews: [nameLabel, subLabel])
    titleStack.axis = .vertical
    titleStack.spacing = 1
    titleStack.translatesAutoresizingMaskIntoConstraints = false

    timerPill.text = "\(Int(ceil(remainingSeconds)))s"
    timerPill.textColor = .white
    timerPill.font = .monospacedDigitSystemFont(ofSize: 13, weight: .bold)
    timerPill.textAlignment = .center
    timerPill.backgroundColor = UIColor.white.withAlphaComponent(0.18)
    timerPill.layer.cornerRadius = 14
    timerPill.layer.masksToBounds = true
    timerPill.translatesAutoresizingMaskIntoConstraints = false

    let closeBtn = UIButton(type: .system)
    closeBtn.setImage(UIImage(systemName: "xmark"), for: .normal)
    closeBtn.tintColor = .white
    closeBtn.backgroundColor = UIColor.white.withAlphaComponent(0.18)
    closeBtn.layer.cornerRadius = 18
    closeBtn.addTarget(self, action: #selector(closeTapped), for: .touchUpInside)
    closeBtn.translatesAutoresizingMaskIntoConstraints = false

    topBar.addSubview(titleStack)
    topBar.addSubview(timerPill)
    topBar.addSubview(closeBtn)

    let progressTrack = UIView()
    progressTrack.backgroundColor = UIColor.white.withAlphaComponent(0.18)
    progressTrack.translatesAutoresizingMaskIntoConstraints = false
    view.addSubview(progressTrack)

    progressFill.backgroundColor = UIColor(red: 192 / 255, green: 132 / 255, blue: 252 / 255, alpha: 1)
    progressFill.translatesAutoresizingMaskIntoConstraints = false
    progressTrack.addSubview(progressFill)

    let widthConstraint = progressFill.widthAnchor.constraint(equalTo: progressTrack.widthAnchor, multiplier: 1.0)
    progressWidthConstraint = widthConstraint

    NSLayoutConstraint.activate([
      topBar.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor, constant: 6),
      topBar.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 16),
      topBar.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -16),
      topBar.heightAnchor.constraint(equalToConstant: 46),

      titleStack.leadingAnchor.constraint(equalTo: topBar.leadingAnchor),
      titleStack.centerYAnchor.constraint(equalTo: topBar.centerYAnchor),

      closeBtn.trailingAnchor.constraint(equalTo: topBar.trailingAnchor),
      closeBtn.centerYAnchor.constraint(equalTo: topBar.centerYAnchor),
      closeBtn.widthAnchor.constraint(equalToConstant: 36),
      closeBtn.heightAnchor.constraint(equalToConstant: 36),

      timerPill.trailingAnchor.constraint(equalTo: closeBtn.leadingAnchor, constant: -10),
      timerPill.centerYAnchor.constraint(equalTo: topBar.centerYAnchor),
      timerPill.widthAnchor.constraint(greaterThanOrEqualToConstant: 42),
      timerPill.heightAnchor.constraint(equalToConstant: 28),

      progressTrack.topAnchor.constraint(equalTo: topBar.bottomAnchor, constant: 6),
      progressTrack.leadingAnchor.constraint(equalTo: view.leadingAnchor),
      progressTrack.trailingAnchor.constraint(equalTo: view.trailingAnchor),
      progressTrack.heightAnchor.constraint(equalToConstant: 3),

      progressFill.topAnchor.constraint(equalTo: progressTrack.topAnchor),
      progressFill.bottomAnchor.constraint(equalTo: progressTrack.bottomAnchor),
      progressFill.leadingAnchor.constraint(equalTo: progressTrack.leadingAnchor),
      widthConstraint,
    ])
  }

  private func setupHoldGesture() {
    let holdGesture = UILongPressGestureRecognizer(target: self, action: #selector(handleHold(_:)))
    holdGesture.minimumPressDuration = 0.04
    holdGesture.cancelsTouchesInView = false
    view.addGestureRecognizer(holdGesture)
  }

  private func registerObservers() {
    NotificationCenter.default.addObserver(
      self,
      selector: #selector(handleScreenCaptureChanged),
      name: UIScreen.capturedDidChangeNotification,
      object: nil
    )
    NotificationCenter.default.addObserver(
      self,
      selector: #selector(handleScreenshotTaken),
      name: UIApplication.userDidTakeScreenshotNotification,
      object: nil
    )
    NotificationCenter.default.addObserver(
      self,
      selector: #selector(handleWillResignActive),
      name: UIApplication.willResignActiveNotification,
      object: nil
    )
  }

  @objc private func handleHold(_ gesture: UILongPressGestureRecognizer) {
    if UIScreen.main.isCaptured {
      stopHolding()
      updateCaptureState()
      return
    }

    switch gesture.state {
    case .began:
      startHolding()
    case .ended, .cancelled, .failed:
      stopHolding()
    default:
      break
    }
  }

  private func startHolding() {
    guard !isHolding, !UIScreen.main.isCaptured, let img = snapImage else { return }
    isHolding = true
    hasEverHeld = true
    imageView.image = img
    holdOverlay.alpha = 0
    imageView.alpha = 1
    captionLabel.alpha = 1

    countdownTimer?.invalidate()
    countdownTimer = Timer.scheduledTimer(withTimeInterval: 0.1, repeats: true) { [weak self] _ in
      Task { @MainActor in
        self?.tickCountdown()
      }
    }
  }

  private func stopHolding() {
    isHolding = false
    countdownTimer?.invalidate()
    countdownTimer = nil
    imageView.alpha = 0
    imageView.image = nil
    captionLabel.alpha = 0
    holdTitleLabel.text = hasEverHeld ? "Keep Holding to View" : "Press & Hold to View"
    holdOverlay.alpha = 1
  }

  private func tickCountdown() {
    guard isHolding else { return }
    remainingSeconds = max(0, remainingSeconds - 0.1)
    timerPill.text = "\(Int(ceil(remainingSeconds)))s"
    let ratio = max(0, min(1, remainingSeconds / totalDuration))
    if let parent = progressFill.superview {
      progressWidthConstraint?.isActive = false
      progressWidthConstraint = progressFill.widthAnchor.constraint(
        equalTo: parent.widthAnchor,
        multiplier: max(0.001, ratio)
      )
      progressWidthConstraint?.isActive = true
      parent.layoutIfNeeded()
    }
    if remainingSeconds <= 0 {
      burnAndDismiss()
    }
  }

  private func updateCaptureState() {
    let captured = UIScreen.main.isCaptured
    captureBlockedOverlay.isHidden = !captured
    if captured {
      stopHolding()
      onScreenshotDetected(messageId)
    }
  }

  @objc private func handleScreenCaptureChanged() {
    updateCaptureState()
  }

  @objc private func handleScreenshotTaken() {
    onScreenshotDetected(messageId)
    burnAndDismiss()
  }

  @objc private func handleWillResignActive() {
    burnAndDismiss()
  }

  @objc private func closeTapped() {
    burnAndDismiss()
  }

  private func burnAndDismiss() {
    countdownTimer?.invalidate()
    countdownTimer = nil
    imageView.image = nil
    snapImage = nil
    dismiss(animated: true)
  }
}

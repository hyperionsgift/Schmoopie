import SwiftUI

struct ContentView: View {
  @Environment(\.scenePhase) private var scenePhase
  @StateObject private var viewModel = SchmoopieWebViewModel()

  private let bgColor = Color(red: 10 / 255, green: 10 / 255, blue: 18 / 255)
  private let violet = Color(red: 139 / 255, green: 92 / 255, blue: 246 / 255)
  private let purple = Color(red: 168 / 255, green: 85 / 255, blue: 247 / 255)
  private let peach = Color(red: 245 / 255, green: 195 / 255, blue: 150 / 255)

  var body: some View {
    ZStack {
      bgColor
        .ignoresSafeArea()

      SchmoopieWebView(viewModel: viewModel)
        .ignoresSafeArea(edges: .bottom)

      // Branded Neo-Glass Loading Overlay
      if viewModel.isLoading && !viewModel.hasInitialLoadCompleted && viewModel.errorMessage == nil {
        ZStack {
          bgColor.ignoresSafeArea()

          VStack(spacing: 0) {
            ZStack {
              RoundedRectangle(cornerRadius: 24, style: .continuous)
                .fill(
                  LinearGradient(
                    colors: [violet, purple, peach],
                    startPoint: .topLeading,
                    endPoint: .bottomTrailing
                  )
                )
                .frame(width: 80, height: 80)
                .shadow(color: purple.opacity(0.45), radius: 20, x: 0, y: 10)

              Text("S")
                .font(.system(size: 40, weight: .heavy, design: .rounded))
                .foregroundColor(.white)
            }

            Text("Schmoopie")
              .font(.system(size: 28, weight: .bold, design: .rounded))
              .foregroundColor(Color(red: 244 / 255, green: 244 / 255, blue: 250 / 255))
              .padding(.top, 20)

            Text("Shared Moments")
              .font(.system(size: 14, weight: .medium))
              .foregroundColor(Color(red: 161 / 255, green: 161 / 255, blue: 184 / 255))
              .padding(.top, 6)

            ProgressView()
              .progressViewStyle(CircularProgressViewStyle(tint: purple))
              .scaleEffect(1.1)
              .padding(.top, 28)
          }
        }
        .transition(.opacity)
      }

      // Offline / Error Recovery Screen
      if let message = viewModel.errorMessage {
        ZStack {
          bgColor.ignoresSafeArea()

          VStack(spacing: 14) {
            Text("Couldn't reach Schmoopie")
              .font(.system(size: 22, weight: .bold, design: .rounded))
              .foregroundColor(.white)
              .multilineTextAlignment(.center)

            Text(message)
              .font(.system(size: 14))
              .foregroundColor(Color(red: 161 / 255, green: 161 / 255, blue: 184 / 255))
              .multilineTextAlignment(.center)
              .padding(.horizontal, 28)

            Button(action: { viewModel.retry() }) {
              Text("Retry")
                .font(.system(size: 16, weight: .semibold))
                .foregroundColor(.white)
                .padding(.horizontal, 36)
                .padding(.vertical, 12)
                .background(
                  LinearGradient(
                    colors: [violet, purple],
                    startPoint: .leading,
                    endPoint: .trailing
                  )
                )
                .clipShape(Capsule())
            }
            .padding(.top, 8)
          }
          .padding(32)
        }
        .transition(.opacity)
      }
    }
    .animation(.easeInOut(duration: 0.25), value: viewModel.isLoading)
    .animation(.easeInOut(duration: 0.25), value: viewModel.errorMessage)
    .onOpenURL { url in
      viewModel.handleIncomingURL(url)
    }
    .onContinueUserActivity(NSUserActivityTypeBrowsingWeb) { activity in
      if let url = activity.webpageURL {
        viewModel.handleIncomingURL(url)
      }
    }
    .onChange(of: scenePhase) { newPhase in
      if newPhase == .active {
        SchmoopiePushManager.shared.clearBadgeCount()
      }
    }
  }
}

import SwiftUI

@main
struct SchmoopieApp: App {
  @UIApplicationDelegateAdaptor(SchmoopieAppDelegate.self) var appDelegate

  var body: some Scene {
    WindowGroup {
      ContentView()
        .preferredColorScheme(.dark)
    }
  }
}

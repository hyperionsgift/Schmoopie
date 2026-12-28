# Schmoopie iOS — TestFlight & App Store Launch Kit (`app.schmoopie.ios`)

**Publisher Entity:** ARX GROUP LLC (D-U-N-S `12-827-2826`, `marc@arxgroup.co`)  
**Immutable Bundle IDs:**
- Host App: `app.schmoopie.ios`
- Share Extension: `app.schmoopie.ios.ShareExtension`
- App Group: `group.app.schmoopie.ios`

---

## Already Prepped in Codebase (`v1.2.9`, Build `1`)
- [x] **Apple Privacy Manifest (`PrivacyInfo.xcprivacy`):** Bundled in both `Schmoopie.app` and `SchmoopieShareExtension.appex` declaring `NSPrivacyAccessedAPICategoryUserDefaults` (`CA92.1`, `1C8F.1`) and `NSPrivacyTracking = false`.
- [x] **Version Sync:** Both targets synced to `MARKETING_VERSION = 1.2.9`, `CURRENT_PROJECT_VERSION = 1`.
- [x] **App Icon:** `1024x1024` opaque PNG (`hasAlpha: no`) in `Assets.xcassets/AppIcon.appiconset`.
- [x] **Clean `Info.plist`:** `ITSAppUsesNonExemptEncryption = false`; accurate descriptions for Camera, Microphone, Face ID, Location When In Use, Photo Library Read/Add; unused Contacts key removed.
- [x] **Share Extension (iOS 18+ safe):** Removed deprecated `sel_registerName("openURL:")` selector in favor of standard `UIApplication.open(_:options:completionHandler:)`.
- [x] **Universal Links & Passkeys Ready:** `applinks:schmoopie.app` and `webcredentials:schmoopie.app` in `Schmoopie.entitlements`, `.onContinueUserActivity(NSUserActivityTypeBrowsingWeb)` in `ContentView.swift`, and `Content-Type: application/json` header rule pre-configured in `next.config.ts` for `/.well-known/apple-app-site-association`.
- [x] **Firebase iOS Config:** `GoogleService-Info.plist` bundled for `app.schmoopie.ios` (`schmoopie-shared-moments`).

---

## Day-1 Post-Approval Checklist (Once Apple Activates ARX GROUP LLC Team ID)

1. **Record Apple Team ID:** Add the 10-character `TEAM_ID` to `/Users/marcuspowell/antigravity-projects/arx-group/GEMINI.md`.
2. **Publish `public/.well-known/apple-app-site-association` & Deploy Web:**
   ```json
   {
     "applinks": {
       "details": [
         {
           "appIDs": ["<APPLE_TEAM_ID>.app.schmoopie.ios"],
           "components": [{ "/": "/*" }]
         }
       ]
     },
     "webcredentials": {
       "apps": ["<APPLE_TEAM_ID>.app.schmoopie.ios"]
     }
   }
   ```
3. **Add Sign in with Apple (Required by App Store Guideline 4.8):**
   - Because Schmoopie offers **Continue with Google**, Apple App Review Guideline 4.8 requires **Sign in with Apple** as an equivalent sign-in option on iOS.
   - Create a Services ID + Sign in with Apple key in Apple Developer, enable the **Apple** provider in Firebase Auth (`schmoopie-shared-moments`), and add **Continue with Apple** alongside Google on `/login` & `/signup` (using `ASWebAuthenticationSession` / native Sign in with Apple).
4. **Enable iOS Push Notifications (APNs + FirebaseMessaging):**
   - Create an **APNs Auth Key (`.p8`)** in Apple Developer → upload to Firebase Console → Project Settings → Cloud Messaging → `app.schmoopie.ios`.
   - In Xcode (`ios/Schmoopie.xcodeproj`), add SPM package `https://github.com/firebase/firebase-ios-sdk` (`FirebaseCore` + `FirebaseMessaging` products to target `Schmoopie`). `SchmoopiePushManager.swift` already has `#if canImport(FirebaseMessaging)` hooks ready.
5. **Select Team & Archive to TestFlight:**
   - Open `ios/Schmoopie.xcodeproj` in Xcode → Signing & Capabilities → set **Team** to **ARX GROUP LLC** on both `Schmoopie` and `SchmoopieShareExtension` (Automatic Signing provisions App Group, Push Notifications, and Associated Domains).
   - Product → **Archive** → **Distribute App** → **App Store Connect** → Upload to TestFlight.

---

## Ready-to-Paste App Store Connect Metadata
- **App Name:** `Schmoopie`
- **Subtitle (30 chars max):** `Private Space for Couples`
- **Primary Category:** `Lifestyle` (Secondary: `Social Networking`)
- **Age Rating:** `17+` (matches Play Store `18+` for alcohol/wine & cocktail logging + optional Find My Schmoopie discovery)
- **Support URL:** `https://schmoopie.app/support`
- **Privacy Policy URL:** `https://schmoopie.app/privacy`
- **Marketing URL:** `https://schmoopie.app`
- **Copyright:** `© 2026 ARX GROUP LLC`
- **Export Compliance:** Exempt (`ITSAppUsesNonExemptEncryption = false` — standard HTTPS/TLS only)
- **Account Deletion:** In-app account deletion available under **Settings → Account** and web fallback at `https://schmoopie.app/delete-account` (satisfies Guideline 5.1.1(v)).

### App Privacy (Nutrition Labels)
- **Data Used to Track You:** None (`NSPrivacyTracking = false`)
- **Data Linked to You (App Functionality only):**
  - Contact Info: Email Address, Phone Number, Name
  - User Content: Photos or Videos, Messages, Other User Content (moments, wine/food/cocktail notes, game scores)
  - Location: Coarse Location (optional — nearby restaurants, movie theaters, check-ins)
  - Identifiers: User ID, Device ID (FCM push token)
- **Diagnostics:** Crash Data / Error Logs (non-tracking, App Functionality)

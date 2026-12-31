'use client';

interface NativeMobileBridge {
  startGoogleSignIn?: () => void;
  startAppleSignIn?: () => void;
  startPasskeySignIn?: () => void;
  startPasskeySetup?: (setupToken: string) => void;
  openExternalUrl?: (url: string) => void;
  getAppVersion?: () => string;
  consumePendingSharedPhotos?: () => string;
  getNativePushStatus?: () => string;
  getNativePushToken?: () => string;
  requestNativePushPermission?: () => void;
  isBiometricAvailable?: () => string;
  authenticateBiometrics?: (reason: string) => void;
  setSecureScreen?: (enabled: boolean) => void;
  openPrivateSnap?: (payloadJson: string) => void;
}

interface NativeMobileWindow extends Window {
  SchmoopieAndroid?: NativeMobileBridge;
  SchmoopieIOS?: NativeMobileBridge;
  webkit?: {
    messageHandlers?: {
      SchmoopieIOS?: {
        postMessage: (body: unknown) => void;
      };
    };
  };
}

function getActiveNativeBridge(): NativeMobileBridge | null {
  if (typeof window === 'undefined') return null;
  const win = window as NativeMobileWindow;
  return win.SchmoopieAndroid || win.SchmoopieIOS || null;
}

/**
 * Returns true ONLY when running inside a native Schmoopie mobile app build
 * (Android WebView via SchmoopieAndroid JS bridge, or iOS WKWebView bridge).
 * Always returns false on desktop and mobile web browsers.
 */
export function isNativeMobileApp(): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as NativeMobileWindow;
  return Boolean(
    win.SchmoopieAndroid ||
      win.SchmoopieIOS ||
      win.webkit?.messageHandlers?.SchmoopieIOS
  );
}

/**
 * Returns a human-readable runtime label for the Settings "About" card.
 */
export function getAppPlatformLabel(): 'Android App' | 'iOS App' | 'Web App' {
  if (typeof window === 'undefined') return 'Web App';
  const win = window as NativeMobileWindow;
  if (win.SchmoopieAndroid) return 'Android App';
  if (win.SchmoopieIOS || win.webkit?.messageHandlers?.SchmoopieIOS) return 'iOS App';
  return 'Web App';
}

/**
 * Triggers native mobile Google Sign-In handoff (Chrome Custom Tab on Android,
 * ASWebAuthenticationSession on iOS) if running inside a native mobile build.
 * Returns true if the native bridge handled the sign-in request.
 */
export function startNativeGoogleSignIn(): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as NativeMobileWindow;

  if (typeof win.SchmoopieAndroid?.startGoogleSignIn === 'function') {
    win.SchmoopieAndroid.startGoogleSignIn();
    return true;
  }

  if (typeof win.SchmoopieIOS?.startGoogleSignIn === 'function') {
    win.SchmoopieIOS.startGoogleSignIn();
    return true;
  }

  if (typeof win.webkit?.messageHandlers?.SchmoopieIOS?.postMessage === 'function') {
    win.webkit.messageHandlers.SchmoopieIOS.postMessage({ action: 'startGoogleSignIn' });
    return true;
  }

  return false;
}

/**
 * Triggers native mobile Sign in with Apple handoff (ASWebAuthenticationSession on iOS,
 * Chrome Custom Tab on Android) if running inside a native mobile build.
 */
export function startNativeAppleSignIn(): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as NativeMobileWindow;

  if (typeof win.SchmoopieIOS?.startAppleSignIn === 'function') {
    win.SchmoopieIOS.startAppleSignIn();
    return true;
  }

  if (typeof win.webkit?.messageHandlers?.SchmoopieIOS?.postMessage === 'function') {
    win.webkit.messageHandlers.SchmoopieIOS.postMessage({ action: 'startAppleSignIn' });
    return true;
  }

  if (typeof win.SchmoopieAndroid?.startAppleSignIn === 'function') {
    win.SchmoopieAndroid.startAppleSignIn();
    return true;
  }

  if (typeof win.SchmoopieAndroid?.openExternalUrl === 'function') {
    win.SchmoopieAndroid.openExternalUrl('https://schmoopie.app/mobile-apple-auth');
    return true;
  }

  return false;
}

/**
 * Consumes any pending photos handed over from the native Android Share Intent
 * or iOS Share Extension as base64 data URIs.
 */
export function consumeNativeSharedPhotos(): string[] {
  if (typeof window === 'undefined') return [];
  const win = window as NativeMobileWindow;
  const raw =
    typeof win.SchmoopieAndroid?.consumePendingSharedPhotos === 'function'
      ? win.SchmoopieAndroid.consumePendingSharedPhotos()
      : typeof win.SchmoopieIOS?.consumePendingSharedPhotos === 'function'
        ? win.SchmoopieIOS.consumePendingSharedPhotos()
        : null;

  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string')
      : [];
  } catch {
    return [];
  }
}

/**
 * Returns native OS push permission ('granted' | 'default' | 'denied') when the
 * installed native Android/iOS build supports native push notifications, or null
 * on web browsers / older native builds without the push bridge.
 */
export function getNativePushPermission(): 'granted' | 'default' | 'denied' | null {
  const bridge = getActiveNativeBridge();
  if (!bridge || typeof bridge.getNativePushStatus !== 'function') return null;
  try {
    const raw = bridge.getNativePushStatus();
    if (raw === 'granted' || raw === 'denied' || raw === 'default') {
      return raw;
    }
    return 'default';
  } catch {
    return null;
  }
}

/**
 * Returns the cached native FCM device token from Android/iOS if available.
 */
export function getNativePushToken(): string | null {
  const bridge = getActiveNativeBridge();
  if (!bridge || typeof bridge.getNativePushToken !== 'function') return null;
  try {
    const token = bridge.getNativePushToken()?.trim();
    return token && token.length > 10 ? token : null;
  } catch {
    return null;
  }
}

/**
 * Asks the native Android/iOS shell to show the OS push permission prompt and
 * emit a `schmoopie:native-push-token` window event with `{ permission, token }`.
 */
export function requestNativePushPermission(): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as NativeMobileWindow;
  const bridge = getActiveNativeBridge();
  if (bridge && typeof bridge.requestNativePushPermission === 'function') {
    bridge.requestNativePushPermission();
    return true;
  }
  if (typeof win.webkit?.messageHandlers?.SchmoopieIOS?.postMessage === 'function') {
    win.webkit.messageHandlers.SchmoopieIOS.postMessage({ action: 'requestNativePushPermission' });
    return true;
  }
  return false;
}

/**
 * Triggers native system-browser Passkey Sign-In (Chrome Custom Tab on Android,
 * ASWebAuthenticationSession on iOS) so users can sign in with Google Password
 * Manager or iCloud Keychain Passkeys from inside the native mobile app.
 */
export function startNativePasskeySignIn(): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as NativeMobileWindow;

  if (typeof win.SchmoopieAndroid?.startPasskeySignIn === 'function') {
    win.SchmoopieAndroid.startPasskeySignIn();
    return true;
  }
  if (typeof win.SchmoopieIOS?.startPasskeySignIn === 'function') {
    win.SchmoopieIOS.startPasskeySignIn();
    return true;
  }
  if (typeof win.webkit?.messageHandlers?.SchmoopieIOS?.postMessage === 'function') {
    win.webkit.messageHandlers.SchmoopieIOS.postMessage({ action: 'startPasskeySignIn' });
    return true;
  }
  return false;
}

/**
 * Returns true if the installed native Android/iOS build supports 1-tap in-app
 * Passkey registration via Chrome Custom Tab / ASWebAuthenticationSession.
 */
export function supportsNativePasskeySetup(): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as NativeMobileWindow;
  return Boolean(
    typeof win.SchmoopieAndroid?.startPasskeySetup === 'function' ||
      typeof win.SchmoopieIOS?.startPasskeySetup === 'function'
  );
}

/**
 * Launches `/mobile-passkey-setup?token=<setupToken>` in the native system browser
 * (Chrome Custom Tab / ASWebAuthenticationSession) so the user can save a Passkey
 * to Google Password Manager / iCloud Keychain without re-authenticating.
 */
export function startNativePasskeySetup(setupToken: string): boolean {
  if (typeof window === 'undefined' || !setupToken) return false;
  const win = window as NativeMobileWindow;

  if (typeof win.SchmoopieAndroid?.startPasskeySetup === 'function') {
    win.SchmoopieAndroid.startPasskeySetup(setupToken);
    return true;
  }
  if (typeof win.SchmoopieIOS?.startPasskeySetup === 'function') {
    win.SchmoopieIOS.startPasskeySetup(setupToken);
    return true;
  }
  if (typeof win.webkit?.messageHandlers?.SchmoopieIOS?.postMessage === 'function') {
    win.webkit.messageHandlers.SchmoopieIOS.postMessage({
      action: 'startPasskeySetup',
      setupToken,
    });
    return true;
  }
  return false;
}

/**
 * Opens a URL in the external system browser (Chrome / Safari), even if it's a schmoopie.app URL.
 */
export function openExternalInSystemBrowser(url: string): boolean {
  if (typeof window === 'undefined' || !url) return false;
  const win = window as NativeMobileWindow;

  if (typeof win.SchmoopieAndroid?.openExternalUrl === 'function') {
    win.SchmoopieAndroid.openExternalUrl(url);
    return true;
  }
  if (typeof win.SchmoopieIOS?.openExternalUrl === 'function') {
    win.SchmoopieIOS.openExternalUrl(url);
    return true;
  }
  if (typeof win.webkit?.messageHandlers?.SchmoopieIOS?.postMessage === 'function') {
    win.webkit.messageHandlers.SchmoopieIOS.postMessage({ action: 'openExternalUrl', url });
    return true;
  }
  return false;
}

/**
 * Returns the installed native Android/iOS binary version string (e.g. "1.2.7 (9)"),
 * or null on web browsers or older native builds prior to v1.2.7.
 */
export function getNativeAppVersion(): string | null {
  const bridge = getActiveNativeBridge();
  if (!bridge || typeof bridge.getAppVersion !== 'function') return null;
  try {
    const v = bridge.getAppVersion()?.trim();
    return v || null;
  } catch {
    return null;
  }
}

/**
 * Returns native biometric hardware readiness ('available' | 'none' | 'unavailable')
 * when running inside a native Android/iOS build that supports native BiometricPrompt/Face ID.
 */
export function getNativeBiometricStatus(): 'available' | 'none' | 'unavailable' | null {
  const bridge = getActiveNativeBridge();
  if (!bridge || typeof bridge.isBiometricAvailable !== 'function') return null;
  try {
    const raw = bridge.isBiometricAvailable();
    if (raw === 'available' || raw === 'none' || raw === 'unavailable') {
      return raw;
    }
    return 'unavailable';
  } catch {
    return null;
  }
}

/**
 * Prompts the native Android BiometricPrompt or iOS Face ID / Touch ID dialog
 * and resolves with `{ success, error }`.
 */
export function promptNativeBiometricUnlock(
  reason = 'Unlock Schmoopie'
): Promise<{ success: boolean; error?: string }> {
  if (typeof window === 'undefined') {
    return Promise.resolve({ success: false, error: 'Not running in browser.' });
  }
  const win = window as NativeMobileWindow;
  const bridge = getActiveNativeBridge();
  const hasAndroid = typeof bridge?.authenticateBiometrics === 'function';
  const hasIosHandler = typeof win.webkit?.messageHandlers?.SchmoopieIOS?.postMessage === 'function';

  if (!hasAndroid && !hasIosHandler) {
    return Promise.resolve({
      success: false,
      error: 'Native biometric prompt is not available in this build.',
    });
  }

  return new Promise((resolve) => {
    let settled = false;
    const finish = (success: boolean, error?: string) => {
      if (settled) return;
      settled = true;
      window.removeEventListener('schmoopie:biometric-result', onResult as EventListener);
      clearTimeout(timer);
      resolve({ success, error });
    };

    const onResult = (ev: CustomEvent<{ success?: boolean; error?: string }>) => {
      finish(Boolean(ev.detail?.success), ev.detail?.error);
    };

    window.addEventListener('schmoopie:biometric-result', onResult as EventListener);
    const timer = setTimeout(() => {
      finish(false, 'Biometric authentication timed out.');
    }, 60000);

    try {
      if (hasAndroid) {
        bridge!.authenticateBiometrics!(reason);
      } else {
        win.webkit!.messageHandlers!.SchmoopieIOS!.postMessage({
          action: 'authenticateBiometrics',
          reason,
        });
      }
    } catch (err: any) {
      finish(false, err?.message || 'Could not start biometric prompt.');
    }
  });
}

/**
 * Returns which native secure Private Snap viewer is available in the current runtime:
 * - 'ios': iOS v1.3.0+ native Swift secure-layer viewer (blackout + screen recording block + screenshot alert)
 * - 'android': Android v1.3.0+ FLAG_SECURE hardware screenshot/recording block
 * - null: web browser or older native build without screenshot protection
 */
export function getNativePrivateSnapSupport(): 'ios' | 'android' | null {
  if (typeof window === 'undefined') return null;
  const win = window as NativeMobileWindow;
  if (typeof win.SchmoopieIOS?.openPrivateSnap === 'function') {
    return 'ios';
  }
  if (typeof win.SchmoopieAndroid?.setSecureScreen === 'function') {
    return 'android';
  }
  return null;
}

/**
 * Toggles Android WindowManager.LayoutParams.FLAG_SECURE (hardware screenshot & screen-recording block).
 */
export function setAndroidSecureScreen(enabled: boolean): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as NativeMobileWindow;
  if (typeof win.SchmoopieAndroid?.setSecureScreen === 'function') {
    try {
      win.SchmoopieAndroid.setSecureScreen(Boolean(enabled));
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

/**
 * Opens the native iOS full-screen secure Private Snap viewer (UITextField secure canvas +
 * UIScreen.isCaptured guard + press-and-hold timer + screenshot alert).
 */
export function openNativeIosPrivateSnap(payload: {
  messageId: string;
  dataUrl: string;
  durationSeconds: number;
  senderName?: string;
  caption?: string;
}): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as NativeMobileWindow;
  try {
    if (typeof win.SchmoopieIOS?.openPrivateSnap === 'function') {
      win.SchmoopieIOS.openPrivateSnap(JSON.stringify(payload));
      return true;
    }
    if (typeof win.webkit?.messageHandlers?.SchmoopieIOS?.postMessage === 'function') {
      win.webkit.messageHandlers.SchmoopieIOS.postMessage({
        action: 'openPrivateSnap',
        ...payload,
      });
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

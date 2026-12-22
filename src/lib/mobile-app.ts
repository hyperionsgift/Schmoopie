'use client';

interface NativeMobileBridge {
  startGoogleSignIn?: () => void;
  consumePendingSharedPhotos?: () => string;
  getNativePushStatus?: () => string;
  getNativePushToken?: () => string;
  requestNativePushPermission?: () => void;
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

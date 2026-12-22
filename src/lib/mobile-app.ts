'use client';

interface NativeMobileBridge {
  startGoogleSignIn?: () => void;
  consumePendingSharedPhotos?: () => string;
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
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

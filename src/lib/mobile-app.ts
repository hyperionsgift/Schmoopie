'use client';

interface NativeMobileWindow extends Window {
  SchmoopieAndroid?: unknown;
  SchmoopieIOS?: unknown;
  webkit?: {
    messageHandlers?: {
      SchmoopieIOS?: unknown;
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

import { initializeApp } from "firebase/app";
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from "firebase/app-check";
import { connectAuthEmulator, getAuth, signInAnonymously, type User } from "firebase/auth";

// Public Firebase web config for the "fetch-web" app in fetch-hybrid-2026 (Spark plan, no billing).
// Safe to ship: access is protected by App Check + Auth, not by hiding this.
export const firebaseConfig = {
  apiKey: "AIzaSyDjeTdoKOVWTT1rvg5C2zGNvjn-vCBR6tg",
  authDomain: "fetch-hybrid-2026.firebaseapp.com",
  projectId: "fetch-hybrid-2026",
  storageBucket: "fetch-hybrid-2026.firebasestorage.app",
  messagingSenderId: "634868590389",
  appId: "1:634868590389:web:e7cc56e750439a1aaa4e7c",
};

// Public reCAPTCHA Enterprise site key (the App Check provider for web).
const RECAPTCHA_ENTERPRISE_SITE_KEY = "6LcdOSguAAAAAPKvrtPhLz2WwwePfx0dZT5zMest";

declare global {
  // Read by the App Check SDK before initialisation.
  var FIREBASE_APPCHECK_DEBUG_TOKEN: boolean | string | undefined;
}

// Local dev only: a debug token from the git-ignored web/.env.local. Never committed.
const debugToken = import.meta.env.VITE_APPCHECK_DEBUG_TOKEN as string | undefined;
if (import.meta.env.DEV && debugToken) {
  globalThis.FIREBASE_APPCHECK_DEBUG_TOKEN = debugToken;
}

export const app = initializeApp(firebaseConfig);

export const appCheck = initializeAppCheck(app, {
  provider: new ReCaptchaEnterpriseProvider(RECAPTCHA_ENTERPRISE_SITE_KEY),
  isTokenAutoRefreshEnabled: true,
});

export const auth = getAuth(app);

/**
 * `?emulators` in the URL connects Auth and Firestore to the local Firebase Emulator Suite (used by the
 * co-op end-to-end test and local dev). It only ever points at 127.0.0.1, so it can't touch real data.
 */
export const useEmulators = typeof location !== "undefined" && new URLSearchParams(location.search).has("emulators");
if (useEmulators) connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });

/** Anonymous sign-in: zero friction for judges. Returns the reason if Auth isn't set up yet. */
export async function ensureSignedIn(): Promise<{ user: User | null; error?: string }> {
  if (auth.currentUser) return { user: auth.currentUser };
  try {
    const cred = await signInAnonymously(auth);
    return { user: cred.user };
  } catch (e) {
    return { user: null, error: e instanceof Error ? e.message : String(e) };
  }
}

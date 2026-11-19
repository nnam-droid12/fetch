import { initializeApp } from "firebase/app";
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from "firebase/app-check";
import { getAuth, signInAnonymously, type User } from "firebase/auth";

// Public Firebase web config for the "fetch-web" app in nixora-project.
// Safe to ship: access is protected by App Check + Auth, not by hiding this.
export const firebaseConfig = {
  apiKey: "AIzaSyDpIEt9agjG4I_OQPJVY2tS7FqcaMoXI5k",
  authDomain: "nixora-project.firebaseapp.com",
  projectId: "nixora-project",
  storageBucket: "nixora-project.firebasestorage.app",
  messagingSenderId: "854441956422",
  appId: "1:854441956422:web:9a4f4c81eac1924e2ba647",
};

// Public reCAPTCHA Enterprise site key (the App Check provider for web).
const RECAPTCHA_ENTERPRISE_SITE_KEY = "6Ld02ycuAAAAACl8usk8rYNe5Fv3wNtS586hIvjE";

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

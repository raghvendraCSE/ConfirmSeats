import { initializeApp, getApps, getApp } from "firebase/app";
import {
  getAuth,
  setPersistence,
  browserLocalPersistence,
} from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import { getFunctions } from "firebase/functions";
import { getDatabase } from "firebase/database";
import { getStorage } from "firebase/storage";


// authDomain MUST be the site's own domain (confirmseats.in), not the
// default confirmseat-e39a8.firebaseapp.com. Phone Google sign-in uses
// signInWithRedirect, whose helper page + iframe live on authDomain;
// when that is a different site from the app, phone browsers partition
// the helper's storage and the return fails with "Unable to process
// request due to missing initial state" (seen live 21 Dec 2026).
// Firebase Hosting serves the reserved /__/auth/* helper paths on the
// connected custom domain itself — no firebase.json rewrite is needed
// (reserved /__/* paths outrank the SPA rewrite). The Google OAuth web
// client must list https://confirmseats.in/__/auth/handler as an
// authorized redirect URI, and confirmseats.in must stay in Firebase
// Authentication -> Settings -> Authorized domains.
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || "AIzaSyBGAcOcwWITNDOFhMuWewyhiDfRQcSN2M8",
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || "confirmseats.in",
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || "confirmseat-e39a8",
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || "confirmseat-e39a8.firebasestorage.app",
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || "310297372257",
  appId: import.meta.env.VITE_FIREBASE_APP_ID || "1:310297372257:web:caaed3d3146b58a9faac20",
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || "G-NX9RL5JL2Y",
};

const requiredKeys = ["apiKey", "authDomain", "projectId", "appId"];
const missingKeys = requiredKeys.filter((key) => !firebaseConfig[key]);

if (missingKeys.length) {
  throw new Error(
    `Missing Firebase environment variables: ${missingKeys.join(", ")}`
  );
}

export const firebaseApp = getApps().length
  ? getApp()
  : initializeApp(firebaseConfig);

// App Check (security batch, 20 Dec 2026): only starts when a reCAPTCHA
// v3 site key is configured (VITE_FIREBASE_APPCHECK_SITE_KEY, from
// Firebase Console -> App Check after registering this web app). With
// no key nothing changes; functions do not enforce App Check yet, so
// enabling the key first only feeds the Console metrics. Enforce in
// the functions only after the metrics show real traffic passing.
const appCheckSiteKey = import.meta.env.VITE_FIREBASE_APPCHECK_SITE_KEY;
if (appCheckSiteKey && typeof window !== "undefined") {
  import("firebase/app-check")
    .then(({ initializeAppCheck, ReCaptchaV3Provider }) => {
      initializeAppCheck(firebaseApp, {
        provider: new ReCaptchaV3Provider(appCheckSiteKey),
        isTokenAutoRefreshEnabled: true,
      });
    })
    .catch((error) => console.warn("App Check init failed:", error));
}

// Google Analytics for Firebase (23 Dec 2026): usage statistics only —
// page views, sessions, device/browser type and approximate location, so
// we can see how many people visit and where they drop off. No name,
// phone, email or booking details are sent to Analytics, and no custom
// events carry personal data. Disclosed in Privacy Policy section 12.
// Loaded lazily and only where supported, so it never blocks sign-in.
if (typeof window !== "undefined" && firebaseConfig.measurementId) {
  import("firebase/analytics")
    .then(async ({ getAnalytics, isSupported }) => {
      if (await isSupported()) getAnalytics(firebaseApp);
    })
    .catch((error) => console.warn("Analytics init failed:", error));
}

export const auth = getAuth(firebaseApp);
export const db = getFirestore(firebaseApp);
// Firebase Storage (12 Dec 2026) — profile photos + operator documents.
// Bucket confirmseat-e39a8.firebasestorage.app, rules in storage.rules.
export const storage = getStorage(firebaseApp);
// Cloud Functions (asia-south1) — callable functions only. No API keys live
// in this client; the RC verification keys now live in the Cloudflare Worker
// (cloudflare-worker/worker.js), not in Functions env/secrets.
export const functions = getFunctions(firebaseApp, "asia-south1");
export const rtdb = getDatabase(
  firebaseApp,
  "https://confirmseat-e39a8-default-rtdb.asia-southeast1.firebasedatabase.app"
);



// Keep Firebase sign-in persistent in this browser.
export const authReady = setPersistence(auth, browserLocalPersistence);

export default firebaseApp;
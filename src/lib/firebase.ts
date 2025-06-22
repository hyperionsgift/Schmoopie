import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { getFirestore, enableIndexedDbPersistence } from 'firebase/firestore';
import { getStorage } from 'firebase/storage';

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

// Validate that Firebase config keys are present
if (
  !firebaseConfig.apiKey ||
  firebaseConfig.apiKey.includes("REPLACE_WITH")
) {
  throw new Error(
    "Your Firebase environment variables are not configured correctly in the .env file. Please make sure you have replaced the placeholder values with your actual Firebase project keys."
  );
}


// Initialize Firebase
const app = !getApps().length ? initializeApp(firebaseConfig) : getApp();
const auth = getAuth(app);
const db = getFirestore(app);
const storage = getStorage(app);
const googleProvider = new GoogleAuthProvider();

// Enable offline persistence
try {
    enableIndexedDbPersistence(db);
} catch (err: any) {
    if (err.code === 'failed-precondition') {
        // This can happen if multiple tabs are open. Not a critical error.
        console.warn("Firestore persistence failed to enable. (Multiple tabs open)");
    } else if (err.code === 'unimplemented') {
        // The browser doesn't support persistence.
        console.warn("Firestore persistence is not supported in this browser.");
    }
}


export { app, auth, db, storage, googleProvider };

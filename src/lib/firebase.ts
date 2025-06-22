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
const missingKeys = Object.entries(firebaseConfig)
    .filter(([, value]) => !value || value.includes('REPLACE_WITH'))
    .map(([key]) => key);

if (missingKeys.length > 0) {
  throw new Error(
    `Your Firebase environment variables are not configured correctly. The following keys are missing or have placeholder values in your .env file: ${missingKeys.join(', ')}. Please add your actual Firebase project keys.`
  );
}


// Initialize Firebase
const app = !getApps().length ? initializeApp(firebaseConfig) : getApp();
const auth = getAuth(app);
const db = getFirestore(app);
const storage = getStorage(app);
const googleProvider = new GoogleAuthProvider();

// Enable offline persistence on the client-side
if (typeof window !== 'undefined') {
    enableIndexedDbPersistence(db)
    .catch((err) => {
        if (err.code === 'failed-precondition') {
            // This can happen if multiple tabs are open. Not a critical error.
            console.warn("Firestore persistence failed to enable. This can happen if you have multiple tabs open. The app will still work, but offline functionality may be limited.");
        } else if (err.code === 'unimplemented') {
            // The browser doesn't support persistence.
            console.warn("Firestore persistence is not supported in this browser. The app will work, but not offline.");
        }
    });
}


export { app, auth, db, storage, googleProvider };

import { initializeApp, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  connectAuthEmulator,
  type Auth,
} from 'firebase/auth';
import {
  getFirestore,
  connectFirestoreEmulator,
  type Firestore,
} from 'firebase/firestore';
import {
  getFunctions,
  connectFunctionsEmulator,
  type Functions,
} from 'firebase/functions';
import {
  getStorage,
  connectStorageEmulator,
  type FirebaseStorage,
} from 'firebase/storage';
import { FIREBASE_CONFIG } from '@/shared/constants/api';

let app: FirebaseApp;
let auth: Auth;
let db: Firestore;
let functions: Functions;
let storage: FirebaseStorage;

function initializeFirebase() {
  app = initializeApp(FIREBASE_CONFIG);
  auth = getAuth(app);
  db = getFirestore(app);
  functions = getFunctions(app);
  storage = getStorage(app);

  // Connect to emulators in development if env vars are set
  if (import.meta.env.DEV) {
    const authEmulatorUrl = import.meta.env.VITE_FIREBASE_AUTH_EMULATOR_URL;
    const firestoreEmulatorHost = import.meta.env.VITE_FIREBASE_FIRESTORE_EMULATOR_HOST;
    const functionsEmulatorHost = import.meta.env.VITE_FIREBASE_FUNCTIONS_EMULATOR_HOST;
    const storageEmulatorHost = import.meta.env.VITE_FIREBASE_STORAGE_EMULATOR_HOST;

    if (authEmulatorUrl) {
      connectAuthEmulator(auth, authEmulatorUrl, { disableWarnings: true });
    }

    if (firestoreEmulatorHost) {
      connectFirestoreEmulator(db, firestoreEmulatorHost, 8080);
    }

    if (functionsEmulatorHost) {
      connectFunctionsEmulator(functions, functionsEmulatorHost, 5001);
    }

    if (storageEmulatorHost) {
      connectStorageEmulator(storage, storageEmulatorHost, 9199);
    }
  }

  return { app, auth, db, functions, storage };
}

// Singleton initialization
const firebase = initializeFirebase();

export { firebase };
export { app, auth, db, functions, storage };
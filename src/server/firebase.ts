import { initializeApp, type FirebaseApp } from "firebase/app";
import { getAuth, signInAnonymously, type Auth, type User } from "firebase/auth";
import { getDatabase, onValue, ref, type Database } from "firebase/database";

export const firebaseConfig = {
  apiKey: "AIzaSyDVuLeJeKpZwCI5UdUczQGCltTlNsx7l-U",
  authDomain: "wrong-answers-only-eeac9.firebaseapp.com",
  projectId: "wrong-answers-only-eeac9",
  storageBucket: "wrong-answers-only-eeac9.firebasestorage.app",
  messagingSenderId: "1091163003204",
  appId: "1:1091163003204:web:7587a8ab9da67ff2e75f11",
  measurementId: "G-0FSQNRNRG4",
};

export interface FirebaseClient {
  app: FirebaseApp;
  auth: Auth;
  db: Database;
  user: User;
  getServerNow: () => number;
}

export async function initFirebase(): Promise<FirebaseClient> {
  if (firebaseConfig.apiKey === "PASTE_API_KEY") {
    throw new Error("Setup needed: add your Firebase config first.");
  }
  const app = initializeApp(firebaseConfig);
  const auth = getAuth(app);
  const db = getDatabase(app);
  let serverOffset = 0;
  onValue(ref(db, ".info/serverTimeOffset"), (snap) => {
    serverOffset = Number(snap.val()) || 0;
  });
  const credential = await signInAnonymously(auth);
  const user = auth.currentUser ?? credential.user;
  if (!user) {
    throw new Error("Anonymous sign-in did not return a user.");
  }
  return { app, auth, db, user, getServerNow: () => Date.now() + serverOffset };
}

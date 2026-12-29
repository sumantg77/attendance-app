import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
export * from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
export * from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// Paste your own config from Firebase > Project settings > Your apps.
const app = initializeApp({
  apiKey: "AIzaSyBDE1HdjLwECyeQVs2eLXCqVy2fkJYzpX8",
  authDomain: "attendance-app-7e827.firebaseapp.com",
  projectId: "attendance-app-7e827",
  storageBucket: "attendance-app-7e827.firebasestorage.app",
  messagingSenderId: "533785802997",
  appId: "1:533785802997:web:606c9f439ae48b0b256dbc"
});
export const auth = getAuth(app);
export const db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });

export function beep() {
  try {
    const a = new AudioContext(), o = a.createOscillator();
    o.frequency.value = 880;
    o.connect(a.destination);
    o.start();
    o.stop(a.currentTime + .2);
  } catch (e) {}
}

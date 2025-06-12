import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import { getAnalytics } from 'firebase/analytics';

const firebaseConfig = {
  apiKey: "AIzaSyAi941_jrujOEX0OAX0VRsj6G2Wnkc5isc",
  authDomain: "pinterest-5da2b.firebaseapp.com",
  projectId: "pinterest-5da2b",
  storageBucket: "pinterest-5da2b.firebasestorage.app",
  messagingSenderId: "973943540401",
  appId: "1:973943540401:web:c6c25ee31d389221cef090",
  measurementId: "G-FS2QNLCM6T"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);

// Initialize Firebase services
export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);
export const analytics = getAnalytics(app);

export default app; 
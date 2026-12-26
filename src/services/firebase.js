
import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

// Firebase configuration
const firebaseConfig = {
  apiKey: "AIzaSyCXzH2xBcKtH26E2DFEDpo7E1VHt5VG0Kk",
  authDomain: "standard-fruit-products-b0799.firebaseapp.com",
  projectId: "standard-fruit-products-b0799",
  storageBucket: "standard-fruit-products-b0799.firebasestorage.app",
  messagingSenderId: "730861493587",
  appId: "1:730861493587:web:42e700350fc46116d155a6"
};

// Main company app
const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = getFirestore(app);

// Separate authentication for creating salesman accounts
const salesmanApp = initializeApp(
  firebaseConfig,
  'SalesmanAuth'
);

export const salesmanAuth = getAuth(salesmanApp);

export default app;

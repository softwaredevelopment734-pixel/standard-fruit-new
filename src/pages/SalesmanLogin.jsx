
import { useState } from 'react';

import {
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth';

import {
  doc,
  getDoc,
} from 'firebase/firestore';

import { useNavigate } from 'react-router-dom';

import {
  salesmanAuth,
  db,
} from '../services/firebase';

export default function SalesmanLogin() {
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleLogin(event) {
    event.preventDefault();

    setError('');
    setLoading(true);

    try {
      // Step 1: Firebase Authentication
      const result = await signInWithEmailAndPassword(
        salesmanAuth,
        email.trim(),
        password
      );

      // Step 2: Get Salesman Profile
      const profileRef = doc(
        db,
        'salesmen',
        result.user.uid
      );

      const profileSnap = await getDoc(profileRef);

      // Step 3: Check Profile
      if (!profileSnap.exists()) {
        await signOut(salesmanAuth);

        setError(
          'Salesman profile nahi mila. Company management se contact karein.'
        );

        return;
      }

      const profile = profileSnap.data();

      // Step 4: Check Account Status
      if (profile.status !== 'active') {
        await signOut(salesmanAuth);

        setError(
          'Aapka account inactive hai. Company management se contact karein.'
        );

        return;
      }

      // Step 5: Login Successful
      navigate('/salesman/dashboard', {
        replace: true,
      });

    } catch (err) {
      console.error('Salesman Login Error:', err);

      if (
        err.code === 'auth/invalid-credential' ||
        err.code === 'auth/user-not-found' ||
        err.code === 'auth/wrong-password'
      ) {
        setError('Email ya password ghalat hai.');
      } else if (err.code === 'auth/invalid-email') {
        setError('Email address sahi enter karein.');
      } else if (err.code === 'auth/too-many-requests') {
        setError(
          'Bohat zyada login attempts hue hain. Kuch dair baad try karein.'
        );
      } else {
        setError(
          err.message || 'Login nahi ho saka. Dobara try karein.'
        );
      }

      // Failed login par salesman session clear karein
      try {
        await signOut(salesmanAuth);
      } catch (signOutError) {
        console.error(signOutError);
      }

    } finally {
      setLoading(false);
    }
  }

  return (
    <main
      className="container-fluid min-vh-100 d-flex align-items-center justify-content-center bg-light py-5"
    >
      <div
        className="card border-0 shadow-lg p-4"
        style={{
          width: '100%',
          maxWidth: '430px',
          borderRadius: '16px',
        }}
      >

        <div className="text-center mb-4">

          <div
            className="bg-success text-white rounded-circle d-flex align-items-center justify-content-center mx-auto mb-3"
            style={{
              width: '65px',
              height: '65px',
              fontSize: '28px',
              fontWeight: 'bold',
            }}
          >
            SF
          </div>

          <h2 className="fw-bold mb-1">
            Salesman Login
          </h2>

          <p className="text-muted mb-0">
            Standard Fruit Products
          </p>

        </div>

        <form onSubmit={handleLogin}>

          <div className="mb-3">

            <label
              className="form-label fw-semibold"
              htmlFor="salesman-email"
            >
              Email Address
            </label>

            <input
              id="salesman-email"
              type="email"
              className="form-control form-control-lg"
              placeholder="Enter your email"
              autoComplete="username"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />

          </div>

          <div className="mb-3">

            <label
              className="form-label fw-semibold"
              htmlFor="salesman-password"
            >
              Password
            </label>

            <input
              id="salesman-password"
              type="password"
              className="form-control form-control-lg"
              placeholder="Enter your password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />

          </div>

          {error && (
            <div
              className="alert alert-danger py-2"
              role="alert"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            className="btn btn-success btn-lg w-100 fw-semibold"
            disabled={loading}
          >
            {loading ? 'Signing In...' : 'Sign In'}
          </button>

        </form>

        <div className="text-center mt-4">
          <small className="text-muted">
            Authorized Salesmen Only
          </small>
        </div>

      </div>
    </main>
  );
}

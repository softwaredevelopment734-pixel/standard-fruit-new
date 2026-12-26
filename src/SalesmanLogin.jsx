
import { useState } from 'react';
import { signInWithEmailAndPassword, signOut } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { salesmanAuth, db } from '../services/firebase';

export default function SalesmanLogin() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleLogin(event) {
    event.preventDefault();
    setError('');
    setLoading(true);

    try {
      const result = await signInWithEmailAndPassword(
        salesmanAuth,
        email.trim(),
        password
      );

      const profileRef = doc(db, 'salesmen', result.user.uid);
      const profileSnap = await getDoc(profileRef);

      if (
        !profileSnap.exists() ||
        profileSnap.data().status !== 'active'
      ) {
        await signOut(salesmanAuth);
        setError('Your salesman account is inactive. Contact company.');
        return;
      }
    } catch (error) {
      console.error('Salesman login error:', error);
      setError('Login failed. Email ya password check karein.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="container py-5">
      <form
        className="card shadow-sm p-4 mx-auto"
        style={{ maxWidth: 420 }}
        onSubmit={handleLogin}
      >
        <h1 className="h3">Salesman Login</h1>

        <p className="text-muted">
          Standard Fruit Products
        </p>

        <label className="form-label" htmlFor="salesman-email">
          Email
        </label>

        <input
          id="salesman-email"
          className="form-control mb-3"
          type="email"
          autoComplete="username"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />

        <label className="form-label" htmlFor="salesman-password">
          Password
        </label>

        <input
          id="salesman-password"
          className="form-control mb-3"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />

        {error && (
          <p className="text-danger" role="alert">
            {error}
          </p>
        )}

        <button
          type="submit"
          className="btn btn-success"
          disabled={loading}
        >
          {loading ? 'Signing In...' : 'Salesman Sign In'}
        </button>
      </form>
    </main>
  );
}

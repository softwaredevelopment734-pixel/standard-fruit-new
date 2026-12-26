import { useState } from 'react';
import { signInWithEmailAndPassword } from 'firebase/auth';
import { auth } from '../services/firebase';

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleLogin(event) {
    event.preventDefault();
    setError('');
    setLoading(true);

    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
    } catch {
      setError('Sign-in failed. Check your email and password.');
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
        <h1 className="h3">Company Login</h1>
        <p className="text-muted">Standard Fruit Products</p>

        <label className="form-label" htmlFor="email">Email</label>
        <input
          id="email"
          className="form-control mb-3"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />

        <label className="form-label" htmlFor="password">Password</label>
        <input
          id="password"
          className="form-control mb-3"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />

        {error && <p className="text-danger" role="alert">{error}</p>}
        <button className="btn btn-success" disabled={loading}>
          {loading ? 'Signing In...' : 'Sign In'}
        </button>
      </form>
    </main>
  );
}
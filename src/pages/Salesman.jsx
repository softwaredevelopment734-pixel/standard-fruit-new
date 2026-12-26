
import { useEffect, useState } from 'react';

import {
  createUserWithEmailAndPassword,
  signOut,
} from 'firebase/auth';

import {
  collection,
  doc,
  onSnapshot,
  setDoc,
  updateDoc,
  serverTimestamp,
} from 'firebase/firestore';

import { salesmanAuth, db } from '../services/firebase';

export default function Salesman() {
  const [salesmen, setSalesmen] = useState([]);

  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    phone: '',
    address: '',
  });

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    const unsubscribe = onSnapshot(
      collection(db, 'salesmen'),
      (snapshot) => {
        setSalesmen(
          snapshot.docs.map((item) => ({
            id: item.id,
            ...item.data(),
          }))
        );
      },
      (err) => {
        console.error(err);
        setError('Salesmen load nahi ho sake.');
      }
    );

    return () => unsubscribe();
  }, []);

  function handleChange(event) {
    setForm((previous) => ({
      ...previous,
      [event.target.name]: event.target.value,
    }));
  }

  async function handleSubmit(event) {
    event.preventDefault();

    setError('');
    setSuccess('');
    setLoading(true);

    let createdUser = null;

    try {
      const result = await createUserWithEmailAndPassword(
        salesmanAuth,
        form.email.trim(),
        form.password
      );

      createdUser = result.user;

      await setDoc(doc(db, 'salesmen', createdUser.uid), {
        name: form.name.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        address: form.address.trim(),
        status: 'active',
        createdAt: serverTimestamp(),
      });

      await signOut(salesmanAuth);

      setForm({
        name: '',
        email: '',
        password: '',
        phone: '',
        address: '',
      });

      setSuccess('Salesman account successfully create ho gaya.');

    } catch (err) {
      console.error('Salesman creation error:', err);

      setError(
        err.code === 'auth/email-already-in-use'
          ? 'Ye email pehle se registered hai.'
          : err.message || 'Salesman create nahi ho saka.'
      );

      try {
        await signOut(salesmanAuth);
      } catch (signOutError) {
        console.error(signOutError);
      }

    } finally {
      setLoading(false);
    }
  }

  async function changeStatus(salesman) {
    setError('');
    setSuccess('');

    const newStatus =
      salesman.status === 'active' ? 'inactive' : 'active';

    try {
      await updateDoc(doc(db, 'salesmen', salesman.id), {
        status: newStatus,
        statusUpdatedAt: serverTimestamp(),
      });

      setSuccess(
        `${salesman.name} account ${newStatus} ho gaya.`
      );

    } catch (err) {
      console.error(err);
      setError('Salesman status update nahi ho saka.');
    }
  }

  const activeSalesmen = salesmen.filter(
    (item) => item.status === 'active'
  );

  const inactiveSalesmen = salesmen.filter(
    (item) => item.status !== 'active'
  );

  function SalesmanTable({ title, data, active }) {
    return (
      <div className="card shadow-sm border-0 mb-4">

        <div className="card-header bg-white py-3">
          <h5 className="mb-0">
            {title} ({data.length})
          </h5>
        </div>

        <div className="table-responsive">
          <table className="table table-hover align-middle mb-0">

            <thead className="table-light">
              <tr>
                <th>Name</th>
                <th>Email</th>
                <th>Phone</th>
                <th>Address</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>

            <tbody>
              {data.map((salesman) => (
                <tr key={salesman.id}>
                  <td className="fw-semibold">
                    {salesman.name}
                  </td>

                  <td>{salesman.email}</td>
                  <td>{salesman.phone || '-'}</td>
                  <td>{salesman.address || '-'}</td>

                  <td>
                    <span
                      className={`badge ${
                        active ? 'bg-success' : 'bg-secondary'
                      }`}
                    >
                      {active ? 'Active' : 'Inactive'}
                    </span>
                  </td>

                  <td>
                    <button
                      type="button"
                      className={`btn btn-sm ${
                        active
                          ? 'btn-outline-danger'
                          : 'btn-outline-success'
                      }`}
                      onClick={() => changeStatus(salesman)}
                    >
                      {active ? 'Deactivate' : 'Activate'}
                    </button>
                  </td>
                </tr>
              ))}

              {data.length === 0 && (
                <tr>
                  <td
                    colSpan="6"
                    className="text-center text-muted py-4"
                  >
                    No salesman found.
                  </td>
                </tr>
              )}
            </tbody>

          </table>
        </div>
      </div>
    );
  }

  return (
    <div className="container-fluid py-4">

      <div className="mb-4">
        <h2 className="fw-bold">Salesman Management</h2>
        <p className="text-muted">
          Create and manage company salesmen.
        </p>
      </div>

      {error && (
        <div className="alert alert-danger">
          {error}
        </div>
      )}

      {success && (
        <div className="alert alert-success">
          {success}
        </div>
      )}

      <div className="row g-3 mb-4">

        <div className="col-md-6">
          <div className="card border-0 shadow-sm">
            <div className="card-body">
              <p className="text-muted mb-1">Active Salesmen</p>
              <h3 className="text-success mb-0">
                {activeSalesmen.length}
              </h3>
            </div>
          </div>
        </div>

        <div className="col-md-6">
          <div className="card border-0 shadow-sm">
            <div className="card-body">
              <p className="text-muted mb-1">Inactive Salesmen</p>
              <h3 className="text-secondary mb-0">
                {inactiveSalesmen.length}
              </h3>
            </div>
          </div>
        </div>

      </div>

      <div className="card shadow-sm border-0 mb-4">

        <div className="card-header bg-white py-3">
          <h5 className="mb-0">Create New Salesman</h5>
        </div>

        <div className="card-body">

          <form onSubmit={handleSubmit}>

            <div className="row g-3">

              <div className="col-md-6">
                <label className="form-label">
                  Salesman Name
                </label>

                <input
                  className="form-control"
                  name="name"
                  value={form.name}
                  onChange={handleChange}
                  required
                />
              </div>

              <div className="col-md-6">
                <label className="form-label">Email</label>

                <input
                  className="form-control"
                  type="email"
                  name="email"
                  value={form.email}
                  onChange={handleChange}
                  required
                />
              </div>

              <div className="col-md-6">
                <label className="form-label">Password</label>

                <input
                  className="form-control"
                  type="password"
                  name="password"
                  value={form.password}
                  onChange={handleChange}
                  minLength={6}
                  required
                />
              </div>

              <div className="col-md-6">
                <label className="form-label">
                  Phone Number
                </label>

                <input
                  className="form-control"
                  name="phone"
                  value={form.phone}
                  onChange={handleChange}
                />
              </div>

              <div className="col-12">
                <label className="form-label">Address</label>

                <input
                  className="form-control"
                  name="address"
                  value={form.address}
                  onChange={handleChange}
                />
              </div>

              <div className="col-12">
                <button
                  type="submit"
                  className="btn btn-success px-4"
                  disabled={loading}
                >
                  {loading ? 'Creating...' : 'Create Salesman'}
                </button>
              </div>

            </div>
          </form>

        </div>
      </div>

      <SalesmanTable
        title="Active Salesmen"
        data={activeSalesmen}
        active={true}
      />

      <SalesmanTable
        title="Inactive Salesmen"
        data={inactiveSalesmen}
        active={false}
      />

    </div>
  );
}

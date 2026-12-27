import { useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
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

const emptyForm = {
  name: '',
  email: '',
  password: '',
  phone: '',
  address: '',
};

function SalesmanTable({
  title, data, active, onChangeStatus, onReset, resettingId,
}) {
  return (
    <div className="card shadow-sm border-0 mb-4">
      <div className="card-header bg-white py-3">
        <h5 className="mb-0">{title} ({data.length})</h5>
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
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {data.map((salesman) => (
              <tr key={salesman.id}>
                <td className="fw-semibold">{salesman.name}</td>
                <td>{salesman.email}</td>
                <td>{salesman.phone || '-'}</td>
                <td>{salesman.address || '-'}</td>
                <td>
                  <span className={`badge ${active ? 'bg-success' : 'bg-secondary'}`}>
                    {active ? 'Active' : 'Inactive'}
                  </span>
                </td>
                <td>
                  <div className="d-flex flex-wrap gap-2">
                    <button
                      type="button"
                      className={`btn btn-sm ${active ? 'btn-outline-danger' : 'btn-outline-success'}`}
                      onClick={() => onChangeStatus(salesman)}
                    >
                      {active ? 'Deactivate' : 'Activate'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-warning"
                      disabled={resettingId !== null || !salesman.email}
                      onClick={() => onReset(salesman)}
                    >
                      {resettingId === salesman.id ? 'Sending...' : 'Reset Password'}
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {data.length === 0 && (
              <tr>
                <td colSpan={6} className="text-center text-muted py-4">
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

export default function Salesman() {
  const [salesmen, setSalesmen] = useState([]);
  const [form, setForm] = useState({ ...emptyForm });
  const [loading, setLoading] = useState(false);
  const [resettingId, setResettingId] = useState(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    return onSnapshot(
      collection(db, 'salesmen'),
      (snapshot) => {
        setSalesmen(snapshot.docs.map((item) => ({
          ...item.data(),
          id: item.id,
        })));
      },
      () => setError('Salesmen load nahi ho sake.')
    );
  }, []);

  function handleChange(event) {
    const { name, value } = event.target;
    setForm((previous) => ({ ...previous, [name]: value }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setSuccess('');
    setLoading(true);

    try {
      const result = await createUserWithEmailAndPassword(
        salesmanAuth, form.email.trim(), form.password
      );
      await setDoc(doc(db, 'salesmen', result.user.uid), {
        name: form.name.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        address: form.address.trim(),
        status: 'active',
        createdAt: serverTimestamp(),
      });
      setForm({ ...emptyForm });
      setSuccess('Salesman account create ho gaya.');
    } catch (err) {
      setError(err.code === 'auth/email-already-in-use'
        ? 'Ye email pehle se registered hai.'
        : err.message || 'Salesman create nahi ho saka.');
    } finally {
      try {
        await signOut(salesmanAuth);
      } catch (err) {
        console.error(err);
      }
      setLoading(false);
    }
  }

  async function changeStatus(salesman) {
    setError('');
    setSuccess('');
    const status = salesman.status === 'active' ? 'inactive' : 'active';
    try {
      await updateDoc(doc(db, 'salesmen', salesman.id), {
        status,
        statusUpdatedAt: serverTimestamp(),
      });
      setSuccess(`${salesman.name} account ${status} ho gaya.`);
    } catch {
      setError('Status update nahi ho saka.');
    }
  }

  async function resetPassword(salesman) {
    setError('');
    setSuccess('');
    setResettingId(salesman.id);
    try {
      await sendPasswordResetEmail(salesmanAuth, salesman.email.trim());
      setSuccess(`Password reset email ${salesman.email} ke liye request ho gayi.`);
    } catch (err) {
      setError(`Reset email request nahi ho saki: ${err.message}`);
    } finally {
      setResettingId(null);
    }
  }

  const activeSalesmen = salesmen.filter((item) => item.status === 'active');
  const inactiveSalesmen = salesmen.filter((item) => item.status !== 'active');

  return (
    <div className="container-fluid py-4">
      <div className="mb-4">
        <h2 className="fw-bold">Salesman Management</h2>
        <p className="text-muted">Create and manage company salesmen.</p>
      </div>

      {error && <div className="alert alert-danger">{error}</div>}
      {success && <div className="alert alert-success">{success}</div>}

      <div className="row g-3 mb-4">
        {[
          ['Active Salesmen', activeSalesmen.length, 'text-success'],
          ['Inactive Salesmen', inactiveSalesmen.length, 'text-secondary'],
        ].map(([label, count, color]) => (
          <div className="col-md-6" key={label}>
            <div className="card border-0 shadow-sm">
              <div className="card-body">
                <p className="text-muted mb-1">{label}</p>
                <h3 className={`${color} mb-0`}>{count}</h3>
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="card shadow-sm border-0 mb-4">
        <div className="card-header bg-white py-3">
          <h5 className="mb-0">Create New Salesman</h5>
        </div>
        <div className="card-body">
          <form onSubmit={handleSubmit}>
            <div className="row g-3">
              {[
                { name: 'name', label: 'Salesman Name', required: true },
                { name: 'email', label: 'Email', type: 'email', required: true },
                { name: 'password', label: 'Password', type: 'password', minLength: 6, required: true },
                { name: 'phone', label: 'Phone Number', type: 'tel' },
                { name: 'address', label: 'Address', fullWidth: true },
              ].map((field) => (
                <div key={field.name} className={field.fullWidth ? 'col-12' : 'col-md-6'}>
                  <label className="form-label" htmlFor={`salesman-${field.name}`}>
                    {field.label}
                  </label>
                  <input
                    id={`salesman-${field.name}`}
                    className="form-control"
                    type={field.type || 'text'}
                    name={field.name}
                    value={form[field.name]}
                    onChange={handleChange}
                    minLength={field.minLength}
                    required={field.required}
                  />
                </div>
              ))}
              <div className="col-12">
                <button type="submit" className="btn btn-success px-4" disabled={loading}>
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
        active
        onChangeStatus={changeStatus}
        onReset={resetPassword}
        resettingId={resettingId}
      />
      <SalesmanTable
        title="Inactive Salesmen"
        data={inactiveSalesmen}
        active={false}
        onChangeStatus={changeStatus}
        onReset={resetPassword}
        resettingId={resettingId}
      />
    </div>
  );
}
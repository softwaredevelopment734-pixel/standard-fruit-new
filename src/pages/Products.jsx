
import { useEffect, useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  runTransaction,
  serverTimestamp,
} from 'firebase/firestore';
import { db } from '../services/firebase';

const LOW_STOCK_LIMIT = 20;

const emptyForm = {
  name: '',
  cartons: '',
  bottlesPerCarton: '',
  pricePerBottle: '',
  pricePerCarton: '',
};

const emptyMovement = {
  productId: '',
  type: 'in',
  cartons: '',
};

const money = (value) =>
  `Rs. ${Number(value || 0).toLocaleString('en-PK')}`;

const isLowStock = (p) => {
  const cartons = Number(p.cartons ?? 0);
  return cartons > 0 && cartons <= LOW_STOCK_LIMIT;
};

const isOutOfStock = (p) => Number(p.cartons ?? 0) === 0;
const isInStock = (p) => Number(p.cartons ?? 0) > LOW_STOCK_LIMIT;

export default function Products() {
  const [products, setProducts] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [movement, setMovement] = useState(emptyMovement);
  const [editingId, setEditingId] = useState(null);
  const [search, setSearch] = useState('');
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const [stockFilter, setStockFilter] = useState('all');

  useEffect(() => {
    const unsubscribe = onSnapshot(
      collection(db, 'products'),
      (snapshot) => {
        setProducts(snapshot.docs.map((item) => ({
          ...item.data(),
          id: item.id,
        })));
      },
      (error) => setMessage(`Products load nahi huay: ${error.message}`)
    );

    return () => unsubscribe();
  }, []);

  const lowStockProducts = products.filter(isLowStock);
  const outOfStockProducts = products.filter(isOutOfStock);

  const totalCartons = products.reduce(
    (sum, p) => sum + Number(p.cartons || 0), 0
  );

  const totalBottles = products.reduce(
    (sum, p) =>
      sum + Number(p.cartons || 0) * Number(p.bottlesPerCarton || 0),
    0
  );

  const stockValue = products.reduce(
    (sum, p) =>
      sum + Number(p.cartons || 0) * Number(p.pricePerCarton || 0),
    0
  );

  const cards = [
    { label: 'Total Products', value: products.length },
    { label: 'Total Cartons', value: totalCartons },
    { label: 'Low Stock Products', value: lowStockProducts.length, filter: 'low' },
    { label: 'Out of Stock', value: outOfStockProducts.length, filter: 'out' },
    { label: 'In Stock', value: products.filter(isInStock).length, filter: 'in' },
    { label: 'Total Bottles', value: totalBottles },
    { label: 'Stock Value', value: money(stockValue) },
  ];

  const filteredProducts = products.filter((p) => {
    const matchesSearch = String(p.name || '')
      .toLowerCase()
      .includes(search.trim().toLowerCase());

    if (stockFilter === 'low') return matchesSearch && isLowStock(p);
    if (stockFilter === 'out') return matchesSearch && isOutOfStock(p);
    if (stockFilter === 'in') return matchesSearch && isInStock(p);
    return matchesSearch;
  });

  const listTitle = {
    all: 'Product List',
    low: 'Low Stock Products',
    out: 'Out of Stock Products',
    in: 'In Stock Products',
  }[stockFilter];

  function selectFilter(filter) {
    setStockFilter((prev) => (prev === filter ? 'all' : filter));
    setSearch('');
  }

  function handleChange(e) {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
  }

  function resetForm() {
    setForm(emptyForm);
    setEditingId(null);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!form.name.trim() || saving) return;

    const data = {
      name: form.name.trim(),
      bottlesPerCarton: Number(form.bottlesPerCarton),
      pricePerBottle: Number(form.pricePerBottle),
      pricePerCarton: Number(form.pricePerCarton),
    };

    setSaving(true);
    setMessage('');

    try {
      if (editingId) {
        await runTransaction(db, async (transaction) => {
          const ref = doc(db, 'products', editingId);
          const snapshot = await transaction.get(ref);
          if (!snapshot.exists()) throw new Error('Product nahi mila.');

          const cartons = Number(snapshot.data().cartons || 0);
          transaction.update(ref, {
            ...data,
            totalBottles: cartons * data.bottlesPerCarton,
          });
        });
        setMessage('Product Updated');
      } else {
        await addDoc(collection(db, 'products'), {
          ...data,
          cartons: Number(form.cartons),
          totalBottles: Number(form.cartons) * data.bottlesPerCarton,
          createdAt: serverTimestamp(),
        });
        setMessage('Product Saved');
      }
      resetForm();
    } catch (error) {
      setMessage(`Save nahi hua: ${error.message}`);
    } finally {
      setSaving(false);
    }
  }

  function handleEdit(p) {
    setEditingId(p.id);
    setForm({
      name: p.name || '',
      cartons: String(p.cartons ?? ''),
      bottlesPerCarton: String(p.bottlesPerCarton ?? ''),
      pricePerBottle: String(p.pricePerBottle ?? ''),
      pricePerCarton: String(p.pricePerCarton ?? ''),
    });
    setMessage('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function handleDelete(id) {
    if (saving || !window.confirm('Kya yeh product delete karna hai?')) return;

    setSaving(true);
    try {
      await deleteDoc(doc(db, 'products', id));
      if (editingId === id) resetForm();
      if (movement.productId === id) setMovement(emptyMovement);
      setMessage('Product Deleted');
    } catch (error) {
      setMessage(`Delete nahi hua: ${error.message}`);
    } finally {
      setSaving(false);
    }
  }

  function openMovement(p) {
    setMovement({ ...emptyMovement, productId: p.id });
    setMessage('');
    document.getElementById('stock-movement')?.scrollIntoView({
      behavior: 'smooth',
      block: 'center',
    });
  }

  async function saveMovement(e) {
    e.preventDefault();
    if (saving) return;

    const quantity = Number(movement.cartons);
    if (!movement.productId || !Number.isInteger(quantity) || quantity <= 0) {
      setMessage('Product aur cartons ki sahi quantity select karo.');
      return;
    }

    setSaving(true);
    setMessage('');

    try {
      const productRef = doc(db, 'products', movement.productId);

      await runTransaction(db, async (transaction) => {
        const snapshot = await transaction.get(productRef);
        if (!snapshot.exists()) throw new Error('Product nahi mila.');

        const product = snapshot.data();
        const before = Number(product.cartons || 0);
        const after = before + (movement.type === 'in' ? quantity : -quantity);

        if (after < 0) {
          throw new Error(`Sirf ${before} cartons available hain.`);
        }

        transaction.update(productRef, {
          cartons: after,
          totalBottles: after * Number(product.bottlesPerCarton || 0),
        });
      });

      if (editingId === movement.productId) resetForm();
      setMovement(emptyMovement);
      setMessage('Stock Updated');
    } catch (error) {
      setMessage(`Stock update nahi hua: ${error.message}`);
    } finally {
      setSaving(false);
    }
  }

  const fields = [
    { name: 'name', label: 'Product Name', type: 'text' },
    { name: 'cartons', label: 'Cartons', type: 'number' },
    { name: 'bottlesPerCarton', label: 'Bottles Per Carton', type: 'number' },
    { name: 'pricePerBottle', label: 'Price Per Bottle', type: 'number' },
    { name: 'pricePerCarton', label: 'Price Per Carton', type: 'number' },
  ];

  return (
    <main className="container-fluid py-4">
      <h1 className="fw-bold">Products & Stock</h1>
      <p className="text-muted">Manage product prices and available stock.</p>

      {message && <div className="alert alert-info">{message}</div>}

      {lowStockProducts.length > 0 && (
        <div className="alert alert-warning">
          <h5 className="alert-heading">Low Stock Warning</h5>
          <p className="mb-2">
            In products ka stock {LOW_STOCK_LIMIT} cartons ya us se kam hai:
          </p>
          <ul className="mb-0">
            {lowStockProducts.map((p) => (
              <li key={p.id}>
                <strong>{p.name}</strong> — {p.cartons} cartons left
              </li>
            ))}
          </ul>
        </div>
      )}

      {outOfStockProducts.length > 0 && (
        <div className="alert alert-danger">
          <h5 className="alert-heading">Out of Stock</h5>
          <ul className="mb-0">
            {outOfStockProducts.map((p) => (
              <li key={p.id}>{p.name} — 0 cartons</li>
            ))}
          </ul>
        </div>
      )}

      <div className="row g-3 mb-4">
        {cards.map((card) => {
          const active = Boolean(card.filter && stockFilter === card.filter);
          const color = card.filter === 'in'
            ? 'success'
            : card.filter === 'low' ? 'warning' : 'danger';

          const content = (
            <div className="card-body">
              <div className="text-muted small">{card.label}</div>
              <h3 className={`fw-bold mb-0 ${card.filter ? `text-${color}` : ''}`}>
                {card.value}
              </h3>
              {card.filter && (
                <div className="small mt-2">
                  {active ? 'Show all products' : 'View products'}
                </div>
              )}
            </div>
          );

          return (
            <div className="col-6 col-md-4" key={card.label}>
              {card.filter ? (
                <button
                  type="button"
                  className={`card shadow-sm h-100 w-100 text-start ${
                    active ? `border-${color}` : 'border-0'
                  }`}
                  aria-pressed={active}
                  onClick={() => selectFilter(card.filter)}
                >
                  {content}
                </button>
              ) : (
                <div className="card shadow-sm h-100 border-0">{content}</div>
              )}
            </div>
          );
        })}
      </div>

      <section className="card border-0 shadow-sm mb-4">
        <div className="card-body">
          <h4 className="mb-3">{editingId ? 'Edit Product' : 'Add Product'}</h4>
          <form onSubmit={handleSubmit}>
            <div className="row g-3">
              {fields.map(({ name, label, type }) => (
                <div className="col-12 col-md-6" key={name}>
                  <label className="form-label" htmlFor={name}>{label}</label>
                  <input
                    id={name}
                    className="form-control"
                    name={name}
                    type={type}
                    min={type === 'number' ? 0 : undefined}
                    step={type === 'number'
                      ? (name.startsWith('price') ? '0.01' : '1')
                      : undefined}
                    value={form[name]}
                    onChange={handleChange}
                    readOnly={Boolean(editingId && name === 'cartons')}
                    required
                  />
                </div>
              ))}
            </div>

            {editingId && (
              <p className="small text-muted mt-2">
                Cartons change karne ke liye Stock In / Out use karo.
              </p>
            )}

            <p className="mt-3 mb-2">
              Total Bottles: <strong>
                {Number(form.cartons) * Number(form.bottlesPerCarton)}
              </strong>
            </p>

            <div className="d-flex gap-2">
              <button type="submit" className="btn btn-success" disabled={saving}>
                {saving ? 'Saving...' : editingId ? 'Update Product' : 'Save Product'}
              </button>
              {editingId && (
                <button type="button" className="btn btn-outline-secondary" onClick={resetForm}>
                  Cancel
                </button>
              )}
            </div>
          </form>
        </div>
      </section>

      <section className="card border-0 shadow-sm mb-4" id="stock-movement">
        <div className="card-body">
          <h4>Stock In / Out</h4>
          <form onSubmit={saveMovement}>
            <div className="row g-3">
              <div className="col-12 col-md-6">
                <label className="form-label" htmlFor="movement-product">Product</label>
                <select
                  id="movement-product"
                  className="form-select"
                  value={movement.productId}
                  onChange={(e) => setMovement({ ...movement, productId: e.target.value })}
                  required
                >
                  <option value="">Select product</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} — {p.cartons} cartons
                    </option>
                  ))}
                </select>
              </div>
              <div className="col-12 col-md-6">
                <label className="form-label" htmlFor="movement-type">Movement Type</label>
                <select
                  id="movement-type"
                  className="form-select"
                  value={movement.type}
                  onChange={(e) => setMovement({ ...movement, type: e.target.value })}
                >
                  <option value="in">Stock In — cartons aaye</option>
                  <option value="out">Stock Out — cartons gaye</option>
                </select>
              </div>
              <div className="col-12 col-md-6">
                <label className="form-label" htmlFor="movement-cartons">Number of Cartons</label>
                <input
                  id="movement-cartons"
                  className="form-control"
                  type="number"
                  min="1"
                  step="1"
                  value={movement.cartons}
                  onChange={(e) => setMovement({ ...movement, cartons: e.target.value })}
                  required
                />
              </div>
            </div>
            <button type="submit" className="btn btn-primary mt-3" disabled={saving}>
              {saving ? 'Saving...' : 'Save Stock Entry'}
            </button>
          </form>
        </div>
      </section>

      <section className="card border-0 shadow-sm">
        <div className="card-body">
          <div className="d-flex flex-wrap align-items-center gap-2">
            <h4 className="mb-0">{listTitle}</h4>
            {stockFilter !== 'all' && (
              <button
                type="button"
                className="btn btn-sm btn-outline-secondary"
                onClick={() => selectFilter('all')}
              >
                Show All
              </button>
            )}
          </div>

          <input
            className="form-control my-3"
            placeholder="Search product..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />

          <div className="table-responsive">
            <table className="table table-hover align-middle">
              <thead className="table-dark">
                <tr>
                  <th>Product</th>
                  <th>Cartons</th>
                  <th>Total Bottles</th>
                  <th>Price / Bottle</th>
                  <th>Price / Carton</th>
                  <th>Stock Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredProducts.map((p) => (
                  <tr key={p.id}>
                    <td className="fw-semibold">{p.name}</td>
                    <td>{p.cartons}</td>
                    <td>{Number(p.cartons || 0) * Number(p.bottlesPerCarton || 0)}</td>
                    <td>{money(p.pricePerBottle)}</td>
                    <td>{money(p.pricePerCarton)}</td>
                    <td>
                      {isOutOfStock(p) ? (
                        <span className="badge bg-danger">Out of Stock</span>
                      ) : isLowStock(p) ? (
                        <span className="badge bg-warning text-dark">Low Stock</span>
                      ) : (
                        <span className="badge bg-success">In Stock</span>
                      )}
                    </td>
                    <td>
                      <div className="d-flex flex-wrap gap-2">
                        <button
                          type="button"
                          className="btn btn-sm btn-outline-success"
                          onClick={() => openMovement(p)}
                        >
                          Stock In / Out
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-outline-primary"
                          onClick={() => handleEdit(p)}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-outline-danger"
                          onClick={() => handleDelete(p.id)}
                          disabled={saving}
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {filteredProducts.length === 0 && (
                  <tr>
                    <td colSpan={7} className="text-center text-muted py-4">
                      No matching products found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </main>
  );
}
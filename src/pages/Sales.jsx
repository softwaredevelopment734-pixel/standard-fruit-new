
import { useEffect, useState } from 'react';
import {
  collection,
  onSnapshot,
  serverTimestamp,
  runTransaction,
  doc,
} from 'firebase/firestore';
import { db } from '../services/firebase';
import { Trash2 } from 'lucide-react';

const getToday = () => {
  const date = new Date();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export default function Sales() {
  const [products, setProducts] = useState([]);
  const [sales, setSales] = useState([]);
  const [productId, setProductId] = useState('');
  const [quantity, setQuantity] = useState('');
  const [salePrice, setSalePrice] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [saleDate, setSaleDate] = useState(getToday());
  const [loading, setLoading] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [message, setMessage] = useState('');

  useEffect(() => {
    const unsubscribeProducts = onSnapshot(
      collection(db, 'products'),
      snapshot => {
        setProducts(snapshot.docs.map(item => ({
          id: item.id,
          ...item.data(),
        })));
      }
    );

    const unsubscribeSales = onSnapshot(
      collection(db, 'sales'),
      snapshot => {
        setSales(snapshot.docs.map(item => ({
          id: item.id,
          ...item.data(),
        })));
      }
    );

    return () => {
      unsubscribeProducts();
      unsubscribeSales();
    };
  }, []);

  const selectedProduct = products.find(
    product => product.id === productId
  );

  const total = Number(quantity || 0) * Number(salePrice || 0);

  async function handleSale(event) {
    event.preventDefault();
    setMessage('');

    if (!productId || !quantity || !salePrice || !customerName.trim() || !saleDate) {
      setMessage('Please complete all required fields.');
      return;
    }

    const qty = Number(quantity);
    const price = Number(salePrice);

    if (!Number.isInteger(qty) || qty <= 0 || price <= 0) {
      setMessage('Enter a valid quantity and sale price.');
      return;
    }

    setLoading(true);

    try {
      const productRef = doc(db, 'products', productId);
      const saleRef = doc(collection(db, 'sales'));

      await runTransaction(db, async transaction => {
        const productSnapshot = await transaction.get(productRef);

        if (!productSnapshot.exists()) {
          throw new Error('Product not found.');
        }

        const product = productSnapshot.data();
        const bottlesPerCarton = Number(product.bottlesPerCarton || 1);
        const currentBottles = Number(
          product.totalBottles ??
          Number(product.cartons || 0) * bottlesPerCarton
        );

        if (qty > currentBottles) {
          throw new Error('Not enough stock available.');
        }

        const remainingBottles = currentBottles - qty;

        transaction.update(productRef, {
          totalBottles: remainingBottles,
          cartons: remainingBottles / bottlesPerCarton,
        });

        transaction.set(saleRef, {
          productId,
          productName: product.name,
          customerName: customerName.trim(),
          quantity: qty,
          salePrice: price,
          totalAmount: qty * price,
          saleDate,
          createdAt: serverTimestamp(),
        });
      });

      setMessage('Sale saved successfully!');
      setProductId('');
      setQuantity('');
      setSalePrice('');
      setCustomerName('');
      setSaleDate(getToday());
    } catch (error) {
      setMessage(error.message || 'Sale could not be saved.');
    } finally {
      setLoading(false);
    }
  }

  async function handleDeleteSale(sale) {
    setMessage('');

    if (!window.confirm(
      `Delete this sale of ${sale.productName}? Stock will be restored.`
    )) {
      return;
    }

    setDeletingId(sale.id);

    try {
      const saleRef = doc(db, 'sales', sale.id);
      const productRef = doc(db, 'products', sale.productId);

      await runTransaction(db, async transaction => {
        const saleSnapshot = await transaction.get(saleRef);
        const productSnapshot = await transaction.get(productRef);

        if (!saleSnapshot.exists()) {
          throw new Error('Sale record not found.');
        }

        if (!productSnapshot.exists()) {
          throw new Error('Product not found. Sale was not deleted.');
        }

        const savedSale = saleSnapshot.data();
        const product = productSnapshot.data();

        const bottlesPerCarton = Number(product.bottlesPerCarton || 1);
        const currentBottles = Number(
          product.totalBottles ??
          Number(product.cartons || 0) * bottlesPerCarton
        );

        const restoredBottles =
          currentBottles + Number(savedSale.quantity || 0);

        transaction.update(productRef, {
          totalBottles: restoredBottles,
          cartons: restoredBottles / bottlesPerCarton,
        });

        transaction.delete(saleRef);
      });

      setMessage('Sale deleted and stock restored successfully!');
    } catch (error) {
      setMessage(error.message || 'Sale could not be deleted.');
    } finally {
      setDeletingId(null);
    }
  }

  const totalSales = sales.reduce(
    (sum, sale) => sum + Number(sale.totalAmount || 0),
    0
  );

  const sortedSales = [...sales].sort((a, b) =>
    String(b.saleDate || '').localeCompare(String(a.saleDate || ''))
  );

  return (
    <div className="container-fluid py-4">
      <h2 className="fw-bold mb-1">Sales Management</h2>
      <p className="text-secondary">
        Manage company sales and sale records.
      </p>

      <div className="row g-3 mb-4">
        <div className="col-md-4">
          <div className="card border-0 shadow-sm p-3">
            <p className="text-secondary mb-1">Total Sales Records</p>
            <h3>{sales.length}</h3>
          </div>
        </div>

        <div className="col-md-4">
          <div className="card border-0 shadow-sm p-3">
            <p className="text-secondary mb-1">Total Sales Amount</p>
            <h3>Rs. {totalSales.toLocaleString()}</h3>
          </div>
        </div>

        <div className="col-md-4">
          <div className="card border-0 shadow-sm p-3">
            <p className="text-secondary mb-1">Available Products</p>
            <h3>{products.length}</h3>
          </div>
        </div>
      </div>

      <div className="card border-0 shadow-sm p-4 mb-4">
        <h5 className="fw-bold mb-3">Create New Sale</h5>

        {message && (
          <div className="alert alert-info">{message}</div>
        )}

        <form onSubmit={handleSale}>
          <div className="row g-3">
            <div className="col-md-6">
              <label className="form-label">Customer / Shopkeeper Name *</label>
              <input
                className="form-control"
                value={customerName}
                onChange={e => setCustomerName(e.target.value)}
                placeholder="Enter customer name"
                required
              />
            </div>

            <div className="col-md-6">
              <label className="form-label">Sale Date *</label>
              <input
                type="date"
                className="form-control"
                value={saleDate}
                onChange={e => setSaleDate(e.target.value)}
                required
              />
            </div>

            <div className="col-md-6">
              <label className="form-label">Select Product *</label>
              <select
                className="form-select"
                value={productId}
                onChange={e => {
                  const id = e.target.value;
                  setProductId(id);
                  const product = products.find(p => p.id === id);
                  setSalePrice(
                    product ? String(product.pricePerBottle || '') : ''
                  );
                }}
                required
              >
                <option value="">Choose product</option>
                {products.map(product => (
                  <option key={product.id} value={product.id}>
                    {product.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="col-md-6">
              <label className="form-label">Quantity (Bottles) *</label>
              <input
                type="number"
                min="1"
                step="1"
                className="form-control"
                value={quantity}
                onChange={e => setQuantity(e.target.value)}
                required
              />
              {selectedProduct && (
                <small className="text-secondary">
                  Available: {selectedProduct.totalBottles ??
                    Number(selectedProduct.cartons || 0) *
                    Number(selectedProduct.bottlesPerCarton || 1)
                  } bottles
                </small>
              )}
            </div>

            <div className="col-md-6">
              <label className="form-label">Sale Price (Per Bottle) *</label>
              <input
                type="number"
                min="0.01"
                step="0.01"
                className="form-control"
                value={salePrice}
                onChange={e => setSalePrice(e.target.value)}
                required
              />
            </div>

            <div className="col-md-6">
              <label className="form-label">Total Amount</label>
              <input
                className="form-control"
                value={`Rs. ${total.toLocaleString()}`}
                readOnly
              />
            </div>
          </div>

          <button
            type="submit"
            className="btn btn-success mt-4"
            disabled={loading}
          >
            {loading ? 'Saving Sale...' : 'Save Sale'}
          </button>
        </form>
      </div>

      <div className="card border-0 shadow-sm p-4">
        <h5 className="fw-bold mb-3">Sales Records</h5>

        <div className="table-responsive">
          <table className="table table-hover align-middle">
            <thead>
              <tr>
                <th>Date</th>
                <th>Customer</th>
                <th>Product</th>
                <th>Quantity</th>
                <th>Price</th>
                <th>Total</th>
                <th>Action</th>
              </tr>
            </thead>

            <tbody>
              {sortedSales.map(sale => (
                <tr key={sale.id}>
                  <td>
                    {sale.saleDate ||
                      sale.createdAt?.toDate?.().toLocaleDateString() ||
                      '—'}
                  </td>
                  <td>{sale.customerName}</td>
                  <td>{sale.productName}</td>
                  <td>{sale.quantity}</td>
                  <td>Rs. {Number(sale.salePrice).toLocaleString()}</td>
                  <td>Rs. {Number(sale.totalAmount).toLocaleString()}</td>
                  <td>
                    <button
                      className="btn btn-sm btn-outline-danger"
                      onClick={() => handleDeleteSale(sale)}
                      disabled={deletingId === sale.id}
                      title="Delete sale and restore stock"
                    >
                      <Trash2 size={16} />
                      {deletingId === sale.id ? 'Deleting...' : ' Delete'}
                    </button>
                  </td>
                </tr>
              ))}

              {sales.length === 0 && (
                <tr>
                  <td colSpan="7" className="text-center text-secondary py-4">
                    No sales records yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

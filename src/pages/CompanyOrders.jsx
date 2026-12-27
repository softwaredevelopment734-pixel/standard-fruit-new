import { useEffect, useState } from 'react';
import {
  collection,
  onSnapshot,
  doc,
  runTransaction,
  serverTimestamp,
} from 'firebase/firestore';
import { QRCodeSVG } from 'qrcode.react';
import { auth, db } from '../services/firebase';

const WEBSITE =
  'https://softwaredevelopment734-pixel.github.io/Hasnain-Jawascript-Store/';

function getOrderItems(order) {
  if (Array.isArray(order.items)) return order.items;

  return [{
    productId: order.productId,
    productName: order.productName,
    quantity: order.quantity,
    unit: 'bottle',
    unitQuantity: order.quantity,
  }];
}

function money(value) {
  return Number(value || 0).toLocaleString('en-PK', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function today() {
  return new Date().toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function lineTotal(item) {
  return Number(
    item.totalAmount ??
      Number(item.unitQuantity ?? item.quantity ?? 0) *
        Number(item.salePrice ?? 0)
  );
}

const invoiceCSS = `
  .invoice-sheet {
    background: white;
    color: #183b2b;
    padding: 24px;
    max-width: 794px;
    margin: 0 auto;
    font-family: Arial, sans-serif;
    border: 1px solid #c7d7ce;
  }
  .invoice-header {
    text-align: center;
    border-bottom: 2px solid #276345;
    padding-bottom: 18px;
  }
  .invoice-header h1 {
    font-family: Georgia, serif;
    font-size: 32px;
    font-weight: bold;
  }
  .invoice-meta {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
    margin: 20px 0;
  }
  .invoice-table {
    width: 100%;
    border-collapse: collapse;
    color: #183b2b;
  }
  .invoice-table th {
    background: #20583b;
    color: white;
    text-align: center;
  }
  .invoice-table th, .invoice-table td {
    border: 1px solid #b7cabc;
    padding: 10px 6px;
    text-align: center;
  }
  .invoice-bottom {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    margin-top: 32px;
  }
  .invoice-box {
    border: 1px solid #276345;
    min-width: 125px;
    padding: 12px;
  }
  .invoice-qr {
    text-align: center;
    margin-top: 24px;
  }
  @page { size: A4 portrait; margin: 12mm; }
  @media print {
    body * { visibility: hidden !important; }
    #print-invoice, #print-invoice * {
      visibility: visible !important;
    }
    #print-invoice {
      position: absolute;
      left: 0;
      top: 0;
      width: 100%;
    }
    .invoice-sheet {
      border: none;
      padding: 0;
      max-width: none;
    }
    .invoice-table th {
      print-color-adjust: exact;
      -webkit-print-color-adjust: exact;
    }
    .invoice-table tr, .invoice-bottom, .invoice-qr {
      break-inside: avoid;
    }
    .invoice-controls { display: none !important; }
  }
`;

export default function CompanyOrders() {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');
  const [invoice, setInvoice] = useState(null);
  const [clNumber, setClNumber] = useState('');

  useEffect(() => {
    if (invoice) {
      document.getElementById('invoice-panel')?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    }
  }, [invoice]);

  useEffect(() => onSnapshot(collection(db, 'orders'), snapshot => {
    const records = snapshot.docs.map(item => ({
      ...item.data(),
      id: item.id,
    }));

    records.sort((a, b) =>
      String(b.orderDate || '').localeCompare(String(a.orderDate || ''))
    );

    setOrders(records);
    setLoading(false);
  }, err => {
    setError(err.message);
    setLoading(false);
  }), []);

  async function reviewOrder(orderId, status) {
    if (busyId) return;
    setBusyId(orderId);
    setError('');

    try {
      const user = auth.currentUser;
      if (!user) throw new Error('Company login dobara karo.');

      await runTransaction(db, async transaction => {
        const orderRef = doc(db, 'orders', orderId);
        const snap = await transaction.get(orderRef);
        if (!snap.exists()) throw new Error('Order nahi mila.');

        const order = snap.data();
        if (order.status !== 'pending') {
          throw new Error('Yeh order pehle hi review ho chuka hai.');
        }

        if (status === 'confirmed') {
          const items = getOrderItems(order);
          if (!items.length) {
            throw new Error('Order mein product nahi hai.');
          }

          const quantities = new Map();
          for (const item of items) {
            const quantity = item.quantity;
            if (
              !item.productId ||
              typeof item.productId !== 'string' ||
              !Number.isInteger(quantity) ||
              quantity <= 0
            ) {
              throw new Error('Product ID ya bottle quantity sahi nahi hai.');
            }
            quantities.set(
              item.productId,
              (quantities.get(item.productId) || 0) + quantity
            );
          }

          const updates = [];
          for (const [productId, quantity] of quantities) {
            const ref = doc(db, 'products', productId);
            const productSnap = await transaction.get(ref);
            if (!productSnap.exists()) {
              throw new Error('Product nahi mila.');
            }

            const product = productSnap.data();
            const perCarton = Number(product.bottlesPerCarton);
            const stock = Number(
              product.totalBottles ?? Number(product.cartons) * perCarton
            );
            if (!Number.isInteger(stock) || stock < quantity) {
              throw new Error(`${product.name || 'Product'} ka stock kam hai.`);
            }

            const remaining = stock - quantity;
            const update = { totalBottles: remaining };
            if (Number.isInteger(perCarton) && perCarton > 0) {
              update.cartons = Math.floor(remaining / perCarton);
            }
            updates.push({ ref, update });
          }

          for (const { ref, update } of updates) {
            transaction.update(ref, update);
          }
        }

        transaction.update(orderRef, {
          status,
          reviewedAt: serverTimestamp(),
          reviewedBy: user.uid,
        });
      });
    } catch (err) {
      setError(err.message || 'Order update nahi ho saka.');
    } finally {
      setBusyId('');
    }
  }

  function openInvoice(order) {
    setError('');
    setClNumber(order.invoice?.clNumber || '');
    setInvoice(order);
  }

  async function saveInvoice(event) {
    event.preventDefault();
    if (!invoice || busyId || !clNumber.trim()) return;

    setBusyId(invoice.id);
    setError('');

    try {
      const result = await runTransaction(db, async transaction => {
        const ref = doc(db, 'orders', invoice.id);
        const snap = await transaction.get(ref);
        if (!snap.exists() || snap.data().status !== 'confirmed') {
          throw new Error('Sirf confirmed order ki invoice ban sakti hai.');
        }

        const order = snap.data();
        const details = {
          number: order.invoice?.number || `INV-${invoice.id}`,
          date: order.invoice?.date || today(),
          clNumber: clNumber.trim(),
        };

        transaction.update(ref, { invoice: details });
        return { ...order, id: invoice.id, invoice: details };
      });

      setInvoice(result);
    } catch (err) {
      setError(err.message || 'Invoice save nahi ho saki.');
    } finally {
      setBusyId('');
    }
  }

  return (
    <>
      <style>{invoiceCSS}</style>

      <div className="card border-0 shadow-sm p-4">
        <h2 className="fw-bold">Orders Management</h2>
        <p className="text-secondary">Salesmen ke submitted orders.</p>
        {error && !invoice && (
          <div className="alert alert-danger">{error}</div>
        )}

        {loading ? <p>Loading orders...</p> : (
          <div className="table-responsive">
            <table className="table table-hover align-middle">
              <thead>
                <tr>
                  {['Date', 'Salesman', 'Customer', 'Products',
                    'Quantity', 'Total', 'Status', 'Action'].map(h =>
                    <th key={h}>{h}</th>
                  )}
                </tr>
              </thead>
              <tbody>
                {orders.map(order => (
                  <tr key={order.id}>
                    <td>{order.orderDate}</td>
                    <td>{order.salesmanName}</td>
                    <td>
                      {order.customerName}<br />
                      <small>{order.customerPhone}</small><br />
                      <small>{order.customerAddress}</small>
                    </td>
                    <td>
                      {getOrderItems(order).map((item, i) =>
                        <div key={i}>{item.productName}</div>
                      )}
                    </td>
                    <td>
                      {getOrderItems(order).map((item, i) =>
                        <div key={i}>
                          {item.unitQuantity ?? item.quantity} {item.unit || 'bottle'}
                        </div>
                      )}
                    </td>
                    <td>Rs. {money(order.totalAmount)}</td>
                    <td>
                      <span className={'badge ' + (
                        order.status === 'confirmed' ? 'bg-success' :
                        order.status === 'rejected' ? 'bg-danger' :
                        'bg-warning text-dark'
                      )}>
                        {order.status}
                      </span>
                    </td>
                    <td>
                      {order.status === 'pending' && (
                        <div className="d-flex gap-2">
                          <button className="btn btn-success btn-sm"
                            disabled={!!busyId}
                            onClick={() => reviewOrder(order.id, 'confirmed')}>
                            Confirm
                          </button>
                          <button className="btn btn-danger btn-sm"
                            disabled={!!busyId}
                            onClick={() => reviewOrder(order.id, 'rejected')}>
                            Reject
                          </button>
                        </div>
                      )}

                      {order.status === 'confirmed' && (
                        <button className="btn btn-success btn-sm"
                          onClick={() => openInvoice(order)}>
                          {order.invoice ? 'View Invoice' : 'Create Invoice'}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
                {!orders.length && (
                  <tr><td colSpan={8}>No orders found.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {invoice && (
        <div id="invoice-panel" className="mt-4">
          <div className="invoice-controls mb-3">
            {error && <div className="alert alert-danger">{error}</div>}

            {!invoice.invoice ? (
              <form onSubmit={saveInvoice} className="d-flex gap-2 flex-wrap">
                <input
                  className="form-control"
                  style={{ maxWidth: 220 }}
                  placeholder="CL Number"
                  value={clNumber}
                  required
                  onChange={e => setClNumber(e.target.value)}
                />
                <button className="btn btn-success" disabled={!!busyId}>
                  {busyId ? 'Saving...' : 'Save Invoice'}
                </button>
              </form>
            ) : (
              <button className="btn btn-success" onClick={() => window.print()}>
                Print / Save PDF
              </button>
            )}

            <button className="btn btn-outline-secondary mt-2"
              disabled={!!busyId} onClick={() => setInvoice(null)}>
              Close
            </button>
          </div>

          <div id="print-invoice">
            <div className="invoice-sheet">
              <header className="invoice-header">
                <h1>STANDARD FRUIT PRODUCTS</h1>
                <p className="mb-0">
                  High Class Manufacturer of Syrups, Distillates,
                  Pickles and Organic Vinegars
                </p>
              </header>

              <div className="invoice-meta">
                <div><strong>Order No:</strong> {invoice.id}</div>
                <div><strong>Invoice No:</strong> {invoice.invoice?.number || 'Preview'}</div>
                <div><strong>Date:</strong> {invoice.invoice?.date || today()}</div>
              </div>

              <p><strong>Customer:</strong> {invoice.customerName}</p>

              <table className="invoice-table">
                <thead>
                  <tr>
                    <th>CL No.</th>
                    <th>Product Name</th>
                    <th>Carton / Bottle</th>
                    <th>Price (Rs.)</th>
                  </tr>
                </thead>
                <tbody>
                  {getOrderItems(invoice).map((item, i) => {
                    const qty = item.unitQuantity ?? item.quantity;
                    const unit = item.unit || 'bottle';
                    return (
                      <tr key={i}>
                        <td>{invoice.invoice?.clNumber || clNumber || '—'}</td>
                        <td>{item.productName}</td>
                        <td>{qty} {unit}{Number(qty) !== 1 ? 's' : ''}</td>
                        <td>{money(lineTotal(item))}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              <div className="invoice-bottom">
                <div>
                  <strong>Signature</strong>
                  <div className="invoice-box" style={{ height: 52 }} />
                </div>
                <div>
                  <strong>Total</strong>
                  <div className="invoice-box">
                    Rs. {money(invoice.totalAmount)}
                  </div>
                </div>
              </div>

              <div className="invoice-qr">
                <QRCodeSVG value={WEBSITE} size={92} level="M" />
                <div><small>Scan to visit our website</small></div>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
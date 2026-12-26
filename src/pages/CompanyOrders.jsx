import { useEffect, useState } from 'react';
import {
  collection,
  onSnapshot,
  doc,
  runTransaction,
  serverTimestamp,
} from 'firebase/firestore';
import { auth, db } from '../services/firebase';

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

export default function CompanyOrders() {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');

  useEffect(() => {
    return onSnapshot(
      collection(db, 'orders'),
      (snapshot) => {
        const records = snapshot.docs.map((item) => ({
          ...item.data(),
          id: item.id,
        }));

        records.sort((a, b) =>
          String(b.orderDate || '').localeCompare(
            String(a.orderDate || '')
          )
        );

        setOrders(records);
        setLoading(false);
      },
      (err) => {
        setError(`Orders load nahi huay: ${err.message}`);
        setLoading(false);
      }
    );
  }, []);

  async function reviewOrder(orderId, status) {
    if (busyId) return;

    setBusyId(orderId);
    setError('');

    try {
      const user = auth.currentUser;
      if (!user) throw new Error('Company login dobara karo.');

      await runTransaction(db, async (transaction) => {
        const orderRef = doc(db, 'orders', orderId);
        const orderSnap = await transaction.get(orderRef);

        if (!orderSnap.exists()) {
          throw new Error('Order nahi mila.');
        }

        const order = orderSnap.data();

        if (order.status !== 'pending') {
          throw new Error('Yeh order pehle hi review ho chuka hai.');
        }

        if (status === 'confirmed') {
          const items = getOrderItems(order);
          if (items.length === 0) {
            throw new Error('Order mein koi product nahi hai.');
          }

          // Agar ek product do baar ho, uski quantity jama karo.
          const quantities = new Map();

          for (const item of items) {
            const quantity = item.quantity;

            if (!item.productId ||
                typeof item.productId !== 'string' ||
                !Number.isInteger(quantity) || quantity <= 0) {
              throw new Error('Product ID ya bottle quantity sahi nahi hai.');
            }

            quantities.set(
              item.productId,
              (quantities.get(item.productId) || 0) + quantity
            );
          }

          const updates = [];

          // Pehle sab products read aur check karo.
          for (const [productId, quantity] of quantities) {
            const productRef = doc(db, 'products', productId);
            const productSnap = await transaction.get(productRef);

            if (!productSnap.exists()) {
              throw new Error('Order ka ek product nahi mila.');
            }

            const product = productSnap.data();
            const perCarton = Number(product.bottlesPerCarton);
            const stock = Number(
              product.totalBottles ??
                Number(product.cartons) * perCarton
            );

            if (!Number.isInteger(stock) || stock < quantity) {
              throw new Error(
                `${product.name || 'Product'} ka stock kam hai ya sahi nahi hai.`
              );
            }

            const remaining = stock - quantity;
            const stockUpdate = { totalBottles: remaining };

            if (Number.isInteger(perCarton) && perCarton > 0) {
              stockUpdate.cartons = Math.floor(remaining / perCarton);
            }

            updates.push({ productRef, stockUpdate });
          }

          // Sab checks pass hon to stock update karo.
          for (const { productRef, stockUpdate } of updates) {
            transaction.update(productRef, stockUpdate);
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

  return (
    <div className="card border-0 shadow-sm p-4">
      <h2 className="fw-bold">Orders Management</h2>
      <p className="text-secondary">
        Salesmen ke submitted orders.
      </p>

      {loading && <p>Loading orders...</p>}
      {error && <div className="alert alert-danger">{error}</div>}

      {!loading && (
        <div className="table-responsive">
          <table className="table table-hover align-middle">
            <thead>
              <tr>
                <th>Date</th>
                <th>Salesman</th>
                <th>Customer</th>
                <th>Products</th>
                <th>Quantity</th>
                <th>Total</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((order) => (
                <tr key={order.id}>
                  <td>{order.orderDate}</td>
                  <td>{order.salesmanName}</td>
                  <td>
                    {order.customerName}
                    <br />
                    <small>{order.customerPhone}</small>
                    <br />
                    <small>{order.customerAddress}</small>
                  </td>
                  <td>
                    {getOrderItems(order).map((item, index) => (
                      <div key={index}>{item.productName}</div>
                    ))}
                  </td>
                  <td>
                    {getOrderItems(order).map((item, index) => (
                      <div key={index}>
                        {item.unitQuantity ?? item.quantity}{' '}
                        {item.unit || 'bottle'}
                        {item.unit === 'carton' && (
                          <small className="d-block text-secondary">
                            {item.quantity} bottles
                          </small>
                        )}
                      </div>
                    ))}
                  </td>
                  <td>
                    Rs. {Number(order.totalAmount || 0).toLocaleString()}
                  </td>
                  <td>
                    <span className={
                      'badge ' + (
                        order.status === 'confirmed'
                          ? 'bg-success'
                          : order.status === 'rejected'
                          ? 'bg-danger'
                          : 'bg-warning text-dark'
                      )
                    }>
                      {order.status}
                    </span>
                  </td>
                  <td>
                    {order.status === 'pending' && (
                      <div className="d-flex gap-2">
                        <button
                          className="btn btn-success btn-sm"
                          disabled={Boolean(busyId)}
                          onClick={() => reviewOrder(order.id, 'confirmed')}
                        >
                          {busyId === order.id ? 'Working...' : 'Confirm'}
                        </button>
                        <button
                          className="btn btn-danger btn-sm"
                          disabled={Boolean(busyId)}
                          onClick={() => reviewOrder(order.id, 'rejected')}
                        >
                          Reject
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}

              {orders.length === 0 && (
                <tr>
                  <td colSpan={8} className="text-center">
                    No orders found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
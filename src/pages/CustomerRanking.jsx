import { useEffect, useMemo, useState } from 'react';
import { collection, onSnapshot } from 'firebase/firestore';
import { Trophy } from 'lucide-react';
import { db } from '../services/firebase';

const periods = ['Weekly', 'Monthly', 'Yearly'];
const groups = ['Top Customers', 'Average Customers', 'Low Customers'];

function orderDate(order) {
  const value = order.orderDate || order.createdAt;

  if (value?.toDate) return value.toDate();

  if (typeof value === 'string') {
    const date = new Date(
      /^\d{4}-\d{2}-\d{2}$/.test(value)
        ? `${value}T12:00:00`
        : value
    );

    return Number.isNaN(date.getTime()) ? null : date;
  }

  return null;
}

function periodStart(period, now) {
  const start = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  );

  if (period === 'Weekly') {
    start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  } else if (period === 'Monthly') {
    start.setDate(1);
  } else {
    start.setMonth(0, 1);
  }

  return start;
}

export default function CustomerRanking() {
  const [orders, setOrders] = useState([]);
  const [group, setGroup] = useState(0);
  const [period, setPeriod] = useState('Weekly');
  const [now, setNow] = useState(() => new Date());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    return onSnapshot(
      collection(db, 'orders'),
      (snapshot) => {
        setOrders(snapshot.docs.map((doc) => doc.data()));
        setLoading(false);
        setError('');
      },
      (err) => {
        setError(`Orders load nahi huay: ${err.message}`);
        setLoading(false);
      }
    );
  }, []);

  const ranking = useMemo(() => {
    const start = periodStart(period, now);
    const customers = new Map();

    orders.forEach((order) => {
      if (
        !['confirmed', 'shipped', 'delivered'].includes(order.status)
      ) return;

      const date = orderDate(order);
      if (!date || date < start || date > now) return;

      const name = String(order.customerName || '').trim();
      const phone = String(order.customerPhone || '').replace(/\D/g, '');
      const key = order.customerId || phone || name.toLowerCase();

      if (!key) return;

      const customer = customers.get(key) || {
        key,
        name: name || 'Unknown Customer',
        count: 0,
        amount: 0,
      };

      customer.count += 1;
      customer.amount += Number(order.totalAmount) || 0;
      customers.set(key, customer);
    });

    const sorted = [...customers.values()].sort(
      (a, b) => b.count - a.count || a.name.localeCompare(b.name)
    );

    const highest = sorted[0]?.count || 0;

    return sorted
      .map((customer, index) => ({
        ...customer,
        rank: index + 1,
        group: customer.count >= highest * 2 / 3
          ? 0
          : customer.count > highest / 3 ? 1 : 2,
      }))
      .filter((customer) => customer.group === group);
  }, [orders, group, period, now]);

  return (
    <section className="container-fluid py-4">
      <h2 className="fw-bold mb-2">
        <Trophy className="me-2 text-warning" />
        Customer Wise Ranking
      </h2>

      <p className="text-muted">
        Confirmed orders ki tadaad ke hisaab se ranking.
      </p>

      <div className="d-flex flex-wrap gap-2 mb-3">
        {groups.map((name, index) => (
          <button
            key={name}
            type="button"
            className={`btn ${
              group === index ? 'btn-success' : 'btn-outline-success'
            }`}
            onClick={() => setGroup(index)}
          >
            {name}
          </button>
        ))}
      </div>

      <div className="d-flex flex-wrap gap-2 mb-4">
        {periods.map((name) => (
          <button
            key={name}
            type="button"
            className={`btn btn-sm ${
              period === name ? 'btn-dark' : 'btn-outline-secondary'
            }`}
            onClick={() => setPeriod(name)}
          >
            {name}
          </button>
        ))}
      </div>

      <div className="card border-0 shadow-sm">
        <div className="card-body">
          <h4 className="fw-bold">{groups[group]} — {period}</h4>

          {loading ? (
            <p>Loading...</p>
          ) : error ? (
            <p className="text-danger">{error}</p>
          ) : ranking.length === 0 ? (
            <p className="text-muted mb-0">
              Is section mein koi customer nahi hai.
            </p>
          ) : (
            <div className="table-responsive">
              <table className="table table-hover align-middle">
                <thead className="table-dark">
                  <tr>
                    <th>Rank</th>
                    <th>Customer</th>
                    <th>Total Orders</th>
                    <th>Total Amount</th>
                  </tr>
                </thead>

                <tbody>
                  {ranking.map((customer) => (
                    <tr key={customer.key}>
                      <td>#{customer.rank}</td>
                      <td className="fw-semibold">{customer.name}</td>
                      <td>{customer.count}</td>
                      <td>
                        Rs. {customer.amount.toLocaleString('en-PK')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
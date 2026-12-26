
import { useEffect, useMemo, useState } from 'react';

import {
  collection,
  onSnapshot,
} from 'firebase/firestore';

import {
  Package,
  Boxes,
  AlertTriangle,
  Ban,
  TrendingUp,
  BottleWine,
  CalendarDays,
  CheckCircle,
  XCircle,
  Clock,
  MapPin,
  ShoppingCart,
  Trophy,
  UserX,
  ClipboardList,
  Download,
} from 'lucide-react';

import { db } from '../services/firebase';

const LOW_STOCK_LIMIT = 20;

const money = (value) =>
  `Rs. ${Number(value || 0).toLocaleString('en-PK')}`;

function getLocalDate() {
  const now = new Date();

  return `${now.getFullYear()}-${String(
    now.getMonth() + 1
  ).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function getCurrentMonth() {
  return getLocalDate().slice(0, 7);
}

function formatTime(timestamp) {
  if (!timestamp?.toDate) return 'Not recorded';

  return timestamp.toDate().toLocaleTimeString('en-PK', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function LocationLink({ location }) {
  if (
    !location ||
    typeof location.latitude !== 'number' ||
    typeof location.longitude !== 'number'
  ) {
    return <span className="text-muted">Unavailable</span>;
  }

  const url = `https://www.google.com/maps?q=${location.latitude},${location.longitude}`;

  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      className="btn btn-sm btn-outline-primary"
    >
      <MapPin size={14} className="me-1" />
      Map
    </a>
  );
}

function getOrderStatus(status) {
  if (status === 'confirmed') return 'confirmed';
  if (status === 'rejected') return 'rejected';
  return 'pending';
}

// SALESMAN MONTHLY REPORT CSV EXPORT

function downloadSalesmanReport(performance, performanceMonth) {
  const headers = [
    'Rank',
    'Salesman Name',
    'Salesman ID',
    'Total Orders',
    'Confirmed Orders',
    'Pending Orders',
    'Rejected Orders',
    'Total Order Value (Rs)',
    'Confirmed Sales Amount (Rs)',
  ];

  const escapeCSV = (value) => {
    const text = String(value ?? '');
    return `"${text.replace(/"/g, '""')}"`;
  };

  const rows = performance.ranking.map((salesman, index) => [
    index + 1,
    salesman.name,
    salesman.id,
    salesman.totalOrders,
    salesman.confirmedOrders,
    salesman.pendingOrders,
    salesman.rejectedOrders,
    salesman.totalOrderValue,
    salesman.confirmedAmount,
  ]);

  const reportData = [
    ['STANDARD FRUIT PRODUCTS'],
    ['SALESMAN MONTHLY PERFORMANCE REPORT'],
    [`Report Month: ${performanceMonth}`],
    [`Generated: ${new Date().toLocaleString('en-PK')}`],
    [],
    headers,
    ...rows,
    [],
    ['MONTHLY SUMMARY'],
    ['Total Orders', performance.summary.totalOrders],
    ['Confirmed Orders', performance.summary.confirmedOrders],
    ['Pending Orders', performance.summary.pendingOrders],
    ['Rejected Orders', performance.summary.rejectedOrders],
    ['Total Order Value (Rs)', performance.summary.totalOrderValue],
    ['Confirmed Sales Amount (Rs)', performance.summary.confirmedAmount],
    ['Orders Without Salesman ID', performance.unassignedOrders],
  ];

  const csv = reportData
    .map((row) => row.map(escapeCSV).join(','))
    .join('\r\n');

  const blob = new Blob(
    ['\uFEFF' + csv],
    { type: 'text/csv;charset=utf-8;' }
  );

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');

  link.href = url;
  link.download = `Salesman-Report-${performanceMonth}.csv`;

  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function Dashboard() {
  const [products, setProducts] = useState([]);
  const [attendance, setAttendance] = useState([]);
  const [leaves, setLeaves] = useState([]);
  const [salesmen, setSalesmen] = useState([]);
  const [orders, setOrders] = useState([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [today, setToday] = useState(getLocalDate());

  const [performanceMonth, setPerformanceMonth] = useState(
    getCurrentMonth()
  );

  useEffect(() => {
    const timer = setInterval(() => {
      setToday(getLocalDate());
    }, 60000);

    return () => clearInterval(timer);
  }, []);

  // REAL-TIME FIRESTORE DATA

  useEffect(() => {
    let productsLoaded = false;
    let attendanceLoaded = false;
    let leavesLoaded = false;
    let salesmenLoaded = false;
    let ordersLoaded = false;

    const checkLoading = () => {
      if (
        productsLoaded &&
        attendanceLoaded &&
        leavesLoaded &&
        salesmenLoaded &&
        ordersLoaded
      ) {
        setLoading(false);
      }
    };

    const handleError = (message, err) => {
      console.error(message, err);
      setError(`${message} ${err.message || ''}`);
      setLoading(false);
    };

    const unsubscribeProducts = onSnapshot(
      collection(db, 'products'),
      (snapshot) => {
        setProducts(
          snapshot.docs.map((item) => ({
            ...item.data(),
            id: item.id,
          }))
        );

        productsLoaded = true;
        checkLoading();
      },
      (err) => handleError('Products load nahi huay:', err)
    );

    const unsubscribeAttendance = onSnapshot(
      collection(db, 'attendance'),
      (snapshot) => {
        setAttendance(
          snapshot.docs.map((item) => ({
            ...item.data(),
            id: item.id,
          }))
        );

        attendanceLoaded = true;
        checkLoading();
      },
      (err) => handleError('Attendance load nahi hui:', err)
    );

    const unsubscribeLeaves = onSnapshot(
      collection(db, 'leaveRequests'),
      (snapshot) => {
        setLeaves(
          snapshot.docs.map((item) => ({
            ...item.data(),
            id: item.id,
          }))
        );

        leavesLoaded = true;
        checkLoading();
      },
      (err) => handleError('Leaves load nahi huin:', err)
    );

    const unsubscribeSalesmen = onSnapshot(
      collection(db, 'salesmen'),
      (snapshot) => {
        setSalesmen(
          snapshot.docs.map((item) => ({
            ...item.data(),
            id: item.id,
          }))
        );

        salesmenLoaded = true;
        checkLoading();
      },
      (err) => handleError('Salesmen load nahi huay:', err)
    );

    const unsubscribeOrders = onSnapshot(
      collection(db, 'orders'),
      (snapshot) => {
        setOrders(
          snapshot.docs.map((item) => ({
            ...item.data(),
            id: item.id,
          }))
        );

        ordersLoaded = true;
        checkLoading();
      },
      (err) => handleError('Orders load nahi huay:', err)
    );

    return () => {
      unsubscribeProducts();
      unsubscribeAttendance();
      unsubscribeLeaves();
      unsubscribeSalesmen();
      unsubscribeOrders();
    };
  }, []);

  // STOCK CALCULATIONS

  const totalCartons = products.reduce(
    (sum, p) => sum + Number(p.cartons || 0),
    0
  );

  const totalBottles = products.reduce(
    (sum, p) =>
      sum +
      Number(p.cartons || 0) *
        Number(p.bottlesPerCarton || 0),
    0
  );

  const stockValue = products.reduce(
    (sum, p) =>
      sum +
      Number(p.cartons || 0) *
        Number(p.pricePerCarton || 0),
    0
  );

  const lowStock = products.filter((p) => {
    const cartons = Number(p.cartons || 0);
    return cartons > 0 && cartons <= LOW_STOCK_LIMIT;
  });

  const outOfStock = products.filter(
    (p) => Number(p.cartons || 0) === 0
  );

  // DAILY ATTENDANCE CALCULATIONS

  const dailyAttendance = useMemo(() => {
    const date = new Date(`${today}T12:00:00`);
    const isSunday = date.getDay() === 0;

    const activeSalesmen = salesmen.filter(
      (salesman) => salesman.status === 'active'
    );

    const todayAttendance = attendance.filter(
      (record) => record.date === today
    );

    const todayLeaves = leaves.filter(
      (leave) =>
        leave.status === 'approved' &&
        leave.startDate &&
        leave.endDate &&
        leave.startDate <= today &&
        leave.endDate >= today
    );

    const salesmanList = activeSalesmen.map((salesman) => {
      const record = todayAttendance
        .filter((item) => item.salesmanId === salesman.id)
        .sort(
          (a, b) =>
            (b.checkInAt?.toMillis?.() || 0) -
            (a.checkInAt?.toMillis?.() || 0)
        )[0];

      const leave = todayLeaves.find(
        (item) => item.salesmanId === salesman.id
      );

      let status = 'Not Checked In';

      if (isSunday) {
        status = 'Weekly Off';
      } else if (record) {
        status = record.checkOutAt
          ? 'Completed'
          : 'Checked In';
      } else if (leave) {
        status = 'On Leave';
      }

      return {
        id: salesman.id,
        name:
          salesman.name ||
          salesman.fullName ||
          salesman.salesmanName ||
          salesman.email ||
          'Unknown',
        status,
        record,
        leave,
      };
    });

    const present = isSunday
      ? 0
      : salesmanList.filter((item) => item.record).length;

    const onLeave = isSunday
      ? 0
      : salesmanList.filter(
          (item) => !item.record && item.leave
        ).length;

    const notCheckedIn = isSunday
      ? 0
      : salesmanList.filter(
          (item) => !item.record && !item.leave
        ).length;

    return {
      isSunday,
      total: activeSalesmen.length,
      present,
      onLeave,
      notCheckedIn,
      salesmanList,
    };
  }, [attendance, leaves, salesmen, today]);

  // SALESMAN PERFORMANCE CALCULATIONS

  const performance = useMemo(() => {
    const monthOrders = orders.filter((order) =>
      String(order.orderDate || '').startsWith(performanceMonth)
    );

    const salesmanMap = new Map();

    salesmen.forEach((salesman) => {
      if (salesman.status !== 'active') return;

      salesmanMap.set(salesman.id, {
        id: salesman.id,
        name:
          salesman.name ||
          salesman.fullName ||
          salesman.salesmanName ||
          salesman.email ||
          'Unknown',
        totalOrders: 0,
        confirmedOrders: 0,
        pendingOrders: 0,
        rejectedOrders: 0,
        confirmedAmount: 0,
        totalOrderValue: 0,
      });
    });

    let unassignedOrders = 0;

    const summary = {
      totalOrders: monthOrders.length,
      confirmedOrders: 0,
      pendingOrders: 0,
      rejectedOrders: 0,
      confirmedAmount: 0,
      totalOrderValue: 0,
    };

    monthOrders.forEach((order) => {
      const status = getOrderStatus(order.status);
      const amount = Number(order.totalAmount || 0);

      summary.totalOrderValue += amount;

      if (status === 'confirmed') {
        summary.confirmedOrders += 1;
        summary.confirmedAmount += amount;
      } else if (status === 'rejected') {
        summary.rejectedOrders += 1;
      } else {
        summary.pendingOrders += 1;
      }

      if (!order.salesmanId) {
        unassignedOrders += 1;
        return;
      }

      if (!salesmanMap.has(order.salesmanId)) {
        salesmanMap.set(order.salesmanId, {
          id: order.salesmanId,
          name: order.salesmanName || 'Inactive / Unknown Salesman',
          totalOrders: 0,
          confirmedOrders: 0,
          pendingOrders: 0,
          rejectedOrders: 0,
          confirmedAmount: 0,
          totalOrderValue: 0,
        });
      }

      const salesman = salesmanMap.get(order.salesmanId);

      salesman.totalOrders += 1;
      salesman.totalOrderValue += amount;

      if (status === 'confirmed') {
        salesman.confirmedOrders += 1;
        salesman.confirmedAmount += amount;
      } else if (status === 'rejected') {
        salesman.rejectedOrders += 1;
      } else {
        salesman.pendingOrders += 1;
      }
    });

    const ranking = Array.from(salesmanMap.values())
      .filter((salesman) => salesman.totalOrders > 0)
      .sort(
        (a, b) =>
          b.confirmedAmount - a.confirmedAmount ||
          b.confirmedOrders - a.confirmedOrders ||
          b.totalOrders - a.totalOrders
      );

    return {
      summary,
      ranking,
      unassignedOrders,
    };
  }, [orders, salesmen, performanceMonth]);

  // STOCK SUMMARY CARDS

  const stats = [
    {
      title: 'Total Products',
      value: products.length,
      icon: Package,
      color: 'primary',
    },
    {
      title: 'Total Cartons',
      value: totalCartons.toLocaleString('en-PK'),
      icon: Boxes,
      color: 'success',
    },
    {
      title: 'Total Bottles',
      value: totalBottles.toLocaleString('en-PK'),
      icon: BottleWine,
      color: 'info',
    },
    {
      title: 'Stock Value',
      value: money(stockValue),
      icon: TrendingUp,
      color: 'success',
    },
    {
      title: 'Low Stock',
      value: lowStock.length,
      icon: AlertTriangle,
      color: 'warning',
    },
    {
      title: 'Out of Stock',
      value: outOfStock.length,
      icon: Ban,
      color: 'danger',
    },
  ];

  if (loading) {
    return (
      <main className="container-fluid py-4">
        <h2>Loading Dashboard...</h2>
      </main>
    );
  }

  if (error) {
    return (
      <main className="container-fluid py-4">
        <div className="alert alert-danger">
          Dashboard load nahi hua: {error}
        </div>
      </main>
    );
  }

  return (
    <main className="container-fluid py-4">

      {/* HEADER */}

      <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-4">
        <div>
          <h1 className="fw-bold">Dashboard</h1>
          <p className="text-muted mb-0">
            Standard Fruit Products — Company Overview
          </p>
        </div>

        <div className="text-muted small">
          <CalendarDays size={16} className="me-1" />
          {new Date(`${today}T12:00:00`).toLocaleDateString('en-PK', {
            dateStyle: 'full',
          })}
        </div>
      </div>

      {/* STOCK SUMMARY */}

      <div className="row g-3 mb-4">
        {stats.map((stat) => {
          const Icon = stat.icon;

          return (
            <div
              className="col-12 col-sm-6 col-xl-4"
              key={stat.title}
            >
              <div className="card border-0 shadow-sm h-100">
                <div className="card-body d-flex justify-content-between align-items-center">
                  <div>
                    <p className="text-muted mb-2">{stat.title}</p>
                    <h3 className="fw-bold mb-0">{stat.value}</h3>
                  </div>

                  <div className={`bg-${stat.color} bg-opacity-10 rounded-3 p-3`}>
                    <Icon
                      size={28}
                      className={`text-${stat.color}`}
                    />
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* SALESMAN PERFORMANCE */}

      <section className="card border-0 shadow-sm mb-4">
        <div className="card-header bg-white py-3">
          <div className="d-flex justify-content-between align-items-center flex-wrap gap-3">
            <div>
              <h4 className="fw-bold mb-1">
                <Trophy size={22} className="me-2 text-warning" />
                Salesman Performance
              </h4>
              <p className="text-muted small mb-0">
                Salesmen ke orders aur confirmed sales ki performance.
              </p>
            </div>

            <div>
              <label className="form-label small fw-semibold mb-1">
                Select Report Month
              </label>

              <input
                type="month"
                className="form-control"
                value={performanceMonth}
                onChange={(e) => {
                  if (e.target.value) {
                    setPerformanceMonth(e.target.value);
                  }
                }}
                max={getCurrentMonth()}
              />

              <button
                type="button"
                className="btn btn-success mt-3 w-100"
                onClick={() =>
                  downloadSalesmanReport(
                    performance,
                    performanceMonth
                  )
                }
                disabled={!performanceMonth}
              >
                <Download size={17} className="me-2" />
                Download Excel Report
              </button>
            </div>
          </div>
        </div>

        <div className="card-body">

          {/* PERFORMANCE CARDS */}

          <div className="row g-3 mb-4">

            <div className="col-12 col-sm-6 col-xl-4">
              <div className="card bg-primary bg-opacity-10 border-0 h-100">
                <div className="card-body">
                  <div className="d-flex justify-content-between">
                    <span className="text-muted">Total Orders</span>
                    <ShoppingCart className="text-primary" />
                  </div>
                  <h2 className="fw-bold text-primary mt-2 mb-0">
                    {performance.summary.totalOrders}
                  </h2>
                </div>
              </div>
            </div>

            <div className="col-12 col-sm-6 col-xl-4">
              <div className="card bg-success bg-opacity-10 border-0 h-100">
                <div className="card-body">
                  <div className="d-flex justify-content-between">
                    <span className="text-muted">Confirmed Orders</span>
                    <CheckCircle className="text-success" />
                  </div>
                  <h2 className="fw-bold text-success mt-2 mb-0">
                    {performance.summary.confirmedOrders}
                  </h2>
                </div>
              </div>
            </div>

            <div className="col-12 col-sm-6 col-xl-4">
              <div className="card bg-warning bg-opacity-10 border-0 h-100">
                <div className="card-body">
                  <div className="d-flex justify-content-between">
                    <span className="text-muted">Pending Orders</span>
                    <Clock className="text-warning" />
                  </div>
                  <h2 className="fw-bold text-warning mt-2 mb-0">
                    {performance.summary.pendingOrders}
                  </h2>
                </div>
              </div>
            </div>

            <div className="col-12 col-sm-6 col-xl-4">
              <div className="card bg-danger bg-opacity-10 border-0 h-100">
                <div className="card-body">
                  <div className="d-flex justify-content-between">
                    <span className="text-muted">Rejected Orders</span>
                    <XCircle className="text-danger" />
                  </div>
                  <h2 className="fw-bold text-danger mt-2 mb-0">
                    {performance.summary.rejectedOrders}
                  </h2>
                </div>
              </div>
            </div>

            <div className="col-12 col-sm-6 col-xl-4">
              <div className="card bg-success bg-opacity-10 border-0 h-100">
                <div className="card-body">
                  <div className="d-flex justify-content-between">
                    <span className="text-muted">Confirmed Sales Amount</span>
                    <TrendingUp className="text-success" />
                  </div>
                  <h3 className="fw-bold text-success mt-2 mb-0">
                    {money(performance.summary.confirmedAmount)}
                  </h3>
                </div>
              </div>
            </div>

            <div className="col-12 col-sm-6 col-xl-4">
              <div className="card bg-info bg-opacity-10 border-0 h-100">
                <div className="card-body">
                  <div className="d-flex justify-content-between">
                    <span className="text-muted">Total Order Value</span>
                    <ClipboardList className="text-info" />
                  </div>
                  <h3 className="fw-bold text-info mt-2 mb-0">
                    {money(performance.summary.totalOrderValue)}
                  </h3>
                </div>
              </div>
            </div>

          </div>

          {/* SALESMAN RANKING */}

          <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-3">
            <h5 className="fw-bold mb-0">
              <Trophy size={19} className="me-2 text-warning" />
              Salesman Performance Ranking
            </h5>

            <span className="badge bg-secondary">
              {performance.ranking.length} Salesmen
            </span>
          </div>

          {performance.ranking.length === 0 ? (
            <div className="text-center py-4 text-muted">
              Is month mein abhi koi salesman order available nahi hai.
            </div>
          ) : (
            <div className="table-responsive">
              <table className="table table-hover align-middle">
                <thead className="table-dark">
                  <tr>
                    <th>Rank</th>
                    <th>Salesman</th>
                    <th>Total Orders</th>
                    <th>Confirmed</th>
                    <th>Pending</th>
                    <th>Rejected</th>
                    <th>Total Order Value</th>
                    <th>Confirmed Sales</th>
                  </tr>
                </thead>

                <tbody>
                  {performance.ranking.map((salesman, index) => (
                    <tr key={salesman.id}>
                      <td>
                        <span className={`badge ${
                          index === 0
                            ? 'bg-warning text-dark'
                            : 'bg-secondary'
                        }`}>
                          #{index + 1}
                        </span>
                      </td>

                      <td className="fw-semibold">
                        {salesman.name}
                      </td>

                      <td>{salesman.totalOrders}</td>

                      <td>
                        <span className="badge bg-success">
                          {salesman.confirmedOrders}
                        </span>
                      </td>

                      <td>
                        <span className="badge bg-warning text-dark">
                          {salesman.pendingOrders}
                        </span>
                      </td>

                      <td>
                        <span className="badge bg-danger">
                          {salesman.rejectedOrders}
                        </span>
                      </td>

                      <td>{money(salesman.totalOrderValue)}</td>

                      <td className="fw-bold text-success">
                        {money(salesman.confirmedAmount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {performance.unassignedOrders > 0 && (
            <div className="alert alert-warning mt-3 mb-0">
              <UserX size={18} className="me-2" />
              <strong>{performance.unassignedOrders}</strong> orders
              mein salesman ID mojood nahi. Yeh orders ranking mein
              shamil nahi kiye gaye.
            </div>
          )}

          <p className="text-muted small mt-3 mb-0">
            Ranking confirmed orders ki amount ke mutabiq hai.
            Pending aur rejected orders confirmed sales amount mein
            shamil nahi hain.
          </p>

          <p className="text-muted small mt-2 mb-0">
            Downloaded CSV report Microsoft Excel mein open ho sakti hai.
            Confirmed amount order confirmation par mabni hai, actual
            received payment ya profit nahi.
          </p>

        </div>
      </section>

      {/* DAILY ATTENDANCE OVERVIEW */}

      <section className="card border-0 shadow-sm mb-4">
        <div className="card-header bg-white py-3">
          <div className="d-flex justify-content-between align-items-center flex-wrap gap-2">
            <div>
              <h4 className="fw-bold mb-1">
                <CalendarDays size={21} className="me-2" />
                Daily Attendance Overview
              </h4>
              <p className="text-muted small mb-0">
                Aaj ke salesmen ki attendance aur leave status.
              </p>
            </div>

            <span className="badge bg-success fs-6">
              {dailyAttendance.total} Active Salesmen
            </span>
          </div>
        </div>

        <div className="card-body">

          {dailyAttendance.isSunday && (
            <div className="alert alert-info mb-4">
              <CalendarDays size={18} className="me-2" />
              Aaj Sunday hai — company ka weekly off.
              Attendance absent count nahi hogi.
            </div>
          )}

          <div className="row g-3 mb-4">

            <div className="col-12 col-sm-6 col-xl-3">
              <div className="card bg-success bg-opacity-10 border-0 h-100">
                <div className="card-body">
                  <span className="text-muted">Present</span>
                  <h2 className="fw-bold text-success mt-2 mb-0">
                    {dailyAttendance.present}
                  </h2>
                </div>
              </div>
            </div>

            <div className="col-12 col-sm-6 col-xl-3">
              <div className="card bg-primary bg-opacity-10 border-0 h-100">
                <div className="card-body">
                  <span className="text-muted">On Leave</span>
                  <h2 className="fw-bold text-primary mt-2 mb-0">
                    {dailyAttendance.onLeave}
                  </h2>
                </div>
              </div>
            </div>

            <div className="col-12 col-sm-6 col-xl-3">
              <div className="card bg-warning bg-opacity-10 border-0 h-100">
                <div className="card-body">
                  <span className="text-muted">Not Checked In</span>
                  <h2 className="fw-bold text-warning mt-2 mb-0">
                    {dailyAttendance.notCheckedIn}
                  </h2>
                </div>
              </div>
            </div>

            <div className="col-12 col-sm-6 col-xl-3">
              <div className="card bg-info bg-opacity-10 border-0 h-100">
                <div className="card-body">
                  <span className="text-muted">Total Salesmen</span>
                  <h2 className="fw-bold text-info mt-2 mb-0">
                    {dailyAttendance.total}
                  </h2>
                </div>
              </div>
            </div>

          </div>

          <h5 className="fw-bold mb-3">
            Today's Salesmen Status
          </h5>

          {dailyAttendance.salesmanList.length === 0 ? (
            <p className="text-muted mb-0">
              Koi active salesman available nahi hai.
            </p>
          ) : (
            <div className="table-responsive">
              <table className="table table-hover align-middle">
                <thead className="table-light">
                  <tr>
                    <th>Salesman</th>
                    <th>Status</th>
                    <th>Check In</th>
                    <th>Check Out</th>
                    <th>Check In Location</th>
                    <th>Check Out Location</th>
                  </tr>
                </thead>

                <tbody>
                  {dailyAttendance.salesmanList.map((item) => (
                    <tr key={item.id}>
                      <td className="fw-semibold">{item.name}</td>

                      <td>
                        <span className={`badge ${
                          item.status === 'Completed'
                            ? 'bg-success'
                            : item.status === 'Checked In'
                              ? 'bg-info'
                              : item.status === 'On Leave'
                                ? 'bg-primary'
                                : item.status === 'Weekly Off'
                                  ? 'bg-secondary'
                                  : 'bg-warning text-dark'
                        }`}>
                          {item.status}
                        </span>
                      </td>

                      <td>{formatTime(item.record?.checkInAt)}</td>
                      <td>{formatTime(item.record?.checkOutAt)}</td>

                      <td>
                        <LocationLink
                          location={item.record?.checkInLocation}
                        />
                      </td>

                      <td>
                        <LocationLink
                          location={item.record?.checkOutLocation}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <p className="text-muted small mb-0 mt-3">
            Not Checked In ka matlab hai ke abhi attendance record
            nahi mila. Isay final absent nahi samjha jayega.
          </p>

        </div>
      </section>

      {/* LOW STOCK AND OUT OF STOCK */}

      <div className="row g-4">

        <div className="col-12 col-lg-6">
          <section className="card border-0 shadow-sm h-100">
            <div className="card-body">
              <h4 className="fw-bold mb-3">
                <AlertTriangle size={21} className="text-warning me-2" />
                Low Stock Products
              </h4>

              {lowStock.length === 0 ? (
                <p className="text-muted mb-0">
                  Koi low-stock product nahi hai.
                </p>
              ) : (
                lowStock.map((p) => (
                  <div
                    key={p.id}
                    className="d-flex justify-content-between align-items-center border-bottom py-3"
                  >
                    <strong>{p.name}</strong>
                    <span className="badge bg-warning text-dark">
                      {p.cartons} Cartons Left
                    </span>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>

        <div className="col-12 col-lg-6">
          <section className="card border-0 shadow-sm h-100">
            <div className="card-body">
              <h4 className="fw-bold mb-3">
                <Ban size={21} className="text-danger me-2" />
                Out of Stock Products
              </h4>

              {outOfStock.length === 0 ? (
                <p className="text-muted mb-0">
                  Koi product out of stock nahi hai.
                </p>
              ) : (
                outOfStock.map((p) => (
                  <div
                    key={p.id}
                    className="d-flex justify-content-between align-items-center border-bottom py-3"
                  >
                    <strong>{p.name}</strong>
                    <span className="badge bg-danger">
                      0 Cartons
                    </span>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>

      </div>

      {/* ALL PRODUCTS OVERVIEW */}

      <section className="card border-0 shadow-sm mt-4">
        <div className="card-body">
          <h4 className="fw-bold mb-3">
            All Products Overview
          </h4>

          <div className="table-responsive">
            <table className="table table-hover align-middle mb-0">
              <thead className="table-dark">
                <tr>
                  <th>Product</th>
                  <th>Cartons</th>
                  <th>Bottles</th>
                  <th>Stock Value</th>
                  <th>Status</th>
                </tr>
              </thead>

              <tbody>
                {products.map((p) => {
                  const cartons = Number(p.cartons || 0);

                  const bottles =
                    cartons * Number(p.bottlesPerCarton || 0);

                  const status =
                    cartons === 0
                      ? 'Out of Stock'
                      : cartons <= LOW_STOCK_LIMIT
                        ? 'Low Stock'
                        : 'In Stock';

                  return (
                    <tr key={p.id}>
                      <td className="fw-semibold">{p.name}</td>
                      <td>{cartons}</td>
                      <td>{bottles}</td>
                      <td>
                        {money(
                          cartons * Number(p.pricePerCarton || 0)
                        )}
                      </td>
                      <td>
                        <span className={`badge ${
                          status === 'Out of Stock'
                            ? 'bg-danger'
                            : status === 'Low Stock'
                              ? 'bg-warning text-dark'
                              : 'bg-success'
                        }`}>
                          {status}
                        </span>
                      </td>
                    </tr>
                  );
                })}

                {products.length === 0 && (
                  <tr>
                    <td colSpan={5} className="text-center text-muted py-4">
                      No products available.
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

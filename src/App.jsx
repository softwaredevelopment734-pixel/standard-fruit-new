import { useEffect, useRef, useState } from 'react';

import {
  HashRouter,
  Routes,
  Route,
  Navigate,
  NavLink,
  Outlet,
  useNavigate,
} from 'react-router-dom';

import { onAuthStateChanged, signOut } from 'firebase/auth';

import {
  collection,
  doc,
  onSnapshot,
  getFirestore,
  setDoc,
} from 'firebase/firestore';

import {
  LayoutDashboard,
  Package,
  ShoppingCart,
  Users,
  ClipboardList,
  LogOut,
  Menu,
  X,
  Building2,
  Bell,
  CalendarDays,
  RefreshCw,
  Trophy,
} from 'lucide-react';

import 'bootstrap/dist/css/bootstrap.min.css';
import './App.css';

import { auth, salesmanAuth, db } from './services/firebase';
import { enablePushNotifications } from './services/notifications';

import Login from './pages/login';
import Dashboard from './pages/Dashboard';
import Products from './pages/Products';
import Sales from './pages/Sales';
import Salesmen from './pages/Salesman';
import SalesmanLogin from './pages/SalesmanLogin';
import SalesmanOrders from './pages/SalesmanOrders';
import SalesmanAttendance from './pages/SalesmanAttendance';
import SalesmanReplacements from './pages/SalesmanReplacements';
import CompanyOrders from './pages/CompanyOrders';
import CompanyAttendance from './pages/CompanyAttendance';
import CompanyReplacements from './pages/CompanyReplacements';
import CustomerRanking from './pages/CustomerRanking';

const COMPANY_UID = 'LVF0Yq84vfWU2wWHVtwvHZmhAWm1';

const salesmanDb = getFirestore(salesmanAuth.app);

// COMPANY LAYOUT
function CompanyLayout() {
  const navigate = useNavigate();

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [soundError, setSoundError] = useState('');
  const [newOrders, setNewOrders] = useState(0);
  const [pushStatus, setPushStatus] = useState('');

  const audioRef = useRef(null);

  async function handleEnablePush() {
    setPushStatus('Saving...');

    try {
      const user = auth.currentUser;

      if (!user || user.uid !== COMPANY_UID) {
        throw new Error('Company login required.');
      }

      const token = await enablePushNotifications();

      await setDoc(doc(db, 'companyPushTokens', user.uid), {
        token,
      });

      setPushStatus('Push registered');
    } catch (error) {
      console.error('Push setup error:', error);
      setPushStatus(error.message || 'Push setup nahi hua.');
    }
  }

  async function showOrderNotification(order) {
    try {
      if (!('Notification' in window)) return;
      if (Notification.permission !== 'granted') return;

      const registration = await navigator.serviceWorker.ready;

      await registration.showNotification(
        'New Order - Standard Fruit Products',
        {
          body:
            `Customer: ${order.customerName || 'New Customer'}\n` +
            `Salesman: ${order.salesmanName || 'Salesman'}\n` +
            'Status: Pending',
          icon: '/favicon.ico',
          badge: '/favicon.ico',
          tag: `order-${order.orderId || Date.now()}`,
          renotify: true,
          data: {
            url: '/company/orders',
          },
        }
      );
    } catch (error) {
      console.error('Browser notification error:', error);
    }
  }

  async function enableBuzzer() {
    try {
      const AudioContextClass =
        window.AudioContext || window.webkitAudioContext;

      if (!AudioContextClass) {
        throw new Error('Audio unavailable');
      }

      if (
        !audioRef.current ||
        audioRef.current.state === 'closed'
      ) {
        audioRef.current = new AudioContextClass();
      }

      await audioRef.current.resume();

      if (audioRef.current.state !== 'running') {
        throw new Error('Audio not running');
      }

      setSoundEnabled(true);
      setSoundError('');
    } catch {
      setSoundError(
        'Buzzer enable nahi hua. Browser ki sound settings check karo.'
      );
    }
  }

  function buzz() {
    const ctx = audioRef.current;

    if (!ctx || ctx.state !== 'running') {
      setSoundEnabled(false);
      return;
    }

    const start = ctx.currentTime;

    [0, 0.3, 0.6].forEach((delay) => {
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();

      oscillator.type = 'sine';
      oscillator.frequency.value = 880;

      gain.gain.setValueAtTime(0, start + delay);

      gain.gain.linearRampToValueAtTime(
        0.18,
        start + delay + 0.02
      );

      gain.gain.linearRampToValueAtTime(
        0,
        start + delay + 0.22
      );

      oscillator.connect(gain);
      gain.connect(ctx.destination);

      oscillator.start(start + delay);
      oscillator.stop(start + delay + 0.23);

      oscillator.onended = () => {
        oscillator.disconnect();
        gain.disconnect();
      };
    });
  }

  useEffect(() => {
    let initialSnapshot = true;

    const unsubscribe = onSnapshot(
      collection(db, 'orders'),
      (snapshot) => {
        if (initialSnapshot) {
          initialSnapshot = false;
          return;
        }

        if (snapshot.metadata.fromCache) return;

        const added = snapshot.docChanges().filter(
          (change) =>
            change.type === 'added' &&
            !change.doc.metadata.hasPendingWrites &&
            change.doc.data().status === 'pending'
        );

        if (added.length > 0) {
          setNewOrders((count) => count + added.length);
          buzz();

          added.forEach((change) => {
            showOrderNotification({
              ...change.doc.data(),
              orderId: change.doc.id,
            });
          });
        }
      },
      (error) => {
        console.error('Order alert error:', error);
      }
    );

    return () => {
      unsubscribe();

      if (audioRef.current) {
        const ctx = audioRef.current;
        audioRef.current = null;

        if (ctx.state !== 'closed') {
          ctx.close().catch(() => {});
        }
      }
    };
  }, []);

  async function handleLogout() {
    await signOut(auth);
    navigate('/login', { replace: true });
  }

  const menuItems = [
    {
      title: 'Dashboard',
      path: '/',
      icon: LayoutDashboard,
      end: true,
    },
    {
      title: 'Products & Stock',
      path: '/company/products',
      icon: Package,
    },
    {
      title: 'Sales Management',
      path: '/company/sales',
      icon: ShoppingCart,
    },
    {
      title: 'Salesman Management',
      path: '/company/salesmen',
      icon: Users,
    },
    {
      title: 'Orders Management',
      path: '/company/orders',
      icon: ClipboardList,
    },
    {
      title: 'Customer Wise Ranking',
      path: '/company/customer-ranking',
      icon: Trophy,
    },
    {
      title: 'Replacement Management',
      path: '/company/replacements',
      icon: RefreshCw,
    },
    {
      title: 'Attendance & Leaves',
      path: '/company/attendance',
      icon: CalendarDays,
    },
  ];

  return (
    <div className="company-layout">
      {sidebarOpen && (
        <div
          className="sidebar-overlay"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <aside
        className={`company-sidebar ${
          sidebarOpen ? 'sidebar-open' : ''
        }`}
      >
        <div className="sidebar-brand">
          <Building2 size={27} />

          <span>
            STANDARD FRUIT
            <br />
            PRODUCTS
          </span>

          <button
            className="sidebar-close"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close sidebar"
          >
            <X size={22} />
          </button>
        </div>

        <div className="sidebar-label">MAIN MENU</div>

        <nav className="sidebar-nav">
          {menuItems.map((item) => {
            const Icon = item.icon;

            return (
              <NavLink
                key={item.path}
                to={item.path}
                end={item.end}
                className={({ isActive }) =>
                  `sidebar-link ${isActive ? 'active' : ''}`
                }
                onClick={() => {
                  setSidebarOpen(false);

                  if (item.path === '/company/orders') {
                    setNewOrders(0);
                  }
                }}
              >
                <Icon size={19} />
                <span>{item.title}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="sidebar-bottom">
          <div className="admin-info">
            <div className="admin-avatar">A</div>

            <div>
              <div className="fw-bold">Company Admin</div>
              <small className="text-white-50">
                Administrator
              </small>
            </div>
          </div>

          <button
            className="sidebar-logout"
            onClick={handleLogout}
          >
            <LogOut size={18} />
            <span>Logout</span>
          </button>
        </div>
      </aside>

      <div className="company-main">
        <header className="company-topbar">
          <button
            className="sidebar-toggle"
            onClick={() => setSidebarOpen(true)}
            aria-label="Open sidebar"
          >
            <Menu size={23} />
          </button>

          <div className="fw-bold">
            Standard Fruit Products
          </div>

          <div className="d-flex align-items-center gap-2 flex-wrap">
            {!soundEnabled ? (
              <button
                className="btn btn-outline-success btn-sm"
                onClick={enableBuzzer}
              >
                <Bell size={16} /> Enable Buzzer
              </button>
            ) : (
              <span className="badge bg-success">
                Buzzer On
              </span>
            )}

            <button
              className="btn btn-outline-primary btn-sm"
              onClick={handleEnablePush}
              disabled={
                pushStatus === 'Saving...' ||
                pushStatus === 'Push registered'
              }
            >
              <Bell size={16} />{' '}
              {pushStatus === 'Push registered'
                ? 'Push Registered'
                : 'Enable Push Notifications'}
            </button>

            {pushStatus && (
              <small
                role="status"
                className={
                  pushStatus === 'Push registered'
                    ? 'text-success'
                    : 'text-danger'
                }
              >
                {pushStatus}
              </small>
            )}

            {newOrders > 0 && (
              <button
                className="btn btn-warning btn-sm"
                onClick={() => {
                  setNewOrders(0);
                  navigate('/company/orders');
                }}
              >
                {newOrders} New Order
                {newOrders > 1 ? 's' : ''}
              </button>
            )}
          </div>
        </header>

        {soundError && (
          <div className="alert alert-warning">
            {soundError}
          </div>
        )}

        <main className="company-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

// SALESMAN DASHBOARD
function SalesmanDashboard({ salesmanProfile }) {
  return (
    <SalesmanOrders salesmanProfile={salesmanProfile} />
  );
}

// SALESMAN LAYOUT
function SalesmanLayout({ salesmanProfile }) {
  const navigate = useNavigate();

  async function handleLogout() {
    await signOut(salesmanAuth);

    navigate('/salesman/login', {
      replace: true,
    });
  }

  const salesmanMenuClass = ({ isActive }) =>
    `btn btn-sm ${
      isActive
        ? 'btn-light text-success'
        : 'btn-outline-light'
    }`;

  return (
    <div className="min-vh-100 bg-light">
      <nav className="navbar navbar-dark bg-success shadow">
        <div className="container-fluid flex-wrap gap-2">
          <span className="navbar-brand fw-bold mb-0">
            STANDARD FRUIT PRODUCTS
          </span>

          <div className="d-flex align-items-center gap-2 flex-wrap">
            <NavLink
              to="/salesman/dashboard"
              className={salesmanMenuClass}
            >
              <ClipboardList size={16} className="me-1" />
              My Orders
            </NavLink>

            <NavLink
              to="/salesman/attendance"
              className={salesmanMenuClass}
            >
              <CalendarDays size={16} className="me-1" />
              Attendance & Leave
            </NavLink>

            <NavLink
              to="/salesman/replacements"
              className={salesmanMenuClass}
            >
              <RefreshCw size={16} className="me-1" />
              Replacement
            </NavLink>

            <span className="text-white">
              {salesmanProfile?.name}
            </span>

            <button
              className="btn btn-outline-light btn-sm"
              onClick={handleLogout}
            >
              Logout
            </button>
          </div>
        </div>
      </nav>

      <main className="container py-4">
        <Outlet />
      </main>
    </div>
  );
}

// COMPANY PROTECTION
function CompanyProtected({
  companyUser,
  companyLoading,
}) {
  if (companyLoading) {
    return (
      <div className="text-center py-5">
        Loading Company Dashboard...
      </div>
    );
  }

  if (
    !companyUser ||
    companyUser.uid !== COMPANY_UID
  ) {
    return <Navigate to="/login" replace />;
  }

  return <Outlet />;
}

// SALESMAN PROTECTION
function SalesmanProtected({
  salesmanUser,
  salesmanProfile,
  salesmanLoading,
}) {
  if (salesmanLoading) {
    return (
      <div className="text-center py-5">
        Checking Salesman Account...
      </div>
    );
  }

  if (!salesmanUser || !salesmanProfile) {
    return (
      <Navigate to="/salesman/login" replace />
    );
  }

  return <Outlet />;
}

// MAIN APP
export default function App() {
  const [companyUser, setCompanyUser] = useState(null);
  const [companyLoading, setCompanyLoading] = useState(true);

  const [salesmanUser, setSalesmanUser] = useState(null);
  const [salesmanProfile, setSalesmanProfile] = useState(null);
  const [salesmanLoading, setSalesmanLoading] = useState(true);

  // COMPANY AUTH
  useEffect(() => {
    return onAuthStateChanged(auth, async (user) => {
      if (user && user.uid !== COMPANY_UID) {
        setCompanyUser(null);
        await signOut(auth);
      } else {
        setCompanyUser(user);
      }

      setCompanyLoading(false);
    });
  }, []);

  // SALESMAN AUTH
  useEffect(() => {
    let unsubscribeProfile = () => {};

    const unsubscribeAuth = onAuthStateChanged(
      salesmanAuth,
      (user) => {
        unsubscribeProfile();

        setSalesmanUser(user);
        setSalesmanProfile(null);

        if (!user) {
          setSalesmanLoading(false);
          return;
        }

        setSalesmanLoading(true);

        const profileRef = doc(
          salesmanDb,
          'salesmen',
          user.uid
        );

        unsubscribeProfile = onSnapshot(
          profileRef,
          async (snapshot) => {
            if (
              !snapshot.exists() ||
              snapshot.data().status !== 'active'
            ) {
              setSalesmanProfile(null);
              setSalesmanLoading(false);

              await signOut(salesmanAuth);
              return;
            }

            setSalesmanProfile({
              ...snapshot.data(),
              id: snapshot.id,
            });

            setSalesmanLoading(false);
          },
          async (error) => {
            console.error(
              'Salesman profile error:',
              error
            );

            setSalesmanProfile(null);
            setSalesmanLoading(false);

            await signOut(salesmanAuth);
          }
        );
      }
    );

    return () => {
      unsubscribeAuth();
      unsubscribeProfile();
    };
  }, []);

  return (
    <HashRouter>
      <Routes>
        {/* COMPANY LOGIN */}
        <Route
          path="/login"
          element={
            companyUser?.uid === COMPANY_UID
              ? <Navigate to="/" replace />
              : <Login />
          }
        />

        {/* SALESMAN LOGIN */}
        <Route
          path="/salesman/login"
          element={
            salesmanUser && salesmanProfile
              ? (
                <Navigate
                  to="/salesman/dashboard"
                  replace
                />
              )
              : <SalesmanLogin />
          }
        />

        {/* SALESMAN ROUTES */}
        <Route
          path="/salesman"
          element={
            <SalesmanProtected
              salesmanUser={salesmanUser}
              salesmanProfile={salesmanProfile}
              salesmanLoading={salesmanLoading}
            />
          }
        >
          <Route
            element={
              <SalesmanLayout
                salesmanProfile={salesmanProfile}
              />
            }
          >
            <Route
              path="dashboard"
              element={
                <SalesmanDashboard
                  salesmanProfile={salesmanProfile}
                />
              }
            />

            <Route
              path="attendance"
              element={
                <SalesmanAttendance
                  salesmanProfile={salesmanProfile}
                />
              }
            />

            <Route
              path="replacements"
              element={
                <SalesmanReplacements
                  salesmanProfile={salesmanProfile}
                />
              }
            />

            <Route
              index
              element={
                <Navigate
                  to="/salesman/dashboard"
                  replace
                />
              }
            />
          </Route>
        </Route>

        {/* COMPANY ROUTES */}
        <Route
          path="/"
          element={
            <CompanyProtected
              companyUser={companyUser}
              companyLoading={companyLoading}
            />
          }
        >
          <Route element={<CompanyLayout />}>
            <Route index element={<Dashboard />} />

            <Route
              path="company/products"
              element={<Products />}
            />

            <Route
              path="company/sales"
              element={<Sales />}
            />

            <Route
              path="company/salesmen"
              element={<Salesmen />}
            />

            <Route
              path="company/orders"
              element={<CompanyOrders />}
            />

            <Route
              path="company/customer-ranking"
              element={<CustomerRanking />}
            />

            <Route
              path="company/replacements"
              element={<CompanyReplacements />}
            />

            <Route
              path="company/attendance"
              element={<CompanyAttendance />}
            />
          </Route>
        </Route>

        {/* FALLBACK */}
        <Route
          path="*"
          element={<Navigate to="/" replace />}
        />
      </Routes>
    </HashRouter>
  );
}
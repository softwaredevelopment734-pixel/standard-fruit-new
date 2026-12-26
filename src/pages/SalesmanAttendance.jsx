import { useEffect, useRef, useState } from 'react';
import {
  collection,
  query,
  where,
  onSnapshot,
  addDoc,
  updateDoc,
  setDoc,
  deleteDoc,
  doc,
  serverTimestamp,
  getFirestore,
} from 'firebase/firestore';

import { salesmanAuth } from '../services/firebase';

import {
  MapPin,
  Clock,
  LogIn,
  LogOut,
  CalendarDays,
  Send,
} from 'lucide-react';

import 'bootstrap/dist/css/bootstrap.min.css';

const db = getFirestore(salesmanAuth.app);

function getToday() {
  const date = new Date();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');

  return `${year}-${month}-${day}`;
}

function formatTime(timestamp) {
  if (!timestamp?.toDate) return 'Pending';

  return timestamp.toDate().toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getLocation() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('Is browser mein GPS supported nahi hai.'));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      position => {
        resolve({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracy: position.coords.accuracy,
        });
      },
      err => {
        reject(
          new Error(
            err.code === 1
              ? 'Location permission allow karo.'
              : err.code === 2
                ? 'GPS location nahi mil saki.'
                : 'GPS request timeout ho gayi.'
          )
        );
      },
      {
        enableHighAccuracy: true,
        timeout: 20000,
        maximumAge: 0,
      }
    );
  });
}

function leaveBadge(status) {
  if (status === 'approved') {
    return <span className="badge bg-success">Approved</span>;
  }

  if (status === 'rejected') {
    return <span className="badge bg-danger">Rejected</span>;
  }

  return <span className="badge bg-warning text-dark">Pending</span>;
}

export default function SalesmanAttendance({ salesmanProfile }) {
  const [todayRecord, setTodayRecord] = useState(null);
  const [attendance, setAttendance] = useState([]);
  const [leaves, setLeaves] = useState([]);

  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [reason, setReason] = useState('');

  const [loading, setLoading] = useState(false);
  const [attendanceLoaded, setAttendanceLoaded] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [trackingStatus, setTrackingStatus] = useState('');

  const trackingRef = useRef(null);
  const today = getToday();
  const salesmanId = salesmanProfile?.id;

  const activeId = todayRecord && !todayRecord.checkOutAt
    ? todayRecord.id
    : null;

  useEffect(() => {
    if (!salesmanId) return;

    const attendanceQuery = query(
      collection(db, 'attendance'),
      where('salesmanId', '==', salesmanId)
    );

    const unsubscribeAttendance = onSnapshot(
      attendanceQuery,
      snapshot => {
        const records = snapshot.docs.map(item => ({
          ...item.data(),
          id: item.id,
        }));

        records.sort((a, b) =>
          String(b.date).localeCompare(String(a.date))
        );

        setAttendance(records);
        setTodayRecord(
          records.find(item => item.date === today) || null
        );
        setAttendanceLoaded(true);
      },
      err => {
        setError(`Attendance load nahi hui: ${err.message}`);
        setAttendanceLoaded(false);
      }
    );

    const leaveQuery = query(
      collection(db, 'leaveRequests'),
      where('salesmanId', '==', salesmanId)
    );

    const unsubscribeLeaves = onSnapshot(
      leaveQuery,
      snapshot => {
        const records = snapshot.docs.map(item => ({
          ...item.data(),
          id: item.id,
        }));

        records.sort((a, b) =>
          String(b.startDate).localeCompare(String(a.startDate))
        );

        setLeaves(records);
      },
      err => setError(`Leave records load nahi huay: ${err.message}`)
    );

    return () => {
      unsubscribeAttendance();
      unsubscribeLeaves();
    };
  }, [salesmanId, today]);

  useEffect(() => {
    if (!activeId || !salesmanId) return;

    if (!navigator.geolocation) {
      setTrackingStatus('Is browser mein GPS supported nahi hai.');
      return;
    }

    const liveRef = doc(db, 'liveAttendance', activeId);
    const tracker = {
      stopped: false,
      watchId: null,
      queue: Promise.resolve(),
    };

    trackingRef.current = tracker;

    let lastSent = 0;
    const history = [];

    setTrackingStatus('Current location ka intezar hai...');

    const watchId = navigator.geolocation.watchPosition(
      position => {
        if (tracker.stopped) return;

        const now = Date.now();
        if (lastSent && now - lastSent < 60000) return;

        lastSent = now;

        const location = {
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracy: position.coords.accuracy,
        };

        history.push({ time: now, location });
        if (history.length > 200) history.shift();

        const points = [...history];

        tracker.queue = tracker.queue.then(async () => {
          if (tracker.stopped) return;

          try {
            await setDoc(liveRef, {
              salesmanId,
              location,
              updatedAt: serverTimestamp(),
              history: points,
            });

            if (!tracker.stopped) {
              setTrackingStatus('Current location update ho rahi hai.');
            }
          } catch (err) {
            lastSent = 0;
            if (!tracker.stopped) {
              setTrackingStatus(
                `Current location save nahi hui: ${err.message}`
              );
            }
          }
        });
      },
      err => {
        if (!tracker.stopped) {
          setTrackingStatus(
            err.code === 1
              ? 'Location permission allow karo.'
              : `GPS error: ${err.message}`
          );
        }
      },
      {
        enableHighAccuracy: true,
        maximumAge: 0,
        timeout: 20000,
      }
    );

    tracker.watchId = watchId;

    return () => {
      tracker.stopped = true;
      navigator.geolocation.clearWatch(watchId);

      if (trackingRef.current === tracker) {
        trackingRef.current = null;
      }
    };
  }, [activeId, salesmanId]);

  async function handleCheckIn() {
    if (loading || !attendanceLoaded || todayRecord || !salesmanId) {
      return;
    }

    setLoading(true);
    setError('');
    setMessage('');

    try {
      const location = await getLocation();

      await addDoc(collection(db, 'attendance'), {
        salesmanId,
        salesmanName: salesmanProfile.name,
        date: today,
        checkInAt: serverTimestamp(),
        checkInLocation: location,
        checkOutAt: null,
        checkOutLocation: null,
      });

      setMessage('Check In successful!');
    } catch (err) {
      setError(err.message || 'Check In nahi ho saka.');
    } finally {
      setLoading(false);
    }
  }

  async function handleCheckOut() {
    if (loading || !todayRecord || todayRecord.checkOutAt) return;

    setLoading(true);
    setError('');
    setMessage('');

    let trackerStopped = false;

    try {
      const location = await getLocation();
      const tracker = trackingRef.current;

      if (tracker) {
        tracker.stopped = true;
        navigator.geolocation.clearWatch(tracker.watchId);
        trackerStopped = true;
        await tracker.queue;
      }

      await updateDoc(doc(db, 'attendance', todayRecord.id), {
        checkOutAt: serverTimestamp(),
        checkOutLocation: location,
      });

      setMessage('Check Out successful!');
      setTrackingStatus('');

      try {
        await deleteDoc(doc(db, 'liveAttendance', todayRecord.id));
      } catch (err) {
        setError(
          `Check Out save ho gaya, lekin live record delete nahi hua: ${err.message}`
        );
      }
    } catch (err) {
      setError(err.message || 'Check Out nahi ho saka.');

      if (trackerStopped) {
        setTrackingStatus(
          'Tracking ruk gayi hai. Page reload karke dobara check karo.'
        );
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleLeaveSubmit(event) {
    event.preventDefault();
    if (loading || !salesmanId) return;

    setError('');
    setMessage('');

    if (!startDate || !endDate || !reason.trim()) {
      setError('Leave ki tamam details fill karo.');
      return;
    }

    if (endDate < startDate) {
      setError('End date, start date se pehle nahi ho sakti.');
      return;
    }

    setLoading(true);

    try {
      await addDoc(collection(db, 'leaveRequests'), {
        salesmanId,
        salesmanName: salesmanProfile.name,
        startDate,
        endDate,
        reason: reason.trim(),
        status: 'pending',
        createdAt: serverTimestamp(),
      });

      setStartDate('');
      setEndDate('');
      setReason('');
      setMessage('Leave application submit ho gayi.');
    } catch (err) {
      setError(`Leave submit nahi hui: ${err.message}`);
    } finally {
      setLoading(false);
    }
  }

  const checkedIn = Boolean(todayRecord);
  const checkedOut = Boolean(todayRecord?.checkOutAt);

  return (
    <div className="container-fluid py-3">
      <h2 className="fw-bold mb-1">Attendance & Leave</h2>
      <p className="text-secondary">
        Apni daily attendance aur leave applications manage karo.
      </p>

      {message && <div className="alert alert-success">{message}</div>}
      {error && <div className="alert alert-danger">{error}</div>}

      <div className="card border-0 shadow-sm p-4 mb-4">
        <div className="d-flex justify-content-between flex-wrap gap-2">
          <div>
            <h5 className="fw-bold">
              <CalendarDays size={20} className="me-2" />
              Today's Attendance
            </h5>
            <div className="text-secondary">{today}</div>
          </div>

          <span className={`badge align-self-start ${
            checkedOut
              ? 'bg-success'
              : checkedIn
                ? 'bg-warning text-dark'
                : 'bg-secondary'
          }`}>
            {checkedOut
              ? 'Duty Completed'
              : checkedIn
                ? 'Present - Checked In'
                : 'Not Checked In'}
          </span>
        </div>

        <div className="row g-3 mt-3">
          <div className="col-md-6">
            <div className="bg-light rounded p-3 h-100">
              <Clock size={20} className="text-success mb-2" />
              <div className="text-secondary small">Check In Time</div>
              <h4 className="fw-bold">
                {formatTime(todayRecord?.checkInAt)}
              </h4>
            </div>
          </div>

          <div className="col-md-6">
            <div className="bg-light rounded p-3 h-100">
              <Clock size={20} className="text-primary mb-2" />
              <div className="text-secondary small">Check Out Time</div>
              <h4 className="fw-bold">
                {formatTime(todayRecord?.checkOutAt)}
              </h4>
            </div>
          </div>
        </div>

        <div className="d-flex gap-2 flex-wrap mt-4">
          <button
            type="button"
            className="btn btn-success"
            onClick={handleCheckIn}
            disabled={loading || !attendanceLoaded || checkedIn}
          >
            <LogIn size={17} className="me-2" />
            {loading && !checkedIn ? 'Please wait...' : 'Check In'}
          </button>

          <button
            type="button"
            className="btn btn-primary"
            onClick={handleCheckOut}
            disabled={loading || !checkedIn || checkedOut}
          >
            <LogOut size={17} className="me-2" />
            Check Out
          </button>
        </div>

        <small className="text-secondary mt-3">
          <MapPin size={14} className="me-1" />
          Check In aur Check Out par GPS permission zaroori hai.
        </small>

        {activeId && (
          <div className="alert alert-info mt-3 mb-0">
            <strong>Current Location:</strong>{' '}
            {trackingStatus || 'Location start ho rahi hai...'}
            <div className="small mt-1">
              Duty ke dauran location company dashboard ko bheji jati hai.
              Page khula rakhein.
            </div>
          </div>
        )}
      </div>

      <div className="card border-0 shadow-sm p-4 mb-4">
        <h5 className="fw-bold mb-3">My Attendance History</h5>

        <div className="table-responsive">
          <table className="table table-hover align-middle">
            <thead>
              <tr>
                <th>Date</th>
                <th>Check In</th>
                <th>Check Out</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {attendance.map(record => (
                <tr key={record.id}>
                  <td>{record.date}</td>
                  <td>{formatTime(record.checkInAt)}</td>
                  <td>{formatTime(record.checkOutAt)}</td>
                  <td>
                    {record.checkOutAt
                      ? <span className="badge bg-success">Completed</span>
                      : <span className="badge bg-warning text-dark">Checked In</span>}
                  </td>
                </tr>
              ))}

              {attendance.length === 0 && (
                <tr>
                  <td colSpan={4} className="text-center text-secondary">
                    No attendance records yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card border-0 shadow-sm p-4 mb-4">
        <h5 className="fw-bold mb-3">
          <CalendarDays size={20} className="me-2" />
          Apply for Leave
        </h5>

        <form onSubmit={handleLeaveSubmit}>
          <fieldset disabled={loading}>
            <div className="row g-3">
              <div className="col-md-6">
                <label className="form-label">Start Date</label>
                <input
                  type="date"
                  className="form-control"
                  value={startDate}
                  min={today}
                  onChange={e => setStartDate(e.target.value)}
                  required
                />
              </div>

              <div className="col-md-6">
                <label className="form-label">End Date</label>
                <input
                  type="date"
                  className="form-control"
                  value={endDate}
                  min={startDate || today}
                  onChange={e => setEndDate(e.target.value)}
                  required
                />
              </div>

              <div className="col-12">
                <label className="form-label">Leave Reason</label>
                <textarea
                  className="form-control"
                  rows="3"
                  value={reason}
                  onChange={e => setReason(e.target.value)}
                  placeholder="Leave ki wajah likho..."
                  required
                />
              </div>
            </div>

            <button
              type="submit"
              className="btn btn-success mt-3"
              disabled={loading}
            >
              <Send size={16} className="me-2" />
              {loading ? 'Submitting...' : 'Submit Leave Application'}
            </button>
          </fieldset>
        </form>
      </div>

      <div className="card border-0 shadow-sm p-4">
        <h5 className="fw-bold mb-3">My Leave Applications</h5>

        <div className="table-responsive">
          <table className="table table-hover align-middle">
            <thead>
              <tr>
                <th>From</th>
                <th>To</th>
                <th>Reason</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {leaves.map(leave => (
                <tr key={leave.id}>
                  <td>{leave.startDate}</td>
                  <td>{leave.endDate}</td>
                  <td>{leave.reason}</td>
                  <td>{leaveBadge(leave.status)}</td>
                </tr>
              ))}

              {leaves.length === 0 && (
                <tr>
                  <td colSpan={4} className="text-center text-secondary">
                    No leave applications yet.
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

import { useEffect, useMemo, useState } from 'react';
import {
  collection,
  onSnapshot,
  doc,
  updateDoc,
  serverTimestamp,
} from 'firebase/firestore';
import {
  CalendarDays,
  MapPin,
  CheckCircle,
  XCircle,
  Clock,
  RefreshCw,
  Download,
  FileSpreadsheet,
} from 'lucide-react';
import { db } from '../services/firebase';

const COMPANY_UID = 'LVF0Yq84vfWU2wWHVtwvHZmhAWm1';

function getCurrentMonth() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function formatTime(value) {
  if (!value) return 'Not recorded';
  const date = value.toDate
    ? value.toDate()
    : typeof value === 'number'
      ? new Date(value)
      : null;
  if (!date || Number.isNaN(date.getTime())) return 'Not recorded';
  return date.toLocaleString('en-PK', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

function validLocation(location) {
  return (
    typeof location?.latitude === 'number' &&
    typeof location?.longitude === 'number' &&
    Number.isFinite(location.latitude) &&
    Number.isFinite(location.longitude)
  );
}

function LocationLink({ location }) {
  if (!validLocation(location)) {
    return <span className="text-muted">Location unavailable</span>;
  }
  return (
    <a
      href={`https://www.google.com/maps?q=${location.latitude},${location.longitude}`}
      target="_blank"
      rel="noreferrer"
      className="btn btn-sm btn-outline-primary"
    >
      <MapPin size={14} className="me-1" />
      View Location
    </a>
  );
}

function formatDateKey(year, month, day) {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function getWorkingDays(month) {
  if (!month) return [];
  const [year, monthNumber] = month.split('-').map(Number);
  const today = new Date();
  const totalDays = new Date(year, monthNumber, 0).getDate();
  const lastDay = month === getCurrentMonth()
    ? today.getDate() - 1
    : totalDays;
  const dates = [];
  for (let day = 1; day <= lastDay; day++) {
    if (new Date(year, monthNumber - 1, day).getDay() !== 0) {
      dates.push(formatDateKey(year, monthNumber, day));
    }
  }
  return dates;
}

function downloadCSV(rows, filename) {
  const csv = rows.map((row) =>
    row.map((value) => `"${String(value ?? '').replace(/"/g, '""')}"`).join(',')
  ).join('\n');
  const url = URL.createObjectURL(
    new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' })
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export default function CompanyAttendance() {
  const [attendance, setAttendance] = useState([]);
  const [leaves, setLeaves] = useState([]);
  const [salesmen, setSalesmen] = useState([]);
  const [liveLocations, setLiveLocations] = useState({});
  const [selectedId, setSelectedId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [liveError, setLiveError] = useState('');
  const [processingId, setProcessingId] = useState('');
  const [selectedMonth, setSelectedMonth] = useState(getCurrentMonth());

  useEffect(() => {
    const loaded = new Set();
    const done = (key) => {
      loaded.add(key);
      if (loaded.size === 3) setLoading(false);
    };
    const fail = (key, message) => (err) => {
      console.error(err);
      setError(message);
      done(key);
    };

    const stopAttendance = onSnapshot(
      collection(db, 'attendance'),
      (snapshot) => {
        setAttendance(snapshot.docs.map((item) => ({
          id: item.id, ...item.data(),
        })).sort((a, b) =>
          (b.date || '').localeCompare(a.date || '') ||
          (b.checkInAt?.toMillis?.() || 0) - (a.checkInAt?.toMillis?.() || 0)
        ));
        done('attendance');
      },
      fail('attendance', 'Attendance load nahi ho saki.')
    );

    const stopLeaves = onSnapshot(
      collection(db, 'leaveRequests'),
      (snapshot) => {
        setLeaves(snapshot.docs.map((item) => ({
          id: item.id, ...item.data(),
        })).sort((a, b) =>
          (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0)
        ));
        done('leaves');
      },
      fail('leaves', 'Leave applications load nahi ho sakin.')
    );

    const stopSalesmen = onSnapshot(
      collection(db, 'salesmen'),
      (snapshot) => {
        setSalesmen(snapshot.docs.map((item) => ({
          id: item.id, ...item.data(),
        })));
        done('salesmen');
      },
      fail('salesmen', 'Salesmen list load nahi ho saki.')
    );

    const stopLive = onSnapshot(
      collection(db, 'liveAttendance'),
      (snapshot) => {
        const locations = {};
        snapshot.docs.forEach((item) => {
          locations[item.id] = item.data();
        });
        setLiveLocations(locations);
        setLiveError('');
      },
      (err) => {
        console.error(err);
        setLiveLocations({});
        setLiveError('Live location load nahi hui. Firestore rules check karein.');
      }
    );

    return () => {
      stopAttendance();
      stopLeaves();
      stopSalesmen();
      stopLive();
    };
  }, []);

  async function handleLeaveDecision(leave, status) {
    if (leave.status !== 'pending') return;
    const action = status === 'approved' ? 'approve' : 'reject';
    if (!window.confirm(`Kya aap ye leave application ${action} karna chahte hain?`)) return;
    setProcessingId(leave.id);
    setError('');
    try {
      await updateDoc(doc(db, 'leaveRequests', leave.id), {
        status,
        reviewedAt: serverTimestamp(),
        reviewedBy: COMPANY_UID,
      });
    } catch (err) {
      setError(err.message || 'Leave application update nahi hui.');
    } finally {
      setProcessingId('');
    }
  }

  const pendingLeaves = leaves.filter((leave) => leave.status === 'pending');

  const monthlyReport = useMemo(() => {
    const workingDates = getWorkingDays(selectedMonth);
    const monthAttendance = attendance.filter((r) => r.date?.startsWith(selectedMonth) && selectedMonth);
    const monthLeaves = leaves.filter((l) =>
      selectedMonth && l.startDate && l.endDate &&
      l.startDate <= `${selectedMonth}-31` && l.endDate >= `${selectedMonth}-01`
    );
    const people = new Map();
    salesmen.forEach((s) => people.set(s.id, {
      id: s.id,
      name: s.name || s.fullName || s.salesmanName || s.email || 'Unknown',
      status: s.status || 'active',
    }));
    [...monthAttendance, ...monthLeaves].forEach((r) => {
      if (!people.has(r.salesmanId)) {
        people.set(r.salesmanId, {
          id: r.salesmanId,
          name: r.salesmanName || 'Unknown',
          status: 'active',
        });
      }
    });
    const report = Array.from(people.values()).filter((s) =>
      s.status === 'active' ||
      monthAttendance.some((r) => r.salesmanId === s.id) ||
      monthLeaves.some((l) => l.salesmanId === s.id)
    ).map((s) => {
      const records = monthAttendance.filter((r) => r.salesmanId === s.id);
      const applications = monthLeaves.filter((l) => l.salesmanId === s.id);
      const presentDates = new Set(records.map((r) => r.date));
      const leaveDates = new Set(workingDates.filter((date) =>
        applications.some((l) => l.status === 'approved' && l.startDate <= date && l.endDate >= date)
      ));
      return {
        ...s,
        present: workingDates.filter((d) => presentDates.has(d)).length,
        absent: workingDates.filter((d) => !presentDates.has(d) && !leaveDates.has(d)).length,
        approvedLeaves: leaveDates.size,
        pendingApplications: applications.filter((l) => l.status === 'pending').length,
        totalRecords: records.length,
      };
    }).sort((a, b) => a.name.localeCompare(b.name));
    return { report, workingDays: workingDates.length, attendanceCount: monthAttendance.length };
  }, [attendance, leaves, salesmen, selectedMonth]);

  function exportMonthlyReport() {
    downloadCSV([
      ['Salesman Name', 'Month', 'Working Days', 'Present Days', 'Absent Days', 'Approved Leave Days', 'Pending Leave Applications', 'Attendance Records'],
      ...monthlyReport.report.map((s) => [
        s.name, selectedMonth, monthlyReport.workingDays, s.present,
        s.absent, s.approvedLeaves, s.pendingApplications, s.totalRecords,
      ]),
    ], `Attendance-Report-${selectedMonth}.csv`);
  }

  const activeRecords = attendance.filter((r) => r.checkInAt && !r.checkOutAt);
  const selectedRecord = activeRecords.find((r) => r.id === selectedId);
  const live = selectedRecord ? liveLocations[selectedRecord.id] : null;
  const location = live?.location;
  const history = Array.isArray(live?.history) ? [...live.history] : [];

  if (loading) {
    return <div className="text-center py-5"><div className="spinner-border text-success" /><p>Attendance load ho rahi hai...</p></div>;
  }

  return (
    <div className="container-fluid">
      <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-4">
        <div>
          <h3 className="fw-bold mb-1">Attendance & Leave Management</h3>
          <p className="text-muted mb-0">Salesmen ki attendance aur leave applications manage karein.</p>
        </div>
        <button className="btn btn-outline-success" onClick={() => window.location.reload()}>
          <RefreshCw size={16} className="me-1" /> Refresh
        </button>
      </div>

      {error && <div className="alert alert-danger">{error}</div>}

      <div className="row g-3 mb-4">
        {[
          ['Total Attendance Records', attendance.length, 'text-success'],
          ['Total Leave Applications', leaves.length, ''],
          ['Pending Leave Applications', pendingLeaves.length, 'text-warning'],
        ].map(([label, value, color]) => (
          <div className="col-md-4" key={label}>
            <div className="card border-0 shadow-sm h-100">
              <div className="card-body">
                <div className="text-muted">{label}</div>
                <h2 className={`fw-bold mb-0 ${color}`}>{value}</h2>
              </div>
            </div>
          </div>
        ))}
      </div>

      <section className="card border-0 shadow-sm mb-4">
        <div className="card-header bg-white py-3">
          <h5 className="fw-bold mb-0"><MapPin size={20} className="me-2" />Current Salesman Location</h5>
        </div>
        <div className="card-body">
          {liveError && <div className="alert alert-warning">{liveError}</div>}
          {activeRecords.length === 0 ? (
            <p className="text-muted mb-0">Abhi koi salesman checked in nahi hai.</p>
          ) : (
            <div className="d-flex flex-wrap gap-2">
              {activeRecords.map((r) => (
                <button
                  key={r.id}
                  className={`btn ${selectedId === r.id ? 'btn-primary' : 'btn-outline-primary'}`}
                  onClick={() => setSelectedId(r.id)}
                >
                  <MapPin size={15} className="me-1" />
                  {r.salesmanName || 'Unknown'} — Current Location
                </button>
              ))}
            </div>
          )}
          {selectedRecord && (
            <div className="mt-4">
              <h6 className="fw-bold">{selectedRecord.salesmanName || 'Salesman'}</h6>
              {validLocation(location) ? (
                <>
                  <p className="text-muted">Last updated: {formatTime(live.updatedAt)}</p>
                  <iframe
                    title="Salesman current location"
                    src={`https://maps.google.com/maps?q=${location.latitude},${location.longitude}&z=15&output=embed`}
                    width="100%"
                    height="320"
                    style={{ border: 0, borderRadius: 12 }}
                    loading="lazy"
                    referrerPolicy="no-referrer-when-downgrade"
                  />
                  <div className="mt-2"><LocationLink location={location} /></div>
                  <h6 className="fw-bold mt-4">Time-wise Location History</h6>
                  {history.length === 0 ? (
                    <p className="text-muted">Abhi history points nahi hain.</p>
                  ) : (
                    <div className="table-responsive">
                      <table className="table align-middle">
                        <thead><tr><th>Time</th><th>Location</th></tr></thead>
                        <tbody>
                          {history.map((point, i) => (
                            <tr key={i}>
                              <td>{formatTime(point.time)}</td>
                              <td><LocationLink location={point.location} /></td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </>
              ) : (
                <p className="text-muted">Location abhi nahi mili. Salesman ki attendance screen aur location permission check karein.</p>
              )}
            </div>
          )}
        </div>
      </section>

      <section className="card border-0 shadow-sm mb-4">
        <div className="card-header bg-white py-3">
          <div className="d-flex justify-content-between align-items-center flex-wrap gap-2">
            <h5 className="fw-bold mb-0"><FileSpreadsheet size={20} className="me-2" />Monthly Attendance Report</h5>
            <button className="btn btn-success btn-sm" onClick={exportMonthlyReport} disabled={!monthlyReport.report.length}>
              <Download size={16} className="me-1" /> Download Excel Report
            </button>
          </div>
        </div>
        <div className="card-body">
          <div className="row align-items-end g-3 mb-4">
            <div className="col-md-4">
              <label className="form-label fw-semibold">Select Month</label>
              <input type="month" className="form-control" value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)} max={getCurrentMonth()} />
            </div>
            <div className="col-md-8">
              <div className="alert alert-info mb-0">Sunday weekly off hai. Approved leaves absent count mein shamil nahi hongi.</div>
            </div>
          </div>
          <div className="row g-3 mb-4">
            {[
              ['Working Days', monthlyReport.workingDays],
              ['Salesmen', monthlyReport.report.length],
              ['Attendance Records', monthlyReport.attendanceCount],
              ['Pending Leaves', pendingLeaves.length],
            ].map(([label, value]) => (
              <div className="col-md-3" key={label}>
                <div className="p-3 rounded bg-light">
                  <small className="text-muted">{label}</small>
                  <h3 className="fw-bold mb-0">{value}</h3>
                </div>
              </div>
            ))}
          </div>
          {monthlyReport.report.length === 0 ? (
            <p className="text-muted">Is month ke liye koi salesman record nahi mila.</p>
          ) : (
            <div className="table-responsive">
              <table className="table table-bordered table-hover align-middle">
                <thead className="table-light">
                  <tr><th>Salesman</th><th>Working Days</th><th>Present</th><th>Absent</th><th>Approved Leaves</th><th>Pending Applications</th></tr>
                </thead>
                <tbody>
                  {monthlyReport.report.map((s) => (
                    <tr key={s.id}>
                      <td className="fw-semibold">{s.name}</td>
                      <td>{monthlyReport.workingDays}</td>
                      <td><span className="badge bg-success">{s.present}</span></td>
                      <td><span className="badge bg-danger">{s.absent}</span></td>
                      <td><span className="badge bg-primary">{s.approvedLeaves}</span></td>
                      <td><span className="badge bg-warning text-dark">{s.pendingApplications}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="text-muted small mb-0">Current month mein absent days kal tak calculate hote hain. Download button Excel-compatible CSV file banata hai.</p>
        </div>
      </section>

      <section className="card border-0 shadow-sm mb-4">
        <div className="card-header bg-white py-3">
          <h5 className="fw-bold mb-0"><CalendarDays size={19} className="me-2" />Leave Applications</h5>
        </div>
        <div className="card-body">
          {leaves.length === 0 ? <p className="text-muted mb-0">Abhi koi leave application nahi aayi.</p> : (
            <div className="table-responsive">
              <table className="table table-hover align-middle">
                <thead><tr><th>Salesman</th><th>Start Date</th><th>End Date</th><th>Reason</th><th>Status</th><th>Applied On</th><th>Action</th></tr></thead>
                <tbody>
                  {leaves.map((leave) => (
                    <tr key={leave.id}>
                      <td className="fw-semibold">{leave.salesmanName || 'Unknown'}</td>
                      <td>{leave.startDate}</td><td>{leave.endDate}</td><td>{leave.reason}</td>
                      <td><span className={`badge ${leave.status === 'approved' ? 'bg-success' : leave.status === 'rejected' ? 'bg-danger' : 'bg-warning text-dark'}`}>{leave.status || 'pending'}</span></td>
                      <td>{formatTime(leave.createdAt)}</td>
                      <td>
                        {leave.status === 'pending' ? (
                          <div className="d-flex gap-2">
                            <button className="btn btn-success btn-sm" disabled={processingId === leave.id} onClick={() => handleLeaveDecision(leave, 'approved')}>
                              <CheckCircle size={15} className="me-1" /> Approve
                            </button>
                            <button className="btn btn-danger btn-sm" disabled={processingId === leave.id} onClick={() => handleLeaveDecision(leave, 'rejected')}>
                              <XCircle size={15} className="me-1" /> Reject
                            </button>
                          </div>
                        ) : <span className="text-muted">Reviewed</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      <section className="card border-0 shadow-sm">
        <div className="card-header bg-white py-3">
          <h5 className="fw-bold mb-0"><Clock size={19} className="me-2" />Salesmen Attendance History</h5>
        </div>
        <div className="card-body">
          {attendance.length === 0 ? <p className="text-muted mb-0">Abhi attendance record available nahi hai.</p> : (
            <div className="table-responsive">
              <table className="table table-hover align-middle">
                <thead><tr><th>Salesman</th><th>Date</th><th>Check In</th><th>Check In Location</th><th>Check Out</th><th>Check Out Location</th><th>Status</th></tr></thead>
                <tbody>
                  {attendance.map((r) => (
                    <tr key={r.id}>
                      <td className="fw-semibold">{r.salesmanName || 'Unknown'}</td>
                      <td>{r.date || '-'}</td>
                      <td>{formatTime(r.checkInAt)}</td>
                      <td><LocationLink location={r.checkInLocation} /></td>
                      <td>{formatTime(r.checkOutAt)}</td>
                      <td><LocationLink location={r.checkOutLocation} /></td>
                      <td>{r.checkOutAt ? <span className="badge bg-success">Completed</span> : <span className="badge bg-warning text-dark">Checked In</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

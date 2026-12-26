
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

  return `${now.getFullYear()}-${String(
    now.getMonth() + 1
  ).padStart(2, '0')}`;
}

function formatTime(timestamp) {
  if (!timestamp?.toDate) return 'Not recorded';

  return timestamp.toDate().toLocaleString('en-PK', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

function LocationLink({ location }) {
  if (
    !location ||
    typeof location.latitude !== 'number' ||
    typeof location.longitude !== 'number'
  ) {
    return <span className="text-muted">Location unavailable</span>;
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
      View Location
    </a>
  );
}

function getMonthDates(month) {
  const [year, monthNumber] = month.split('-').map(Number);

  const firstDay = new Date(year, monthNumber - 1, 1);
  const lastDay = new Date(year, monthNumber, 0);

  return {
    year,
    monthNumber,
    firstDay,
    lastDay,
    totalDays: lastDay.getDate(),
  };
}

function formatDateKey(year, month, day) {
  return `${year}-${String(month).padStart(2, '0')}-${String(
    day
  ).padStart(2, '0')}`;
}

function getWorkingDays(month) {
  const { year, monthNumber, totalDays } = getMonthDates(month);

  const today = new Date();

  const isCurrentMonth =
    today.getFullYear() === year &&
    today.getMonth() + 1 === monthNumber;

  // Current month mein absent calculation kal tak hogi.
  // Aaj ka din absent tab tak count nahi hoga jab tak din complete na ho.
  const lastDayToCalculate = isCurrentMonth
    ? Math.min(totalDays, today.getDate() - 1)
    : totalDays;

  const dates = [];

  for (let day = 1; day <= lastDayToCalculate; day++) {
    const date = new Date(year, monthNumber - 1, day);

    // Sunday off
    if (date.getDay() !== 0) {
      dates.push(formatDateKey(year, monthNumber, day));
    }
  }

  return dates;
}

function getApprovedLeaveDates(leaves, month) {
  const { year, monthNumber, totalDays } = getMonthDates(month);

  const approvedDates = new Set();

  leaves
    .filter((leave) => leave.status === 'approved')
    .forEach((leave) => {
      if (!leave.startDate || !leave.endDate) return;

      const start = new Date(`${leave.startDate}T12:00:00`);
      const end = new Date(`${leave.endDate}T12:00:00`);

      if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
        return;
      }

      for (
        let date = new Date(start);
        date <= end;
        date.setDate(date.getDate() + 1)
      ) {
        if (
          date.getFullYear() !== year ||
          date.getMonth() + 1 !== monthNumber ||
          date.getDay() === 0
        ) {
          continue;
        }

        const key = formatDateKey(
          date.getFullYear(),
          date.getMonth() + 1,
          date.getDate()
        );

        if (Number(key.slice(8, 10)) <= totalDays) {
          approvedDates.add(key);
        }
      }
    });

  return approvedDates;
}

function downloadCSV(rows, filename) {
  if (!rows.length) return;

  const csv = rows
    .map((row) =>
      row
        .map((value) => {
          const safeValue = String(value ?? '').replace(/"/g, '""');
          return `"${safeValue}"`;
        })
        .join(',')
    )
    .join('\n');

  const blob = new Blob(
    ['\uFEFF' + csv],
    { type: 'text/csv;charset=utf-8;' }
  );

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');

  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  URL.revokeObjectURL(url);
}

export default function CompanyAttendance() {
  const [attendance, setAttendance] = useState([]);
  const [leaves, setLeaves] = useState([]);
  const [salesmen, setSalesmen] = useState([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [processingId, setProcessingId] = useState('');

  const [selectedMonth, setSelectedMonth] = useState(getCurrentMonth());

  useEffect(() => {
    let attendanceLoaded = false;
    let leavesLoaded = false;
    let salesmenLoaded = false;

    const checkLoading = () => {
      if (attendanceLoaded && leavesLoaded && salesmenLoaded) {
        setLoading(false);
      }
    };

    const unsubscribeAttendance = onSnapshot(
      collection(db, 'attendance'),
      (snapshot) => {
        setAttendance(
          snapshot.docs
            .map((item) => ({
              id: item.id,
              ...item.data(),
            }))
            .sort((a, b) => {
              const dateCompare = (b.date || '').localeCompare(
                a.date || ''
              );

              if (dateCompare !== 0) return dateCompare;

              return (
                (b.checkInAt?.toMillis?.() || 0) -
                (a.checkInAt?.toMillis?.() || 0)
              );
            })
        );

        attendanceLoaded = true;
        checkLoading();
      },
      (err) => {
        console.error('Attendance loading error:', err);
        setError('Attendance load nahi ho saki.');
        setLoading(false);
      }
    );

    const unsubscribeLeaves = onSnapshot(
      collection(db, 'leaveRequests'),
      (snapshot) => {
        setLeaves(
          snapshot.docs
            .map((item) => ({
              id: item.id,
              ...item.data(),
            }))
            .sort(
              (a, b) =>
                (b.createdAt?.toMillis?.() || 0) -
                (a.createdAt?.toMillis?.() || 0)
            )
        );

        leavesLoaded = true;
        checkLoading();
      },
      (err) => {
        console.error('Leave loading error:', err);
        setError('Leave applications load nahi ho sakin.');
        setLoading(false);
      }
    );

    const unsubscribeSalesmen = onSnapshot(
      collection(db, 'salesmen'),
      (snapshot) => {
        setSalesmen(
          snapshot.docs.map((item) => ({
            id: item.id,
            ...item.data(),
          }))
        );

        salesmenLoaded = true;
        checkLoading();
      },
      (err) => {
        console.error('Salesmen loading error:', err);
        setError('Salesmen list load nahi ho saki.');
        setLoading(false);
      }
    );

    return () => {
      unsubscribeAttendance();
      unsubscribeLeaves();
      unsubscribeSalesmen();
    };
  }, []);

  async function handleLeaveDecision(leave, status) {
    if (leave.status !== 'pending') return;

    const action = status === 'approved' ? 'approve' : 'reject';

    if (
      !window.confirm(
        `Kya aap ye leave application ${action} karna chahte hain?`
      )
    ) {
      return;
    }

    setProcessingId(leave.id);
    setError('');

    try {
      await updateDoc(
        doc(db, 'leaveRequests', leave.id),
        {
          status,
          reviewedAt: serverTimestamp(),
          reviewedBy: COMPANY_UID,
        }
      );
    } catch (err) {
      console.error('Leave decision error:', err);
      setError(
        err.message || 'Leave application update nahi hui.'
      );
    } finally {
      setProcessingId('');
    }
  }

  const pendingLeaves = leaves.filter(
    (leave) => leave.status === 'pending'
  );

  const monthlyReport = useMemo(() => {
    const workingDates = getWorkingDays(selectedMonth);
    const workingDateSet = new Set(workingDates);

    const approvedLeaveDates = getApprovedLeaveDates(
      leaves,
      selectedMonth
    );

    const monthAttendance = attendance.filter(
      (record) =>
        record.date &&
        record.date.startsWith(selectedMonth)
    );

    const monthLeaves = leaves.filter(
      (leave) =>
        (leave.startDate || '').startsWith(selectedMonth) ||
        (leave.endDate || '').startsWith(selectedMonth) ||
        (
          leave.startDate &&
          leave.endDate &&
          leave.startDate < `${selectedMonth}-01` &&
          leave.endDate >= `${selectedMonth}-01`
        )
    );

    const salesmanMap = new Map();

    salesmen.forEach((salesman) => {
      salesmanMap.set(salesman.id, {
        id: salesman.id,
        name:
          salesman.name ||
          salesman.fullName ||
          salesman.salesmanName ||
          salesman.email ||
          'Unknown',
        status: salesman.status || 'active',
      });
    });

    monthAttendance.forEach((record) => {
      if (!salesmanMap.has(record.salesmanId)) {
        salesmanMap.set(record.salesmanId, {
          id: record.salesmanId,
          name: record.salesmanName || 'Unknown',
          status: 'active',
        });
      }
    });

    monthLeaves.forEach((leave) => {
      if (!salesmanMap.has(leave.salesmanId)) {
        salesmanMap.set(leave.salesmanId, {
          id: leave.salesmanId,
          name: leave.salesmanName || 'Unknown',
          status: 'active',
        });
      }
    });

    const report = Array.from(salesmanMap.values())
      .filter((salesman) => {
        const hasRecords =
          monthAttendance.some(
            (record) => record.salesmanId === salesman.id
          ) ||
          monthLeaves.some(
            (leave) => leave.salesmanId === salesman.id
          );

        return salesman.status === 'active' || hasRecords;
      })
      .map((salesman) => {
        const salesmanAttendance = monthAttendance.filter(
          (record) => record.salesmanId === salesman.id
        );

        const presentDates = new Set(
          salesmanAttendance.map((record) => record.date)
        );

        const salesmanLeaves = monthLeaves.filter(
          (leave) => leave.salesmanId === salesman.id
        );

        const salesmanApprovedLeaveDates = new Set();

        salesmanLeaves
          .filter((leave) => leave.status === 'approved')
          .forEach((leave) => {
            const start = new Date(`${leave.startDate}T12:00:00`);
            const end = new Date(`${leave.endDate}T12:00:00`);

            if (
              Number.isNaN(start.getTime()) ||
              Number.isNaN(end.getTime())
            ) {
              return;
            }

            for (
              let date = new Date(start);
              date <= end;
              date.setDate(date.getDate() + 1)
            ) {
              const key = formatDateKey(
                date.getFullYear(),
                date.getMonth() + 1,
                date.getDate()
              );

              if (
                date.getDay() !== 0 &&
                key.startsWith(selectedMonth)
              ) {
                salesmanApprovedLeaveDates.add(key);
              }
            }
          });

        const presentWorkingDays = workingDates.filter(
          (date) => presentDates.has(date)
        ).length;

        const approvedLeaveDays = workingDates.filter(
          (date) => salesmanApprovedLeaveDates.has(date)
        ).length;

        const absentDays = workingDates.filter(
          (date) =>
            !presentDates.has(date) &&
            !salesmanApprovedLeaveDates.has(date)
        ).length;

        const pendingApplications = salesmanLeaves.filter(
          (leave) => leave.status === 'pending'
        ).length;

        return {
          ...salesman,
          present: presentWorkingDays,
          absent: absentDays,
          approvedLeaves: approvedLeaveDays,
          pendingApplications,
          totalRecords: salesmanAttendance.length,
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));

    return {
      report,
      workingDays: workingDateSet.size,
      attendanceCount: monthAttendance.length,
    };
  }, [attendance, leaves, salesmen, selectedMonth]);

  function exportMonthlyReport() {
    const rows = [
      [
        'Salesman Name',
        'Month',
        'Working Days',
        'Present Days',
        'Absent Days',
        'Approved Leave Days',
        'Pending Leave Applications',
        'Attendance Records',
      ],
      ...monthlyReport.report.map((item) => [
        item.name,
        selectedMonth,
        monthlyReport.workingDays,
        item.present,
        item.absent,
        item.approvedLeaves,
        item.pendingApplications,
        item.totalRecords,
      ]),
    ];

    downloadCSV(
      rows,
      `Attendance-Report-${selectedMonth}.csv`
    );
  }

  if (loading) {
    return (
      <div className="text-center py-5">
        <div className="spinner-border text-success" />
        <p className="mt-3">
          Attendance aur leaves load ho rahi hain...
        </p>
      </div>
    );
  }

  return (
    <div className="container-fluid">

      <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-4">
        <div>
          <h3 className="fw-bold mb-1">
            Attendance & Leave Management
          </h3>

          <p className="text-muted mb-0">
            Salesmen ki attendance aur leave applications manage karein.
          </p>
        </div>

        <button
          className="btn btn-outline-success"
          onClick={() => window.location.reload()}
        >
          <RefreshCw size={16} className="me-1" />
          Refresh
        </button>
      </div>

      {error && (
        <div className="alert alert-danger">
          {error}
        </div>
      )}

      {/* SUMMARY */}

      <div className="row g-3 mb-4">

        <div className="col-md-4">
          <div className="card border-0 shadow-sm h-100">
            <div className="card-body">
              <div className="text-muted">
                Total Attendance Records
              </div>
              <h2 className="fw-bold text-success mb-0">
                {attendance.length}
              </h2>
            </div>
          </div>
        </div>

        <div className="col-md-4">
          <div className="card border-0 shadow-sm h-100">
            <div className="card-body">
              <div className="text-muted">
                Total Leave Applications
              </div>
              <h2 className="fw-bold mb-0">
                {leaves.length}
              </h2>
            </div>
          </div>
        </div>

        <div className="col-md-4">
          <div className="card border-0 shadow-sm h-100">
            <div className="card-body">
              <div className="text-muted">
                Pending Leave Applications
              </div>
              <h2 className="fw-bold text-warning mb-0">
                {pendingLeaves.length}
              </h2>
            </div>
          </div>
        </div>

      </div>

      {/* MONTHLY REPORT */}

      <section className="card border-0 shadow-sm mb-4">

        <div className="card-header bg-white py-3">
          <div className="d-flex justify-content-between align-items-center flex-wrap gap-2">

            <h5 className="fw-bold mb-0">
              <FileSpreadsheet size={20} className="me-2" />
              Monthly Attendance Report
            </h5>

            <button
              className="btn btn-success btn-sm"
              onClick={exportMonthlyReport}
              disabled={monthlyReport.report.length === 0}
            >
              <Download size={16} className="me-1" />
              Download Excel Report
            </button>

          </div>
        </div>

        <div className="card-body">

          <div className="row align-items-end g-3 mb-4">

            <div className="col-md-4">
              <label className="form-label fw-semibold">
                Select Month
              </label>

              <input
                type="month"
                className="form-control"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                max={getCurrentMonth()}
              />
            </div>

            <div className="col-md-8">
              <div className="alert alert-info mb-0">
                Sunday weekly off hai. Approved leaves absent count mein shamil nahi hongi.
              </div>
            </div>

          </div>

          <div className="row g-3 mb-4">

            <div className="col-md-3">
              <div className="p-3 rounded bg-light">
                <small className="text-muted">
                  Working Days
                </small>
                <h3 className="fw-bold mb-0">
                  {monthlyReport.workingDays}
                </h3>
              </div>
            </div>

            <div className="col-md-3">
              <div className="p-3 rounded bg-light">
                <small className="text-muted">
                  Salesmen
                </small>
                <h3 className="fw-bold mb-0">
                  {monthlyReport.report.length}
                </h3>
              </div>
            </div>

            <div className="col-md-3">
              <div className="p-3 rounded bg-light">
                <small className="text-muted">
                  Attendance Records
                </small>
                <h3 className="fw-bold text-success mb-0">
                  {monthlyReport.attendanceCount}
                </h3>
              </div>
            </div>

            <div className="col-md-3">
              <div className="p-3 rounded bg-light">
                <small className="text-muted">
                  Pending Leaves
                </small>
                <h3 className="fw-bold text-warning mb-0">
                  {pendingLeaves.length}
                </h3>
              </div>
            </div>

          </div>

          {monthlyReport.report.length === 0 ? (
            <p className="text-muted mb-0">
              Is month ke liye koi salesman record nahi mila.
            </p>
          ) : (
            <div className="table-responsive">

              <table className="table table-bordered table-hover align-middle">

                <thead className="table-light">
                  <tr>
                    <th>Salesman</th>
                    <th>Working Days</th>
                    <th>Present</th>
                    <th>Absent</th>
                    <th>Approved Leaves</th>
                    <th>Pending Applications</th>
                  </tr>
                </thead>

                <tbody>
                  {monthlyReport.report.map((item) => (

                    <tr key={item.id}>

                      <td className="fw-semibold">
                        {item.name}
                      </td>

                      <td>{monthlyReport.workingDays}</td>

                      <td>
                        <span className="badge bg-success">
                          {item.present}
                        </span>
                      </td>

                      <td>
                        <span className="badge bg-danger">
                          {item.absent}
                        </span>
                      </td>

                      <td>
                        <span className="badge bg-primary">
                          {item.approvedLeaves}
                        </span>
                      </td>

                      <td>
                        <span className="badge bg-warning text-dark">
                          {item.pendingApplications}
                        </span>
                      </td>

                    </tr>

                  ))}
                </tbody>

              </table>

            </div>
          )}

          <p className="text-muted small mt-3 mb-0">
            Note: Current month mein absent days kal tak calculate hote hain. Aaj ka din absent nahi hoga, kyun ke salesman abhi Check In kar sakta hai. Download button Excel-compatible CSV file banata hai.
          </p>

        </div>
      </section>

      {/* LEAVE APPLICATIONS */}

      <section className="card border-0 shadow-sm mb-4">

        <div className="card-header bg-white py-3">
          <h5 className="fw-bold mb-0">
            <CalendarDays size={19} className="me-2" />
            Leave Applications
          </h5>
        </div>

        <div className="card-body">

          {leaves.length === 0 ? (
            <p className="text-muted mb-0">
              Abhi koi leave application nahi aayi.
            </p>
          ) : (
            <div className="table-responsive">

              <table className="table table-hover align-middle">

                <thead>
                  <tr>
                    <th>Salesman</th>
                    <th>Start Date</th>
                    <th>End Date</th>
                    <th>Reason</th>
                    <th>Status</th>
                    <th>Applied On</th>
                    <th>Action</th>
                  </tr>
                </thead>

                <tbody>
                  {leaves.map((leave) => (

                    <tr key={leave.id}>

                      <td className="fw-semibold">
                        {leave.salesmanName || 'Unknown'}
                      </td>

                      <td>{leave.startDate}</td>

                      <td>{leave.endDate}</td>

                      <td>{leave.reason}</td>

                      <td>
                        <span
                          className={`badge ${
                            leave.status === 'approved'
                              ? 'bg-success'
                              : leave.status === 'rejected'
                                ? 'bg-danger'
                                : 'bg-warning text-dark'
                          }`}
                        >
                          {leave.status || 'pending'}
                        </span>
                      </td>

                      <td>
                        {formatTime(leave.createdAt)}
                      </td>

                      <td>
                        {leave.status === 'pending' ? (
                          <div className="d-flex gap-2">

                            <button
                              className="btn btn-success btn-sm"
                              disabled={processingId === leave.id}
                              onClick={() =>
                                handleLeaveDecision(leave, 'approved')
                              }
                            >
                              <CheckCircle size={15} className="me-1" />
                              Approve
                            </button>

                            <button
                              className="btn btn-danger btn-sm"
                              disabled={processingId === leave.id}
                              onClick={() =>
                                handleLeaveDecision(leave, 'rejected')
                              }
                            >
                              <XCircle size={15} className="me-1" />
                              Reject
                            </button>

                          </div>
                        ) : (
                          <span className="text-muted">
                            Reviewed
                          </span>
                        )}
                      </td>

                    </tr>

                  ))}
                </tbody>

              </table>

            </div>
          )}

        </div>
      </section>

      {/* ATTENDANCE HISTORY */}

      <section className="card border-0 shadow-sm">

        <div className="card-header bg-white py-3">
          <h5 className="fw-bold mb-0">
            <Clock size={19} className="me-2" />
            Salesmen Attendance History
          </h5>
        </div>

        <div className="card-body">

          {attendance.length === 0 ? (
            <p className="text-muted mb-0">
              Abhi attendance record available nahi hai.
            </p>
          ) : (
            <div className="table-responsive">

              <table className="table table-hover align-middle">

                <thead>
                  <tr>
                    <th>Salesman</th>
                    <th>Date</th>
                    <th>Check In</th>
                    <th>Check In Location</th>
                    <th>Check Out</th>
                    <th>Check Out Location</th>
                    <th>Status</th>
                  </tr>
                </thead>

                <tbody>
                  {attendance.map((record) => (

                    <tr key={record.id}>

                      <td className="fw-semibold">
                        {record.salesmanName || 'Unknown'}
                      </td>

                      <td>{record.date || '-'}</td>

                      <td>
                        {formatTime(record.checkInAt)}
                      </td>

                      <td>
                        <LocationLink
                          location={record.checkInLocation}
                        />
                      </td>

                      <td>
                        {formatTime(record.checkOutAt)}
                      </td>

                      <td>
                        <LocationLink
                          location={record.checkOutLocation}
                        />
                      </td>

                      <td>
                        {record.checkOutAt ? (
                          <span className="badge bg-success">
                            Completed
                          </span>
                        ) : (
                          <span className="badge bg-warning text-dark">
                            Checked In
                          </span>
                        )}
                      </td>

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

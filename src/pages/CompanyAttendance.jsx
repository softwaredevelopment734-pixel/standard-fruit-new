import { useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  onSnapshot,
  updateDoc,
  serverTimestamp,
} from 'firebase/firestore';
import {
  MapContainer,
  TileLayer,
  CircleMarker,
  Popup,
  useMap,
} from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import 'bootstrap/dist/css/bootstrap.min.css';
import { db } from '../services/firebase';

function toDate(value) {
  if (!value) return null;
  const date = typeof value.toDate === 'function'
    ? value.toDate()
    : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function formatTime(value) {
  const date = toDate(value);
  return date ? date.toLocaleString('en-PK') : '—';
}

function currentMonth() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function getPosition(record) {
  const location = record?.location;
  if (location?.latitude == null || location?.longitude == null) return null;
  const lat = Number(location.latitude);
  const lng = Number(location.longitude);
  return Number.isFinite(lat) && Number.isFinite(lng)
    && Math.abs(lat) <= 90 && Math.abs(lng) <= 180
    ? [lat, lng]
    : null;
}

function FollowLocation({ lat, lng }) {
  const map = useMap();
  useEffect(() => {
    map.setView([lat, lng], map.getZoom(), { animate: true });
  }, [map, lat, lng]);
  return null;
}

function SalesmanMap({ live, name }) {
  const position = getPosition(live);
  if (!position) {
    return <p className="text-secondary">Abhi current location nahi aayi.</p>;
  }

  return (
    <MapContainer
      key={live.id}
      center={position}
      zoom={16}
      style={{ height: 400, width: '100%', borderRadius: 12 }}
    >
      <TileLayer
        attribution='&copy; OpenStreetMap contributors'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <FollowLocation lat={position[0]} lng={position[1]} />
      <CircleMarker
        center={position}
        radius={10}
        pathOptions={{ color: '#fff', fillColor: '#dc2626', fillOpacity: 1 }}
      >
        <Popup>
          {name}<br />
          Updated: {formatTime(live.updatedAt)}
        </Popup>
      </CircleMarker>
    </MapContainer>
  );
}

function useCollection(name) {
  const [rows, setRows] = useState([]);
  const [error, setError] = useState('');
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    return onSnapshot(
      collection(db, name),
      { includeMetadataChanges: true },
      snapshot => {
        // Live map ke liye server se confirmed data ka intezar karo.
        if (snapshot.metadata.fromCache) {
          setLoaded(false);
          setRows([]);
          return;
        }
        setRows(snapshot.docs.map(item => ({
          ...item.data(),
          id: item.id,
        })));
        setError('');
        setLoaded(true);
      },
      err => {
        setRows([]);
        setLoaded(false);
        setError(`${name}: ${err.message}`);
      }
    );
  }, [name]);

  return { rows, error, loaded };
}

function salesmanId(record) {
  return record?.salesmanId || record?.userId || '';
}

function csvCell(value) {
  const text = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

export default function CompanyAttendance() {
  const attendance = useCollection('attendance');
  const live = useCollection('liveAttendance');
  const salesmen = useCollection('salesmen');
  const leaves = useCollection('leaveRequests');
  const [selectedId, setSelectedId] = useState('');
  const [month, setMonth] = useState(currentMonth);
  const [actionError, setActionError] = useState('');

  const active = useMemo(() => {
    if (!attendance.loaded) return [];
    return attendance.rows.filter(r => r.checkInAt && !r.checkOutAt);
  }, [attendance.rows, attendance.loaded]);

  const selected = active.find(r => r.id === selectedId) || null;

  const liveRecord = selected && live.loaded
    ? live.rows.find(r =>
      (r.id === selected.id || r.attendanceId === selected.id)
      && salesmanId(r) === salesmanId(selected)
    ) || null
    : null;

  function nameOf(record) {
    if (!record) return 'Salesman';
    const id = salesmanId(record);
    const person = salesmen.rows.find(s => s.id === id || s.uid === id);
    return record.salesmanName || person?.name || person?.fullName || 'Salesman';
  }

  const monthly = attendance.rows.filter(r => {
    const date = toDate(r.checkInAt);
    if (!date) return false;
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
    return key === month;
  });

  async function reviewLeave(id, status) {
    setActionError('');
    try {
      await updateDoc(doc(db, 'leaveRequests', id), {
        status,
        reviewedAt: serverTimestamp(),
      });
    } catch (err) {
      setActionError(err.message);
    }
  }

  function exportCSV() {
    const rows = [
      ['Salesman', 'Date', 'Check in', 'Check out'],
      ...monthly.map(r => [
        nameOf(r), r.date, formatTime(r.checkInAt), formatTime(r.checkOutAt),
      ]),
    ];
    const blob = new Blob(
      [rows.map(row => row.map(csvCell).join(',')).join('\n')],
      { type: 'text/csv;charset=utf-8' }
    );
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `attendance-${month}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  const panel = {
    background: '#fff',
    color: '#172b25',
    border: '1px solid #dce5df',
    borderRadius: 14,
    padding: 18,
    marginBottom: 18,
  };

  return (
    <main style={{ padding: 16, background: '#f2f6f3', minHeight: '100vh' }}>
      <h2>Company Attendance</h2>

      {[attendance.error, live.error, salesmen.error, leaves.error, actionError]
        .filter(Boolean).map((error, i) => (
          <p key={i} style={{ color: '#b91c1c' }}>{error}</p>
        ))}

      <section style={panel}>
        <h3>Live Salesman Tracking</h3>
        <p className="text-secondary">Duty par salesman: {active.length}</p>

        {!attendance.loaded ? (
          <p>Attendance server se load ho rahi hai...</p>
        ) : active.length === 0 ? (
          <p>Abhi koi salesman duty par nahi hai.</p>
        ) : (
          <>
            <div className="mx-auto mb-3" style={{ maxWidth: 420 }}>
              <label htmlFor="salesman-select" className="form-label fw-bold">
                Salesman select karo
              </label>
              <select
                id="salesman-select"
                className="form-select"
                value={selected?.id || ''}
                onChange={e => setSelectedId(e.target.value)}
              >
                <option value="">Select salesman</option>
                {active.map(r => (
                  <option key={r.id} value={r.id}>{nameOf(r)}</option>
                ))}
              </select>
            </div>

            {!selected ? (
              <p className="text-secondary">Map dekhne ke liye salesman select karo.</p>
            ) : (
              <>
                <h5>{nameOf(selected)}</h5>
                <p>Check in: {formatTime(selected.checkInAt)}</p>
                {!live.loaded ? (
                  <p>Live location server se load ho rahi hai...</p>
                ) : liveRecord ? (
                  <>
                    <SalesmanMap live={liveRecord} name={nameOf(selected)} />
                    <p className="mt-2 mb-0">
                      Last update: {formatTime(liveRecord.updatedAt)}
                    </p>
                  </>
                ) : (
                  <p className="text-secondary">Abhi current location nahi aayi.</p>
                )}
              </>
            )}
          </>
        )}
      </section>

      <section style={panel}>
        <h3>Leave Requests</h3>
        {leaves.rows.length === 0 && <p>Koi leave request nahi hai.</p>}
        {leaves.rows.map(r => (
          <div key={r.id} style={{ borderBottom: '1px solid #ddd', padding: '12px 0' }}>
            <strong>{nameOf(r)}</strong>
            <p>{r.reason || '—'} · {r.status || 'pending'}</p>
            {(!r.status || r.status === 'pending') && (
              <div className="d-flex gap-2">
                <button className="btn btn-success" onClick={() => reviewLeave(r.id, 'approved')}>
                  Approve
                </button>
                <button className="btn btn-outline-danger" onClick={() => reviewLeave(r.id, 'rejected')}>
                  Reject
                </button>
              </div>
            )}
          </div>
        ))}
      </section>

      <section style={panel}>
        <h3>Attendance Report</h3>
        <div className="d-flex gap-2 flex-wrap my-3">
          <input
            type="month"
            className="form-control"
            style={{ width: 'auto' }}
            value={month}
            onChange={e => setMonth(e.target.value)}
          />
          <button className="btn btn-success" onClick={exportCSV}>Download CSV</button>
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table className="table">
            <thead>
              <tr><th>Salesman</th><th>Date</th><th>Check in</th><th>Check out</th></tr>
            </thead>
            <tbody>
              {monthly.map(r => (
                <tr key={r.id}>
                  <td>{nameOf(r)}</td>
                  <td>{r.date || '—'}</td>
                  <td>{formatTime(r.checkInAt)}</td>
                  <td>{r.checkOutAt ? formatTime(r.checkOutAt) : 'On duty'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {monthly.length === 0 && <p>Is month ki attendance nahi hai.</p>}
        </div>
      </section>
    </main>
  );
}
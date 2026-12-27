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
    return <p>Abhi live location nahi aayi.</p>;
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

  useEffect(() => {
    return onSnapshot(
      collection(db, name),
      (snapshot) => {
        setRows(snapshot.docs.map((item) => ({
          ...item.data(),
          id: item.id,
        })));
        setError('');
      },
      (err) => setError(`${name}: ${err.message}`),
    );
  }, [name]);

  return { rows, error };
}

function salesmanId(record) {
  return record.salesmanId || record.userId || '';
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
  const [month, setMonth] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  });
  const [actionError, setActionError] = useState('');

  const active = useMemo(
    () => attendance.rows.filter((r) => r.checkInAt && !r.checkOutAt),
    [attendance.rows],
  );

  const selected = active.find((r) => r.id === selectedId) || active[0];
  const liveRecord = selected
    ? live.rows.find((r) => r.id === selected.id)
      || live.rows.find((r) => r.attendanceId === selected.id)
    : null;

  function nameOf(record) {
    if (!record) return 'Salesman';
    const person = salesmen.rows.find(
      (s) => s.id === salesmanId(record) || s.uid === salesmanId(record),
    );
    return record.salesmanName || person?.name || person?.fullName || 'Salesman';
  }

  const monthly = attendance.rows.filter((r) => {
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
      ['Salesman', 'Check in', 'Check out'],
      ...monthly.map((r) => [
        nameOf(r), formatTime(r.checkInAt), formatTime(r.checkOutAt),
      ]),
    ];
    const blob = new Blob(
      [rows.map((row) => row.map(csvCell).join(',')).join('\n')],
      { type: 'text/csv;charset=utf-8' },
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

  const history = Array.isArray(liveRecord?.history) ? liveRecord.history : [];

  return (
    <main style={{ padding: 16, background: '#f2f6f3', minHeight: '100vh' }}>
      <h2>Company Attendance</h2>

      {[attendance.error, live.error, salesmen.error, leaves.error, actionError]
        .filter(Boolean).map((error, i) => (
          <p key={i} style={{ color: '#b91c1c' }}>{error}</p>
        ))}

      <section style={panel}>
        <h3>Live Salesman Tracking</h3>
        {active.length === 0 ? (
          <p>Abhi koi salesman duty par nahi hai.</p>
        ) : (
          <>
            <label htmlFor="salesman-select">Salesman select karo</label>
            <select
              id="salesman-select"
              className="form-select my-2"
              value={selected?.id || ''}
              onChange={(e) => setSelectedId(e.target.value)}
            >
              {active.map((r) => (
                <option key={r.id} value={r.id}>{nameOf(r)}</option>
              ))}
            </select>
            <p>Check in: {formatTime(selected?.checkInAt)}</p>
            <SalesmanMap live={liveRecord} name={nameOf(selected)} />
            <p style={{ marginTop: 10 }}>
              Last update: {formatTime(liveRecord?.updatedAt)}
            </p>
            <h4>Location history</h4>
            {history.length === 0 ? <p>Abhi history nahi hai.</p> : (
              <div style={{ overflowX: 'auto' }}>
                <table className="table">
                  <thead>
                    <tr><th>Time</th><th>Latitude</th><th>Longitude</th></tr>
                  </thead>
                  <tbody>
                    {[...history].reverse().map((entry, i) => (
                      <tr key={i}>
                        <td>{formatTime(entry.updatedAt || entry.timestamp || entry.time)}</td>
                        <td>{entry.latitude ?? entry.location?.latitude ?? '—'}</td>
                        <td>{entry.longitude ?? entry.location?.longitude ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </section>

      <section style={panel}>
        <h3>Leave Requests</h3>
        {leaves.rows.length === 0 && <p>Koi leave request nahi hai.</p>}
        {leaves.rows.map((r) => (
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
            onChange={(e) => setMonth(e.target.value)}
          />
          <button className="btn btn-success" onClick={exportCSV}>Download CSV</button>
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table className="table">
            <thead>
              <tr><th>Salesman</th><th>Check in</th><th>Check out</th></tr>
            </thead>
            <tbody>
              {monthly.map((r) => (
                <tr key={r.id}>
                  <td>{nameOf(r)}</td>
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
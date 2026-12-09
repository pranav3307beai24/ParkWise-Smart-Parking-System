import { useCallback, useEffect, useState } from 'react';
import { api } from '../services/api';
import { useToast } from '../context/ToastContext';
import {
  formatDateTime,
  formatDuration,
  formatPaise,
  formatRemainingTime,
} from '../utils/format';

export default function HistoryPage() {
  const { showToast } = useToast();

  const [status, setStatus] = useState('all');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('newest');
  const [page, setPage] = useState(1);
  const limit = 10;

  const [bookings, setBookings] = useState([]);
  const [counts, setCounts] = useState({ total: 0, active: 0, completed: 0, cancelled: 0 });
  const [total, setTotal] = useState(0);
  const [serverOffsetMs, setServerOffsetMs] = useState(0);
  const [nowTick, setNowTick] = useState(Date.now());
  const [loading, setLoading] = useState(true);
  const [cancellingId, setCancellingId] = useState(null);

  const loadHistory = useCallback(async () => {
    try {
      const res = await api.bookings.getMine({
        status: status === 'all' ? undefined : status,
        search,
        sort,
        page,
        limit,
      });
      if (res?.success) {
        if (res.serverTime) {
          setServerOffsetMs(new Date(res.serverTime).getTime() - Date.now());
        }
        setBookings(res.bookings || []);
        setTotal(res.total || 0);
        setCounts(res.counts || { total: 0, active: 0, completed: 0, cancelled: 0 });
      }
    } catch (err) {
      showToast(err?.message || 'Failed to load booking history.', 'error');
    } finally {
      setLoading(false);
    }
  }, [status, search, sort, page, showToast]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setLoading(true);
      loadHistory();
    }, 200);
    return () => clearTimeout(timer);
  }, [loadHistory]);

  useEffect(() => {
    const id = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const handleCancel = async (bookingId) => {
    setCancellingId(bookingId);
    try {
      await api.bookings.cancel(bookingId);
      showToast('Booking cancelled.', 'success');
      loadHistory();
    } catch (err) {
      showToast(err?.message || 'Failed to cancel booking.', 'error');
    } finally {
      setCancellingId(null);
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / limit));

  return (
    <div>
      <div className="section-header">
        <div>
          <h1>Booking History</h1>
          <p className="muted">Search, filter, sort, and manage all past and active bookings.</p>
        </div>
      </div>

      <div className="tabs">
        {[
          { key: 'all', label: `All (${counts.total})` },
          { key: 'active', label: `Active (${counts.active})` },
          { key: 'completed', label: `Completed (${counts.completed})` },
          { key: 'cancelled', label: `Cancelled (${counts.cancelled})` },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            className={`tab-btn ${status === tab.key ? 'tab-btn--active' : ''}`}
            onClick={() => {
              setStatus(tab.key);
              setPage(1);
            }}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="form-row-2" style={{ marginBottom: '1.25rem' }}>
        <input
          type="search"
          className="input"
          placeholder="Search by location, slot code, or vehicle number…"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
        />
        <select
          className="select"
          value={sort}
          onChange={(e) => {
            setSort(e.target.value);
            setPage(1);
          }}
        >
          <option value="newest">Newest First</option>
          <option value="oldest">Oldest First</option>
          <option value="cost-high">Highest Cost</option>
          <option value="cost-low">Lowest Cost</option>
          <option value="duration-high">Longest Duration</option>
        </select>
      </div>

      {loading ? (
        <div className="loading-gate">
          <div className="spinner" />
          <p className="muted">Loading history…</p>
        </div>
      ) : bookings.length === 0 ? (
        <div className="glass-card" style={{ textAlign: 'center' }}>
          <p className="muted">No booking records match your filters.</p>
        </div>
      ) : (
        <div style={{ display: 'grid', gap: '1rem' }}>
          {bookings.map((b) => {
            const isActive = b.status === 'active';
            const diffMs = Math.max(0, new Date(b.endTime).getTime() - (nowTick + serverOffsetMs));
            return (
              <article key={b.id} className="glass-card">
                <div className="location-card-top">
                  <div>
                    <h3>
                      {b.locationName} — Slot {b.slotCode}
                    </h3>
                    <p className="muted" style={{ fontSize: '0.88rem' }}>
                      {b.vehicle?.registrationNumber} ({b.vehicle?.type?.toUpperCase()}) •{' '}
                      {formatDuration(b.durationHours)} • {formatPaise(b.totalPaise)}
                    </p>
                  </div>
                  <span className={`badge badge--${b.status}`}>{b.status}</span>
                </div>

                {isActive && (
                  <p style={{ color: '#6ee7b7', fontWeight: 700, marginBottom: '0.35rem' }}>
                    {formatRemainingTime(diffMs)}
                  </p>
                )}

                <p className="muted" style={{ fontSize: '0.83rem' }}>
                  {formatDateTime(b.startTime)} &rarr; {formatDateTime(b.endTime)}
                </p>

                {isActive && (
                  <div style={{ marginTop: '0.75rem' }}>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      disabled={cancellingId === b.id}
                      onClick={() => handleCancel(b.id)}
                    >
                      {cancellingId === b.id ? 'Cancelling…' : 'Cancel Booking'}
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {totalPages > 1 && (
        <div className="pagination">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
          >
            Previous
          </button>
          <span className="muted">
            Page {page} of {totalPages}
          </span>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => p + 1)}
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}

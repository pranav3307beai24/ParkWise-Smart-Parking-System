import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import {
  formatDateTime,
  formatDuration,
  formatPaise,
  formatRemainingTime,
  normalizeVehicleNumber,
} from '../utils/format';

export default function DashboardPage() {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [counts, setCounts] = useState({ total: 0, active: 0, completed: 0, cancelled: 0 });
  const [activeBookings, setActiveBookings] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [serverOffsetMs, setServerOffsetMs] = useState(0);
  const [nowTick, setNowTick] = useState(Date.now());
  const [loading, setLoading] = useState(true);
  const [cancellingId, setCancellingId] = useState(null);

  // Saved vehicle modal state
  const [vehicleModalOpen, setVehicleModalOpen] = useState(false);
  const [editingVehicle, setEditingVehicle] = useState(null);
  const [vehicleForm, setVehicleForm] = useState({ label: '', registrationNumber: '', type: 'car' });
  const [vehicleSaving, setVehicleSaving] = useState(false);

  const loadDashboard = useCallback(async () => {
    try {
      const [bookingsRes, vehiclesRes] = await Promise.all([
        api.bookings.getMine({ status: 'active', limit: 20 }),
        api.vehicles.getMine(),
      ]);

      if (bookingsRes?.success) {
        if (bookingsRes.serverTime) {
          setServerOffsetMs(new Date(bookingsRes.serverTime).getTime() - Date.now());
        }
        setCounts(bookingsRes.counts || { total: 0, active: 0, completed: 0, cancelled: 0 });
        setActiveBookings(bookingsRes.bookings || []);
      }
      if (vehiclesRes?.success) {
        setVehicles(vehiclesRes.vehicles || []);
      }
    } catch (err) {
      showToast(err?.message || 'Failed to refresh dashboard.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  // 1-second countdown ticker
  useEffect(() => {
    const id = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  // 30-second background poll
  useEffect(() => {
    const id = setInterval(() => {
      if (!document.hidden) loadDashboard();
    }, 30000);
    return () => clearInterval(id);
  }, [loadDashboard]);

  const handleCancelBooking = async (bookingId) => {
    setCancellingId(bookingId);
    try {
      const res = await api.bookings.cancel(bookingId);
      if (res?.success) {
        showToast('Booking cancelled and slot released.', 'success');
        await loadDashboard();
      }
    } catch (err) {
      showToast(err?.message || 'Could not cancel booking.', 'error');
    } finally {
      setCancellingId(null);
    }
  };

  const openAddVehicle = () => {
    setEditingVehicle(null);
    setVehicleForm({ label: '', registrationNumber: '', type: 'car' });
    setVehicleModalOpen(true);
  };

  const openEditVehicle = (v) => {
    setEditingVehicle(v);
    setVehicleForm({
      label: v.label || '',
      registrationNumber: v.registrationNumber || '',
      type: v.type || 'car',
    });
    setVehicleModalOpen(true);
  };

  const handleSaveVehicle = async (e) => {
    e.preventDefault();
    const reg = normalizeVehicleNumber(vehicleForm.registrationNumber);
    if (reg.length < 2 || reg.length > 20) {
      showToast('Registration number must be 2 to 20 characters.', 'error');
      return;
    }

    setVehicleSaving(true);
    try {
      const payload = {
        label: vehicleForm.label.trim(),
        registrationNumber: reg,
        type: vehicleForm.type,
      };
      if (editingVehicle) {
        await api.vehicles.update(editingVehicle.id, payload);
        showToast('Vehicle updated.', 'success');
      } else {
        await api.vehicles.create(payload);
        showToast('Vehicle saved.', 'success');
      }
      setVehicleModalOpen(false);
      loadDashboard();
    } catch (err) {
      showToast(err?.message || 'Failed to save vehicle.', 'error');
    } finally {
      setVehicleSaving(false);
    }
  };

  const handleDeleteVehicle = async (vehicleId) => {
    try {
      await api.vehicles.remove(vehicleId);
      showToast('Saved vehicle deleted.', 'info');
      loadDashboard();
    } catch (err) {
      showToast(err?.message || 'Failed to delete vehicle.', 'error');
    }
  };

  if (loading) {
    return (
      <div className="loading-gate">
        <div className="spinner" />
        <p className="muted">Loading your dashboard…</p>
      </div>
    );
  }

  return (
    <div>
      <div className="section-header">
        <div>
          <h1>Welcome, {user?.name || 'Driver'}</h1>
          <p className="muted">Monitor active reservations, countdown timers, and saved vehicles.</p>
        </div>
        <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
          <Link to="/locations" className="btn btn-primary">
            Book New Slot
          </Link>
          <Link to="/history" className="btn btn-secondary">
            View Full History
          </Link>
        </div>
      </div>

      <div className="stats-grid" style={{ marginBottom: '2rem', marginTop: 0 }}>
        <div className="stat-card">
          <div className="stat-value">{counts.active}</div>
          <div className="stat-label">Active Bookings</div>
        </div>
        <div className="stat-card">
          <div className="stat-value">{counts.completed}</div>
          <div className="stat-label">Completed</div>
        </div>
        <div className="stat-card">
          <div className="stat-value">{counts.cancelled}</div>
          <div className="stat-label">Cancelled</div>
        </div>
        <div className="stat-card">
          <div className="stat-value">{counts.total}</div>
          <div className="stat-label">All-Time Bookings</div>
        </div>
      </div>

      <div className="locations-layout">
        <section className="glass-card">
          <div className="section-header" style={{ marginBottom: '1rem' }}>
            <h2>Active Bookings ({activeBookings.length})</h2>
            <button type="button" className="btn btn-secondary btn-sm" onClick={loadDashboard}>
              Refresh
            </button>
          </div>

          {activeBookings.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '1.5rem 0' }}>
              <p className="muted">You have no active parking reservations right now.</p>
              <Link to="/locations" className="btn btn-primary btn-sm" style={{ marginTop: '0.9rem' }}>
                Find Parking
              </Link>
            </div>
          ) : (
            <div style={{ display: 'grid', gap: '1rem' }}>
              {activeBookings.map((b) => {
                const diffMs = Math.max(0, new Date(b.endTime).getTime() - (nowTick + serverOffsetMs));
                return (
                  <article key={b.id} className="location-card">
                    <div className="location-card-top">
                      <div>
                        <h3>
                          {b.locationName} — Slot {b.slotCode}
                        </h3>
                        <p className="muted" style={{ fontSize: '0.86rem' }}>
                          {b.vehicle?.registrationNumber} ({b.vehicle?.type?.toUpperCase()}) •{' '}
                          {formatDuration(b.durationHours)} • {formatPaise(b.totalPaise)}
                        </p>
                      </div>
                      <span className="badge badge--active">Active</span>
                    </div>

                    <p style={{ color: '#6ee7b7', fontWeight: 700, margin: '0.4rem 0' }}>
                      {formatRemainingTime(diffMs)}
                    </p>
                    <p className="muted" style={{ fontSize: '0.82rem' }}>
                      Started: {formatDateTime(b.startTime)} • Ends: {formatDateTime(b.endTime)}
                    </p>

                    <div style={{ marginTop: '0.8rem' }}>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        disabled={cancellingId === b.id}
                        onClick={() => handleCancelBooking(b.id)}
                      >
                        {cancellingId === b.id ? 'Cancelling…' : 'Cancel Booking'}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        <section className="glass-card">
          <div className="section-header" style={{ marginBottom: '1rem' }}>
            <h2>Saved Vehicles ({vehicles.length})</h2>
            <button type="button" className="btn btn-primary btn-sm" onClick={openAddVehicle}>
              + Add Vehicle
            </button>
          </div>

          {vehicles.length === 0 ? (
            <p className="muted">Save your vehicles here for instant autofill during booking.</p>
          ) : (
            <div style={{ display: 'grid', gap: '0.8rem' }}>
              {vehicles.map((v) => (
                <div key={v.id} className="location-card">
                  <div className="location-card-top" style={{ marginBottom: '0.35rem' }}>
                    <div>
                      <strong>{v.label || v.registrationNumber}</strong>
                      <p className="muted" style={{ fontSize: '0.86rem' }}>
                        {v.registrationNumber}
                      </p>
                    </div>
                    <span className="badge badge--primary">{v.type}</span>
                  </div>
                  <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.5rem' }}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => openEditVehicle(v)}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      onClick={() => handleDeleteVehicle(v.id)}
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {vehicleModalOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Vehicle form">
          <div className="modal-panel">
            <div className="modal-header">
              <h3>{editingVehicle ? 'Edit Saved Vehicle' : 'Add Saved Vehicle'}</h3>
              <button
                type="button"
                className="toast-close"
                onClick={() => setVehicleModalOpen(false)}
                aria-label="Close modal"
              >
                ×
              </button>
            </div>

            <form className="form-grid" onSubmit={handleSaveVehicle}>
              <div className="form-group">
                <label htmlFor="veh-label">Label (optional)</label>
                <input
                  id="veh-label"
                  type="text"
                  className="input"
                  placeholder="e.g. Daily Commute"
                  value={vehicleForm.label}
                  onChange={(e) => setVehicleForm((f) => ({ ...f, label: e.target.value }))}
                />
              </div>

              <div className="form-group">
                <label htmlFor="veh-reg">Registration Number</label>
                <input
                  id="veh-reg"
                  type="text"
                  className="input"
                  placeholder="MH12AB1234"
                  value={vehicleForm.registrationNumber}
                  onChange={(e) =>
                    setVehicleForm((f) => ({ ...f, registrationNumber: e.target.value }))
                  }
                  required
                />
              </div>

              <div className="form-group">
                <label htmlFor="veh-type">Vehicle Type</label>
                <select
                  id="veh-type"
                  className="select"
                  value={vehicleForm.type}
                  onChange={(e) => setVehicleForm((f) => ({ ...f, type: e.target.value }))}
                >
                  <option value="car">Car</option>
                  <option value="bike">Bike</option>
                  <option value="ev">EV</option>
                </select>
              </div>

              <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setVehicleModalOpen(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={vehicleSaving}>
                  {vehicleSaving ? 'Saving…' : 'Save Vehicle'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

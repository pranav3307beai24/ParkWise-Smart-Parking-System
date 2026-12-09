import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import {
  VEHICLE_LABELS,
  formatPaise,
  generateUUIDv4,
  normalizeVehicleNumber,
} from '../utils/format';

import BookingTimeFields from '../components/BookingTimeFields';
import {
  bookingFailure,
  estimateBookingPaise,
  fetchBookingAvailability,
  formatBookingTime,
  getBookingWindow,
} from '../utils/bookingSchedule';

const EMPTY_AVAILABILITY = { slots: [], recommendations: [], locationStatus: undefined };

export default function BookingPage() {
  const { locationId: paramId } = useParams();
  const [searchParams] = useSearchParams();
  const locationId = paramId || searchParams.get('locationId') || '';

  const { isAuthenticated, user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [location, setLocation] = useState(null);
  const [availability, setAvailability] = useState(null);
  const [availabilityError, setAvailabilityError] = useState(null);
  const [refresh, setRefresh] = useState(0);
  const [savedVehicles, setSavedVehicles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Filters
  const [vehicleFilter, setVehicleFilter] = useState('all');
  const [zoneFilter, setZoneFilter] = useState('all');
  const [onlyAvailable, setOnlyAvailable] = useState(false);

  // Booking form state
  const [selectedSlot, setSelectedSlot] = useState(null);
  const [selectedSavedVehicleId, setSelectedSavedVehicleId] = useState('manual');
  const [vehicleNumber, setVehicleNumber] = useState('');
  const [vehicleType, setVehicleType] = useState('car');
  const [durationHours, setDurationHours] = useState(2);
  const [scheduled, setScheduled] = useState(false);
  const [parkingDate, setParkingDate] = useState('');
  const [parkingStartTime, setParkingStartTime] = useState('');
  const [bookingError, setBookingError] = useState('');

  // Submission & idempotency state
  const [submitting, setSubmitting] = useState(false);
  const [uncertainAttempt, setUncertainAttempt] = useState(null);
  const [confirmedBooking, setConfirmedBooking] = useState(null);

  const bookingWindow = useMemo(
    () => scheduled ? getBookingWindow(parkingDate, parkingStartTime, durationHours) : null,
    [scheduled, parkingDate, parkingStartTime, durationHours]
  );
  const availabilityKey = useMemo(
    () => ({ locationId, vehicleFilter, scheduled, bookingWindow, refresh }),
    [locationId, vehicleFilter, scheduled, bookingWindow, refresh]
  );
  const currentAvailability = availability?.key === availabilityKey;
  const { slots, recommendations, locationStatus } = currentAvailability ? availability : EMPTY_AVAILABILITY;
  const currentAvailabilityError = availabilityError?.key === availabilityKey ? availabilityError.message : '';
  const scheduleMessage = scheduled && (!bookingWindow || bookingWindow.startTime <= Date.now())
    ? 'Choose a future parking date and start time in IST.'
    : '';

  useEffect(() => {
    setSelectedSlot(null);
    setLocation(null);
    setError('');
    if (!locationId) return;
    let request;
    let loaded = false;
    async function loadLocation() {
      request?.abort();
      const controller = new AbortController();
      request = controller;
      try {
        const response = await api.locations.get(locationId, controller.signal);
        if (controller.signal.aborted) return;
        setLocation(response.location);
        setError('');
        loaded = true;
      } catch (err) {
        if (!controller.signal.aborted && !loaded) setError(err?.message || 'Failed to load parking location.');
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    setLoading(true);
    loadLocation();
    const timer = setInterval(() => {
      if (!document.hidden) loadLocation();
    }, 15000);
    return () => {
      clearInterval(timer);
      request?.abort();
    };
  }, [locationId]);

  useEffect(() => {
    if (!locationId || (scheduled && !bookingWindow)) return;
    let request;
    async function loadAvailability() {
      request?.abort();
      const controller = new AbortController();
      request = controller;
      const { signal } = controller;
      if (bookingWindow && bookingWindow.startTime <= Date.now()) {
        setAvailability(null);
        setAvailabilityError({ key: availabilityKey, message: 'Choose a future parking date and start time in IST.' });
        return;
      }
      try {
        const result = await fetchBookingAvailability(api.locations, locationId, bookingWindow?.params ?? {}, vehicleFilter, signal);
        if (signal.aborted) return;
        setAvailability({ key: availabilityKey, ...result });
        setAvailabilityError(null);
        setSelectedSlot((selected) => selected
          ? result.slots.find((slot) => slot.id === selected.id && slot.available && slot.vehicleType === selected.vehicleType) ?? null
          : null);
      } catch (err) {
        if (signal.aborted) return;
        setAvailability(null);
        setAvailabilityError({
          key: availabilityKey,
          message: scheduled && err?.status === 503
            ? 'Scheduled availability is temporarily unavailable. Please try again later.'
            : err?.message || 'Failed to refresh parking availability.',
        });
      }
    }
    loadAvailability();
    const timer = setInterval(() => {
      if (!document.hidden) loadAvailability();
    }, 15000);
    return () => {
      clearInterval(timer);
      request?.abort();
    };
  }, [availabilityKey, locationId, vehicleFilter, scheduled, bookingWindow]);

  // Load saved vehicles if logged in
  useEffect(() => {
    if (!isAuthenticated) {
      setSavedVehicles([]);
      return;
    }
    api.vehicles
      .getMine()
      .then((res) => {
        if (res?.success) setSavedVehicles(res.vehicles || []);
      })
      .catch(() => {});
  }, [isAuthenticated]);

  const zones = useMemo(() => {
    const set = new Set(slots.map((s) => s.zone).filter(Boolean));
    return Array.from(set).sort();
  }, [slots]);

  const filteredSlots = useMemo(() => {
    return slots.filter((s) => {
      if (vehicleFilter !== 'all' && s.vehicleType !== vehicleFilter) return false;
      if (zoneFilter !== 'all' && s.zone !== zoneFilter) return false;
      if (onlyAvailable && !s.available) return false;
      return true;
    });
  }, [slots, vehicleFilter, zoneFilter, onlyAvailable]);

  const activeSavedVehicle = useMemo(
    () => savedVehicles.find((v) => v.id === selectedSavedVehicleId) || null,
    [savedVehicles, selectedSavedVehicleId]
  );

  const handleSavedVehicleChange = (e) => {
    if (uncertainAttempt) return;
    const id = e.target.value;
    setSelectedSavedVehicleId(id);
    if (id === 'manual') return;

    const found = savedVehicles.find((v) => v.id === id);
    if (found) {
      setVehicleNumber(found.registrationNumber);
      setVehicleType(found.type);
      if (selectedSlot && selectedSlot.vehicleType !== found.type) {
        setSelectedSlot(null);
        showToast(
          `Cleared slot selection because ${found.registrationNumber} (${found.type}) is incompatible with ${selectedSlot.vehicleType} slots.`,
          'warning'
        );
      }
    }
  };

  const handleSelectSlot = (slot) => {
    if (!currentAvailability || !slot.available || scheduleMessage || submitting) return;
    if (uncertainAttempt) {
      showToast('Please resolve or retry your pending booking attempt first.', 'warning');
      return;
    }
    if (activeSavedVehicle && activeSavedVehicle.type !== slot.vehicleType) {
      showToast(
        `Saved vehicle ${activeSavedVehicle.registrationNumber} (${activeSavedVehicle.type}) cannot book a ${slot.vehicleType} slot. Switch to Manual Entry or pick a matching slot.`,
        'warning'
      );
      return;
    }
    setSelectedSlot(slot);
    if (!activeSavedVehicle) {
      setVehicleType(slot.vehicleType);
    }
  };

  const estimatedTotalPaise = estimateBookingPaise(selectedSlot, durationHours);

  const submitBooking = async (retryAttempt = null) => {
    if (!isAuthenticated) {
      showToast('Please login to book a parking slot.', 'info');
      navigate(`/login?returnUrl=${encodeURIComponent(`/booking/${locationId}`)}`);
      return;
    }

    if (!retryAttempt && (!currentAvailability || scheduleMessage || (bookingWindow && bookingWindow.startTime <= Date.now()))) {
      return;
    }

    const payload = retryAttempt
      ? retryAttempt.payload
      : {
          locationId,
          slotId: selectedSlot?.id,
          vehicleNumber: normalizeVehicleNumber(vehicleNumber),
          vehicleType,
          durationHours,
          ...bookingWindow?.params,
          requestId: generateUUIDv4(),
        };

    if (!payload.slotId) {
      showToast('Please select an available parking slot.', 'warning');
      return;
    }
    if (!payload.vehicleNumber || payload.vehicleNumber.length < 2) {
      showToast('Please enter a valid vehicle registration number.', 'warning');
      return;
    }
    if (selectedSlot && !retryAttempt && selectedSlot.vehicleType !== payload.vehicleType) {
      showToast(`Selected slot requires a ${selectedSlot.vehicleType} vehicle.`, 'error');
      return;
    }

    setBookingError('');
    setSubmitting(true);
    try {
      const res = await api.bookings.create(payload);
      if (res?.success && res?.booking) {
        setUncertainAttempt(null);
        setConfirmedBooking(res.booking);
        setSelectedSlot(null);
        showToast(
          res.idempotentRetry
            ? 'Booking recovered safely (no duplicate charge).'
            : `Slot ${res.booking.slotCode} booked successfully!`,
          'success'
        );
        setRefresh((value) => value + 1);
      }
    } catch (err) {
      const failure = bookingFailure(err, Boolean(payload.parkingDate));
      setBookingError(failure.message);
      setUncertainAttempt(failure.uncertain ? { payload, userId: user?.id } : null);
      if (failure.clearSlot) setSelectedSlot(null);
      if (failure.refresh) setRefresh((value) => value + 1);
    } finally {
      setSubmitting(false);
    }
  };

  if (!locationId) {
    return (
      <div className="glass-card" style={{ textAlign: 'center', maxWidth: 560, margin: '2rem auto' }}>
        <h2>Select a Parking Location First</h2>
        <p className="muted" style={{ margin: '0.6rem 0 1.25rem' }}>
          Choose a facility from the Locations page to inspect live slots and recommendations.
        </p>
        <Link to="/locations" className="btn btn-primary">
          Browse Locations
        </Link>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="loading-gate">
        <div className="spinner" />
        <p className="muted">Loading slots and recommendations…</p>
      </div>
    );
  }

  if (error || !location) {
    return (
      <div className="glass-card" style={{ maxWidth: 560, margin: '2rem auto' }}>
        <div className="alert alert-error">{error || 'Location not found.'}</div>
        <Link to="/locations" className="btn btn-secondary" style={{ marginTop: '1rem' }}>
          Back to Locations
        </Link>
      </div>
    );
  }

  const isClosed = locationStatus === 'closed' || location.status === 'closed' || location.unavailable;

  return (
    <div>
      <div className="section-header">
        <div>
          <Link to="/locations" className="muted" style={{ fontSize: '0.88rem' }}>
            &larr; Back to all locations
          </Link>
          <h1 style={{ marginTop: '0.35rem' }}>{location.name}</h1>
          <p className="muted">
            {location.address} — {location.area}, {location.city}
          </p>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
          <span className={`badge badge--${isClosed ? 'closed' : 'active'}`}>
            {isClosed ? 'Closed' : 'Active'}
          </span>
          <span className="badge badge--primary">
            {location.availableSlots} / {location.totalSlots} available now
          </span>
        </div>
      </div>

      {isClosed && (
        <div className="alert alert-warning" style={{ marginBottom: '1.5rem' }}>
          {location.unavailableReason || 'This facility is temporarily closed and not accepting bookings.'}
        </div>
      )}

      {confirmedBooking && (
        <div className="glass-card" style={{ marginBottom: '1.5rem', borderColor: 'rgba(16, 185, 129, 0.5)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '1rem' }}>
            <div>
              <span className="badge badge--active">Confirmed Booking</span>
              <h3 style={{ marginTop: '0.5rem' }}>
                Slot {confirmedBooking.slotCode} at {confirmedBooking.locationName}
              </h3>
              <p className="muted" style={{ fontSize: '0.9rem' }}>
                Vehicle: {confirmedBooking.vehicle?.registrationNumber} ({confirmedBooking.vehicle?.type}) •
                Duration: {confirmedBooking.durationHours}h • Total: {formatPaise(confirmedBooking.totalPaise)}
              </p>
              <p className="muted" style={{ fontSize: '0.85rem' }}>
                {confirmedBooking.status === 'scheduled' && <>Starts at: {formatBookingTime(confirmedBooking.startTime)}<br /></>}
                Ends at: {formatBookingTime(confirmedBooking.endTime)}
              </p>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <Link to="/dashboard" className="btn btn-primary btn-sm">
                Go to Dashboard
              </Link>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setConfirmedBooking(null)}
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}

      {!isClosed && (
        <section className="glass-card" aria-label="Parking schedule" style={{ marginBottom: '1.5rem' }}>
          <BookingTimeFields
            scheduled={scheduled} setScheduled={(value) => { setBookingError(''); setScheduled(value); }}
            parkingDate={parkingDate} setParkingDate={(value) => { setBookingError(''); setParkingDate(value); }}
            parkingStartTime={parkingStartTime} setParkingStartTime={(value) => { setBookingError(''); setParkingStartTime(value); }}
            durationHours={durationHours} setDurationHours={(value) => { setBookingError(''); setDurationHours(value); }}
            endTime={bookingWindow?.endTime} disabled={submitting || Boolean(uncertainAttempt)}
          />
          {(scheduleMessage || currentAvailabilityError || !currentAvailability) && (
            <p role="status" className="muted" style={{ marginTop: '0.75rem' }}>
              {currentAvailabilityError || scheduleMessage || 'Checking slot availability…'}
            </p>
          )}
        </section>
      )}

      {!isClosed && recommendations.length > 0 && (
        <section style={{ marginBottom: '1.75rem' }}>
          <h2 style={{ marginBottom: '0.75rem', fontSize: '1.15rem' }}>
            Top Recommended Slots
          </h2>
          <div className="recommendations-grid">
            {recommendations.map((rec, idx) => (
              <button
                key={rec.id}
                type="button"
                className={`slot-card ${selectedSlot?.id === rec.id ? 'slot-card--selected' : ''}`}
                disabled={Boolean(scheduleMessage) || submitting}
                onClick={() => handleSelectSlot(rec)}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.4rem' }}>
                  <strong>
                    #{idx + 1} • {rec.code}
                  </strong>
                  <span className="badge badge--primary">{rec.vehicleType}</span>
                </div>
                <p style={{ fontWeight: 700, color: '#6ee7b7' }}>
                  {formatPaise(rec.pricePerHourPaise)}/hr
                </p>
                <p className="muted" style={{ fontSize: '0.82rem', marginTop: '0.25rem' }}>
                  Zone {rec.zone} • Floor {rec.floor} • {rec.distanceFromEntry}m from entry
                </p>
                <p className="muted" style={{ fontSize: '0.78rem', marginTop: '0.25rem' }}>
                  {rec.reason}
                </p>
              </button>
            ))}
          </div>
        </section>
      )}

      <div className="booking-layout">
        <div>
          <div className="glass-card">
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '0.75rem',
                flexWrap: 'wrap',
                marginBottom: '1rem',
              }}
            >
              <h2>Parking Slots ({filteredSlots.length})</h2>
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                <select
                  className="select"
                  style={{ width: 'auto' }}
                  value={vehicleFilter}
                  onChange={(e) => setVehicleFilter(e.target.value)}
                  aria-label="Filter by vehicle type"
                >
                  <option value="all">All Vehicles</option>
                  <option value="car">Car</option>
                  <option value="bike">Bike</option>
                  <option value="ev">EV</option>
                </select>
                <select
                  className="select"
                  style={{ width: 'auto' }}
                  value={zoneFilter}
                  onChange={(e) => setZoneFilter(e.target.value)}
                  aria-label="Filter by zone"
                >
                  <option value="all">All Zones</option>
                  {zones.map((z) => (
                    <option key={z} value={z}>
                      Zone {z}
                    </option>
                  ))}
                </select>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.85rem' }}>
                  <input
                    type="checkbox"
                    checked={onlyAvailable}
                    onChange={(e) => setOnlyAvailable(e.target.checked)}
                  />
                  Available only
                </label>
              </div>
            </div>

            {filteredSlots.length === 0 ? (
              <p className="muted">No slots match the selected filters.</p>
            ) : (
              <div className="slots-grid">
                {filteredSlots.map((slot) => (
                  <button
                    key={slot.id}
                    type="button"
                    disabled={!slot.available || isClosed || Boolean(scheduleMessage) || submitting}
                    className={`slot-card ${selectedSlot?.id === slot.id ? 'slot-card--selected' : ''}`}
                    onClick={() => handleSelectSlot(slot)}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.35rem' }}>
                      <strong>{slot.code}</strong>
                      <span className={`badge badge--${slot.available ? 'available' : 'occupied'}`}>
                        {slot.available ? 'Free' : scheduled ? 'Unavailable' : 'Occupied'}
                      </span>
                    </div>
                    <p style={{ fontSize: '0.85rem' }}>
                      {VEHICLE_LABELS[slot.vehicleType] || slot.vehicleType}
                    </p>
                    <p style={{ fontWeight: 700, marginTop: '0.25rem' }}>
                      {formatPaise(slot.pricePerHourPaise)}/hr
                    </p>
                    <p className="muted" style={{ fontSize: '0.78rem', marginTop: '0.25rem' }}>
                      Zone {slot.zone} • Fl {slot.floor} • {slot.distanceFromEntry}m
                    </p>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        <aside className="glass-card">
          <h2 style={{ marginBottom: '0.4rem' }}>Reserve Slot</h2>
          <p className="muted" style={{ fontSize: '0.88rem', marginBottom: '1rem' }}>
            {selectedSlot
              ? `Selected: ${selectedSlot.code} (${selectedSlot.vehicleType.toUpperCase()})`
              : 'Select an available slot from the grid.'}
          </p>

          {!isAuthenticated && (
            <div className="alert alert-info" style={{ marginBottom: '1rem' }}>
              Sign in to complete your booking.{' '}
              <Link
                to={`/login?returnUrl=${encodeURIComponent(`/booking/${locationId}`)}`}
                style={{ textDecoration: 'underline', fontWeight: 600 }}
              >
                Login now
              </Link>
            </div>
          )}

          <div className="form-grid">
            {isAuthenticated && savedVehicles.length > 0 && (
              <div className="form-group">
                <label htmlFor="saved-vehicle-select">Saved Vehicle</label>
                <select
                  id="saved-vehicle-select"
                  className="select"
                  value={selectedSavedVehicleId}
                  onChange={handleSavedVehicleChange}
                  disabled={Boolean(uncertainAttempt)}
                >
                  <option value="manual">-- Enter Manually --</option>
                  {savedVehicles.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label ? `${v.label} — ` : ''}
                      {v.registrationNumber} ({v.type.toUpperCase()})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="form-group">
              <label htmlFor="booking-vehicle-number">Vehicle Registration Number</label>
              <input
                id="booking-vehicle-number"
                type="text"
                className="input"
                placeholder="e.g. MH12AB1234"
                value={vehicleNumber}
                onChange={(e) => setVehicleNumber(e.target.value)}
                disabled={Boolean(activeSavedVehicle) || Boolean(uncertainAttempt)}
              />
            </div>

            <div className="form-group">
              <label htmlFor="booking-vehicle-type">Vehicle Type</label>
              <select
                id="booking-vehicle-type"
                className="select"
                value={vehicleType}
                onChange={(e) => setVehicleType(e.target.value)}
                disabled={Boolean(activeSavedVehicle) || Boolean(uncertainAttempt)}
              >
                <option value="car">Car (4-Wheeler)</option>
                <option value="bike">Bike (2-Wheeler)</option>
                <option value="ev">EV (Electric)</option>
              </select>
            </div>

            <div
              style={{
                padding: '0.85rem',
                borderRadius: '10px',
                background: 'rgba(255,255,255,0.04)',
                border: '1px solid rgba(255,255,255,0.08)',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span className="muted">Estimated Total</span>
                <strong>{formatPaise(estimatedTotalPaise)}</strong>
              </div>
              <p className="muted" style={{ fontSize: '0.76rem', marginTop: '0.25rem' }}>
                Final price &amp; timestamps are authoritatively computed by the server.
              </p>
            </div>

            {bookingError && <div role="alert" className="alert alert-error">{bookingError}</div>}

            {uncertainAttempt ? (
              <div className="form-grid">
                <div className="alert alert-warning">
                  Previous booking attempt status was uncertain. Retry with the same idempotency key.
                </div>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={submitting}
                  onClick={() => submitBooking(uncertainAttempt)}
                >
                  {submitting ? 'Retrying…' : 'Retry Safe Booking'}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={submitting}
                  onClick={() => setUncertainAttempt(null)}
                >
                  Discard Attempt
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="btn btn-primary"
                disabled={submitting || isClosed || !selectedSlot || !currentAvailability || Boolean(scheduleMessage)}
                onClick={() => submitBooking(null)}
              >
                {submitting ? 'Confirming…' : scheduled ? 'Confirm Scheduled Booking' : 'Confirm Immediate Booking'}
              </button>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}

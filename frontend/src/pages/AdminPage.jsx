import { useCallback, useEffect, useState } from 'react';
import { api } from '../services/api';
import { useToast } from '../context/ToastContext';
import { formatDateTime, formatPaise } from '../utils/format';

const EMPTY_LOCATION_FORM = {
  name: '',
  category: 'mall',
  address: '',
  city: '',
  area: '',
  contactPhone: '',
  latitude: '',
  longitude: '',
  facilities: [],
};

const EMPTY_SLOT_FORM = {
  code: '',
  zone: 'A',
  floor: 0,
  vehicleType: 'car',
  priceRupees: '50',
  distanceFromEntry: 15,
  features: [],
};

const FACILITY_OPTIONS = ['cctv', 'ev-charging', 'covered', 'valet', 'disabled-access', 'security-guard'];
const SLOT_FEATURE_OPTIONS = ['covered', 'ev-charging', 'disabled-accessible', 'wide-space'];

export default function AdminPage() {
  const { showToast } = useToast();

  const [tab, setTab] = useState('locations');
  const [summary, setSummary] = useState(null);
  const [locations, setLocations] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);

  // Create / Edit location state
  const [locForm, setLocForm] = useState(EMPTY_LOCATION_FORM);
  const [editingLocation, setEditingLocation] = useState(null);
  const [savingLocation, setSavingLocation] = useState(false);

  // Slot management for a chosen location
  const [selectedLoc, setSelectedLoc] = useState(null);
  const [slots, setSlots] = useState([]);
  const [slotForm, setSlotForm] = useState(EMPTY_SLOT_FORM);
  const [savingSlot, setSavingSlot] = useState(false);

  const loadAdminOverview = useCallback(async () => {
    try {
      const [sumRes, locRes, bookRes] = await Promise.all([
        api.admin.getSummary(),
        api.admin.listLocations({ limit: 100 }),
        api.admin.listBookings({ limit: 30 }),
      ]);
      if (sumRes?.success) setSummary(sumRes.summary);
      if (locRes?.success) setLocations(locRes.locations || []);
      if (bookRes?.success) setBookings(bookRes.bookings || []);
    } catch (err) {
      showToast(err?.message || 'Failed to load admin overview.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadAdminOverview();
  }, [loadAdminOverview]);

  const loadLocationSlots = useCallback(
    async (loc) => {
      setSelectedLoc(loc);
      try {
        const res = await api.admin.listSlots(loc.id);
        if (res?.success) setSlots(res.slots || []);
      } catch (err) {
        showToast(err?.message || 'Failed to load slots.', 'error');
      }
    },
    [showToast]
  );

  const buildLocationPayload = (form) => {
    const payload = {
      name: form.name.trim(),
      category: form.category,
      address: form.address.trim(),
      city: form.city.trim(),
      area: form.area.trim(),
      contactPhone: form.contactPhone.trim(),
      facilities: form.facilities,
    };
    if (form.latitude !== '') payload.latitude = parseFloat(form.latitude);
    if (form.longitude !== '') payload.longitude = parseFloat(form.longitude);
    return payload;
  };

  const handleCreateLocation = async (e) => {
    e.preventDefault();
    setSavingLocation(true);
    try {
      const res = await api.admin.createLocation(buildLocationPayload(locForm));
      if (res?.success) {
        showToast('Draft location created! Add at least one enabled slot before publishing.', 'success');
        setLocForm(EMPTY_LOCATION_FORM);
        setTab('locations');
        await loadAdminOverview();
      }
    } catch (err) {
      showToast(err?.message || 'Failed to create location.', 'error');
    } finally {
      setSavingLocation(false);
    }
  };

  const handleUpdateLocationStatus = async (loc, nextStatus) => {
    try {
      const res = await api.admin.updateLocation(loc.id, { status: nextStatus });
      if (res?.success) {
        showToast(`Location "${loc.name}" updated to ${nextStatus}.`, 'success');
        await loadAdminOverview();
      }
    } catch (err) {
      const violations = err?.data?.violations;
      if (Array.isArray(violations) && violations.length > 0) {
        showToast(`${err.message} (${violations.join(' ')})`, 'error');
      } else {
        showToast(err?.message || 'Failed to update location status.', 'error');
      }
    }
  };

  const handleSaveEditedLocation = async (e) => {
    e.preventDefault();
    if (!editingLocation) return;
    setSavingLocation(true);
    try {
      const res = await api.admin.updateLocation(
        editingLocation.id,
        buildLocationPayload(editingLocation)
      );
      if (res?.success) {
        showToast('Location updated.', 'success');
        setEditingLocation(null);
        await loadAdminOverview();
      }
    } catch (err) {
      showToast(err?.message || 'Failed to update location.', 'error');
    } finally {
      setSavingLocation(false);
    }
  };

  const handleCreateSlot = async (e) => {
    e.preventDefault();
    if (!selectedLoc) return;
    const pricePaise = Math.round(parseFloat(slotForm.priceRupees || '0') * 100);
    if (!Number.isInteger(pricePaise) || pricePaise < 0) {
      showToast('Price must be a valid non-negative amount.', 'error');
      return;
    }

    setSavingSlot(true);
    try {
      const res = await api.admin.createSlot(selectedLoc.id, {
        code: slotForm.code.trim().toUpperCase(),
        zone: slotForm.zone.trim().toUpperCase(),
        floor: parseInt(slotForm.floor, 10) || 0,
        vehicleType: slotForm.vehicleType,
        pricePerHourPaise: pricePaise,
        distanceFromEntry: parseFloat(slotForm.distanceFromEntry) || 0,
        features: slotForm.features,
      });
      if (res?.success) {
        showToast(`Slot ${res.slot.code} added.`, 'success');
        setSlotForm(EMPTY_SLOT_FORM);
        await Promise.all([loadLocationSlots(selectedLoc), loadAdminOverview()]);
      }
    } catch (err) {
      showToast(err?.message || 'Failed to create slot.', 'error');
    } finally {
      setSavingSlot(false);
    }
  };

  const handleUpdateSlotStatus = async (slot, serviceStatus) => {
    if (!selectedLoc) return;
    try {
      await api.admin.updateSlot(selectedLoc.id, slot.id, { serviceStatus });
      showToast(`Slot ${slot.code} set to ${serviceStatus}.`, 'success');
      await Promise.all([loadLocationSlots(selectedLoc), loadAdminOverview()]);
    } catch (err) {
      showToast(err?.message || 'Failed to update slot.', 'error');
    }
  };

  const toggleArrayItem = (arr, item) =>
    arr.includes(item) ? arr.filter((x) => x !== item) : [...arr, item];

  if (loading) {
    return (
      <div className="loading-gate">
        <div className="spinner" />
        <p className="muted">Loading admin console…</p>
      </div>
    );
  }

  return (
    <div>
      <div className="section-header">
        <div>
          <h1>Admin Console</h1>
          <p className="muted">Manage parking facilities, slot inventories, and booking audits.</p>
        </div>
        <button type="button" className="btn btn-secondary btn-sm" onClick={loadAdminOverview}>
          Refresh Data
        </button>
      </div>

      {summary && (
        <div className="stats-grid" style={{ marginTop: 0, marginBottom: '1.75rem' }}>
          <div className="stat-card">
            <div className="stat-value">
              {summary.locations.active} / {summary.locations.total}
            </div>
            <div className="stat-label">Active / Total Locations</div>
          </div>
          <div className="stat-card">
            <div className="stat-value">
              {summary.slots.enabled} / {summary.slots.total}
            </div>
            <div className="stat-label">Enabled / Total Slots</div>
          </div>
          <div className="stat-card">
            <div className="stat-value">{summary.bookings.active}</div>
            <div className="stat-label">Active Bookings</div>
          </div>
          <div className="stat-card">
            <div className="stat-value">{summary.users.total}</div>
            <div className="stat-label">Registered Users</div>
          </div>
        </div>
      )}

      <div className="tabs">
        <button
          type="button"
          className={`tab-btn ${tab === 'locations' ? 'tab-btn--active' : ''}`}
          onClick={() => setTab('locations')}
        >
          Locations &amp; Slots ({locations.length})
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'create' ? 'tab-btn--active' : ''}`}
          onClick={() => setTab('create')}
        >
          + Create Draft Location
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'bookings' ? 'tab-btn--active' : ''}`}
          onClick={() => setTab('bookings')}
        >
          Bookings Audit ({bookings.length})
        </button>
      </div>

      {tab === 'locations' && (
        <div style={{ display: 'grid', gap: '1.5rem' }}>
          <div className="glass-card table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Area / City</th>
                  <th>Status</th>
                  <th>Slots (Avail / Enabled / Total)</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {locations.map((loc) => (
                  <tr key={loc.id}>
                    <td>
                      <strong>{loc.name}</strong>
                      <div className="muted" style={{ fontSize: '0.78rem' }}>
                        {loc.category}
                      </div>
                    </td>
                    <td>
                      {loc.area}, {loc.city}
                    </td>
                    <td>
                      <span className={`badge badge--${loc.status}`}>{loc.status}</span>
                    </td>
                    <td>
                      {loc.availableSlots} / {loc.enabledSlots} / {loc.totalSlots}
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() => loadLocationSlots(loc)}
                        >
                          Manage Slots
                        </button>
                        {loc.status !== 'archived' && (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() =>
                              setEditingLocation({
                                ...loc,
                                latitude: loc.latitude ?? '',
                                longitude: loc.longitude ?? '',
                                facilities: loc.facilities || [],
                              })
                            }
                          >
                            Edit
                          </button>
                        )}
                        {loc.status === 'draft' && (
                          <button
                            type="button"
                            className="btn btn-success btn-sm"
                            onClick={() => handleUpdateLocationStatus(loc, 'active')}
                          >
                            Publish
                          </button>
                        )}
                        {loc.status === 'active' && (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => handleUpdateLocationStatus(loc, 'closed')}
                          >
                            Close
                          </button>
                        )}
                        {loc.status === 'closed' && (
                          <button
                            type="button"
                            className="btn btn-success btn-sm"
                            onClick={() => handleUpdateLocationStatus(loc, 'active')}
                          >
                            Reopen
                          </button>
                        )}
                        {(loc.status === 'active' || loc.status === 'closed') && (
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            onClick={() => handleUpdateLocationStatus(loc, 'archived')}
                          >
                            Archive
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {selectedLoc && (
            <div className="glass-card">
              <div className="section-header" style={{ marginBottom: '1rem' }}>
                <div>
                  <h2>Slot Inventory — {selectedLoc.name}</h2>
                  <p className="muted">Add or manage parking slots for this facility.</p>
                </div>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setSelectedLoc(null)}
                >
                  Close Inventory
                </button>
              </div>

              {selectedLoc.status !== 'archived' && (
                <form
                  onSubmit={handleCreateSlot}
                  style={{
                    padding: '1rem',
                    borderRadius: '12px',
                    background: 'rgba(255,255,255,0.03)',
                    border: '1px solid rgba(255,255,255,0.08)',
                    marginBottom: '1.25rem',
                  }}
                >
                  <h3 style={{ marginBottom: '0.75rem', fontSize: '1rem' }}>Add New Slot</h3>
                  <div className="form-row-2">
                    <div className="form-group">
                      <label>Code</label>
                      <input
                        className="input"
                        placeholder="A-01"
                        value={slotForm.code}
                        onChange={(e) => setSlotForm((f) => ({ ...f, code: e.target.value }))}
                        required
                      />
                    </div>
                    <div className="form-group">
                      <label>Zone</label>
                      <input
                        className="input"
                        placeholder="A"
                        value={slotForm.zone}
                        onChange={(e) => setSlotForm((f) => ({ ...f, zone: e.target.value }))}
                        required
                      />
                    </div>
                    <div className="form-group">
                      <label>Floor</label>
                      <input
                        type="number"
                        className="input"
                        value={slotForm.floor}
                        onChange={(e) => setSlotForm((f) => ({ ...f, floor: e.target.value }))}
                      />
                    </div>
                    <div className="form-group">
                      <label>Vehicle Type</label>
                      <select
                        className="select"
                        value={slotForm.vehicleType}
                        onChange={(e) => setSlotForm((f) => ({ ...f, vehicleType: e.target.value }))}
                      >
                        <option value="car">Car</option>
                        <option value="bike">Bike</option>
                        <option value="ev">EV</option>
                      </select>
                    </div>
                    <div className="form-group">
                      <label>Hourly Price (₹)</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        className="input"
                        value={slotForm.priceRupees}
                        onChange={(e) => setSlotForm((f) => ({ ...f, priceRupees: e.target.value }))}
                        required
                      />
                    </div>
                    <div className="form-group">
                      <label>Distance from Entry (m)</label>
                      <input
                        type="number"
                        min="0"
                        className="input"
                        value={slotForm.distanceFromEntry}
                        onChange={(e) =>
                          setSlotForm((f) => ({ ...f, distanceFromEntry: e.target.value }))
                        }
                      />
                    </div>
                  </div>
                  <div className="chip-row" style={{ marginTop: '0.75rem' }}>
                    {SLOT_FEATURE_OPTIONS.map((feat) => (
                      <label key={feat} className="chip" style={{ cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={slotForm.features.includes(feat)}
                          onChange={() =>
                            setSlotForm((f) => ({
                              ...f,
                              features: toggleArrayItem(f.features, feat),
                            }))
                          }
                          style={{ marginRight: '0.35rem' }}
                        />
                        {feat}
                      </label>
                    ))}
                  </div>
                  <button type="submit" className="btn btn-primary btn-sm" disabled={savingSlot}>
                    {savingSlot ? 'Adding…' : 'Add Slot'}
                  </button>
                </form>
              )}

              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Code</th>
                      <th>Zone / Floor</th>
                      <th>Type</th>
                      <th>Rate</th>
                      <th>State</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {slots.map((s) => {
                      const claimed = Boolean(s.activeBooking);
                      return (
                        <tr key={s.id}>
                          <td>
                            <strong>{s.code}</strong>
                          </td>
                          <td>
                            {s.zone} / Fl {s.floor}
                          </td>
                          <td>{s.vehicleType}</td>
                          <td>{formatPaise(s.pricePerHourPaise)}/hr</td>
                          <td>
                            <span className={`badge badge--${s.serviceStatus}`}>{s.serviceStatus}</span>{' '}
                            {claimed && <span className="badge badge--occupied">Claimed</span>}
                          </td>
                          <td>
                            <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                              {s.serviceStatus === 'enabled' && (
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  onClick={() => handleUpdateSlotStatus(s, 'maintenance')}
                                >
                                  Maintenance
                                </button>
                              )}
                              {s.serviceStatus === 'maintenance' && !claimed && (
                                <button
                                  type="button"
                                  className="btn btn-success btn-sm"
                                  onClick={() => handleUpdateSlotStatus(s, 'enabled')}
                                >
                                  Enable
                                </button>
                              )}
                              {s.serviceStatus !== 'archived' && !claimed && (
                                <button
                                  type="button"
                                  className="btn btn-danger btn-sm"
                                  onClick={() => handleUpdateSlotStatus(s, 'archived')}
                                >
                                  Archive
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'create' && (
        <div className="glass-card" style={{ maxWidth: 720 }}>
          <h2 style={{ marginBottom: '1rem' }}>Create Draft Parking Location</h2>
          <form className="form-grid" onSubmit={handleCreateLocation}>
            <div className="form-row-2">
              <div className="form-group">
                <label>Location Name</label>
                <input
                  className="input"
                  value={locForm.name}
                  onChange={(e) => setLocForm((f) => ({ ...f, name: e.target.value }))}
                  required
                />
              </div>
              <div className="form-group">
                <label>Category</label>
                <select
                  className="select"
                  value={locForm.category}
                  onChange={(e) => setLocForm((f) => ({ ...f, category: e.target.value }))}
                >
                  <option value="mall">Mall</option>
                  <option value="hospital">Hospital</option>
                  <option value="office">Office</option>
                  <option value="other">Other</option>
                </select>
              </div>
            </div>

            <div className="form-group">
              <label>Address</label>
              <input
                className="input"
                value={locForm.address}
                onChange={(e) => setLocForm((f) => ({ ...f, address: e.target.value }))}
                required
              />
            </div>

            <div className="form-row-2">
              <div className="form-group">
                <label>City</label>
                <input
                  className="input"
                  value={locForm.city}
                  onChange={(e) => setLocForm((f) => ({ ...f, city: e.target.value }))}
                  required
                />
              </div>
              <div className="form-group">
                <label>Area</label>
                <input
                  className="input"
                  value={locForm.area}
                  onChange={(e) => setLocForm((f) => ({ ...f, area: e.target.value }))}
                  required
                />
              </div>
              <div className="form-group">
                <label>Contact Phone</label>
                <input
                  className="input"
                  value={locForm.contactPhone}
                  onChange={(e) => setLocForm((f) => ({ ...f, contactPhone: e.target.value }))}
                />
              </div>
              <div className="form-group">
                <label>Latitude (-90 to 90)</label>
                <input
                  type="number"
                  step="any"
                  className="input"
                  value={locForm.latitude}
                  onChange={(e) => setLocForm((f) => ({ ...f, latitude: e.target.value }))}
                  required
                />
              </div>
              <div className="form-group">
                <label>Longitude (-180 to 180)</label>
                <input
                  type="number"
                  step="any"
                  className="input"
                  value={locForm.longitude}
                  onChange={(e) => setLocForm((f) => ({ ...f, longitude: e.target.value }))}
                  required
                />
              </div>
            </div>

            <div className="chip-row">
              {FACILITY_OPTIONS.map((fac) => (
                <label key={fac} className="chip" style={{ cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={locForm.facilities.includes(fac)}
                    onChange={() =>
                      setLocForm((f) => ({
                        ...f,
                        facilities: toggleArrayItem(f.facilities, fac),
                      }))
                    }
                    style={{ marginRight: '0.35rem' }}
                  />
                  {fac}
                </label>
              ))}
            </div>

            <button type="submit" className="btn btn-primary" disabled={savingLocation}>
              {savingLocation ? 'Creating…' : 'Create Draft Location'}
            </button>
          </form>
        </div>
      )}

      {tab === 'bookings' && (
        <div className="glass-card table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Driver</th>
                <th>Location &amp; Slot</th>
                <th>Vehicle</th>
                <th>Total</th>
                <th>Status</th>
                <th>End Time</th>
              </tr>
            </thead>
            <tbody>
              {bookings.map((b) => (
                <tr key={b.id}>
                  <td>
                    <div>{b.user?.name || 'User'}</div>
                    <div className="muted" style={{ fontSize: '0.78rem' }}>
                      {b.user?.email || b.user?.id}
                    </div>
                  </td>
                  <td>
                    {b.locationName} ({b.slotCode})
                  </td>
                  <td>
                    {b.vehicle?.registrationNumber} ({b.vehicle?.type})
                  </td>
                  <td>{formatPaise(b.totalPaise)}</td>
                  <td>
                    <span className={`badge badge--${b.status}`}>{b.status}</span>
                  </td>
                  <td>{formatDateTime(b.endTime)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {editingLocation && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Edit location">
          <div className="modal-panel">
            <div className="modal-header">
              <h3>Edit Location — {editingLocation.name}</h3>
              <button
                type="button"
                className="toast-close"
                onClick={() => setEditingLocation(null)}
              >
                ×
              </button>
            </div>
            <form className="form-grid" onSubmit={handleSaveEditedLocation}>
              <div className="form-group">
                <label>Name</label>
                <input
                  className="input"
                  value={editingLocation.name}
                  onChange={(e) => setEditingLocation((l) => ({ ...l, name: e.target.value }))}
                  required
                />
              </div>
              <div className="form-group">
                <label>Address</label>
                <input
                  className="input"
                  value={editingLocation.address || ''}
                  onChange={(e) => setEditingLocation((l) => ({ ...l, address: e.target.value }))}
                />
              </div>
              <div className="form-row-2">
                <div className="form-group">
                  <label>City</label>
                  <input
                    className="input"
                    value={editingLocation.city || ''}
                    onChange={(e) => setEditingLocation((l) => ({ ...l, city: e.target.value }))}
                  />
                </div>
                <div className="form-group">
                  <label>Area</label>
                  <input
                    className="input"
                    value={editingLocation.area || ''}
                    onChange={(e) => setEditingLocation((l) => ({ ...l, area: e.target.value }))}
                  />
                </div>
              </div>
              <div className="form-row-2">
                <div className="form-group">
                  <label>Latitude</label>
                  <input
                    type="number"
                    step="any"
                    className="input"
                    value={editingLocation.latitude}
                    onChange={(e) =>
                      setEditingLocation((l) => ({ ...l, latitude: e.target.value }))
                    }
                  />
                </div>
                <div className="form-group">
                  <label>Longitude</label>
                  <input
                    type="number"
                    step="any"
                    className="input"
                    value={editingLocation.longitude}
                    onChange={(e) =>
                      setEditingLocation((l) => ({ ...l, longitude: e.target.value }))
                    }
                  />
                </div>
              </div>
              <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setEditingLocation(null)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={savingLocation}>
                  {savingLocation ? 'Saving…' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png';
import markerIcon from 'leaflet/dist/images/marker-icon.png';
import markerShadow from 'leaflet/dist/images/marker-shadow.png';
import { api } from '../services/api';
import { isValidCoordinate } from '../utils/format';

// Fix default Leaflet marker icon paths in Vite bundles
L.Icon.Default.mergeOptions({
  iconRetinaUrl: markerIcon2x,
  iconUrl: markerIcon,
  shadowUrl: markerShadow,
});

export default function LocationsPage() {
  const [q, setQ] = useState('');
  const [city, setCity] = useState('');
  const [area, setArea] = useState('');
  const [page, setPage] = useState(1);
  const limit = 10;

  const [locations, setLocations] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedId, setSelectedId] = useState(null);

  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const markersLayerRef = useRef(null);
  const markerByIdRef = useRef(new Map());

  // Initialize Leaflet map once
  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [20.5937, 78.9629],
      zoom: 5,
    });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    const layer = L.layerGroup().addTo(map);
    mapInstanceRef.current = map;
    markersLayerRef.current = layer;

    return () => {
      map.remove();
      mapInstanceRef.current = null;
      markersLayerRef.current = null;
      markerByIdRef.current.clear();
    };
  }, []);

  // Fetch public locations with debounce
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      setError('');
      try {
        const res = await api.locations.list({ q, city, area, page, limit }, controller.signal);
        if (res?.success) {
          setLocations(res.locations || []);
          setTotal(res.total || 0);
        }
      } catch (err) {
        if (err?.name !== 'AbortError') {
          setError(err?.message || 'Failed to load parking locations.');
        }
      } finally {
        setLoading(false);
      }
    }, 220);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [q, city, area, page]);

  // Update map markers whenever locations change
  useEffect(() => {
    const map = mapInstanceRef.current;
    const layer = markersLayerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();
    markerByIdRef.current.clear();

    const coords = [];
    locations.forEach((loc) => {
      if (!isValidCoordinate(loc.latitude, loc.longitude)) return;
      const lat = Number(loc.latitude);
      const lng = Number(loc.longitude);
      coords.push([lat, lng]);

      const marker = L.marker([lat, lng]);
      marker.bindPopup(
        `<strong>${loc.name}</strong><br/>${loc.area}, ${loc.city}<br/>Available: ${loc.availableSlots}/${loc.totalSlots}`
      );
      marker.on('click', () => setSelectedId(loc.id));
      marker.addTo(layer);
      markerByIdRef.current.set(loc.id, marker);
    });

    if (coords.length > 0) {
      map.fitBounds(L.latLngBounds(coords), { padding: [36, 36], maxZoom: 14 });
    }
  }, [locations]);

  const handleSelectLocation = (loc) => {
    setSelectedId(loc.id);
    const map = mapInstanceRef.current;
    if (map && isValidCoordinate(loc.latitude, loc.longitude)) {
      map.setView([Number(loc.latitude), Number(loc.longitude)], 15, { animate: true });
      const marker = markerByIdRef.current.get(loc.id);
      if (marker) marker.openPopup();
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / limit));

  return (
    <div>
      <div className="section-header">
        <div>
          <h1>Find Parking Locations</h1>
          <p className="muted">Browse verified facilities, check live slots, and pick a spot.</p>
        </div>
        <span className="badge badge--primary">{total} facilities found</span>
      </div>

      <div className="filter-bar">
        <input
          type="search"
          className="input"
          placeholder="Search facility name, area, city, or address…"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(1);
          }}
        />
        <input
          type="text"
          className="input"
          placeholder="Filter by city…"
          value={city}
          onChange={(e) => {
            setCity(e.target.value);
            setPage(1);
          }}
        />
        <input
          type="text"
          className="input"
          placeholder="Filter by area…"
          value={area}
          onChange={(e) => {
            setArea(e.target.value);
            setPage(1);
          }}
        />
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => {
            setQ('');
            setCity('');
            setArea('');
            setPage(1);
          }}
        >
          Reset
        </button>
      </div>

      {error && (
        <div className="alert alert-error" style={{ marginBottom: '1rem' }}>
          {error}
        </div>
      )}

      <div className="locations-layout">
        <div>
          {loading ? (
            <div className="loading-gate">
              <div className="spinner" />
              <p className="muted">Loading parking facilities…</p>
            </div>
          ) : locations.length === 0 ? (
            <div className="glass-card" style={{ textAlign: 'center' }}>
              <h3>No parking locations found</h3>
              <p className="muted" style={{ marginTop: '0.4rem' }}>
                Try clearing your filters or ask an administrator to seed demo locations.
              </p>
            </div>
          ) : (
            <div className="location-list">
              {locations.map((loc) => {
                const isClosed = loc.status === 'closed' || loc.unavailable;
                return (
                  <article
                    key={loc.id}
                    className={`location-card ${selectedId === loc.id ? 'location-card--selected' : ''}`}
                    onClick={() => handleSelectLocation(loc)}
                  >
                    <div className="location-card-top">
                      <div>
                        <h3>{loc.name}</h3>
                        <p className="muted" style={{ fontSize: '0.88rem' }}>
                          {loc.address} — {loc.area}, {loc.city}
                        </p>
                      </div>
                      <span className={`badge badge--${isClosed ? 'closed' : 'active'}`}>
                        {isClosed ? 'Closed' : 'Active'}
                      </span>
                    </div>

                    <div className="chip-row">
                      <span className="chip">{loc.category}</span>
                      <span className="chip">
                        {loc.availableSlots} / {loc.totalSlots} slots free
                      </span>
                      {(loc.facilities || []).map((f) => (
                        <span key={f} className="chip">
                          {f}
                        </span>
                      ))}
                    </div>

                    {isClosed ? (
                      <p className="muted" style={{ fontSize: '0.85rem', color: '#fcd34d' }}>
                        {loc.unavailableReason || 'This facility is temporarily closed.'}
                      </p>
                    ) : (
                      <div style={{ display: 'flex', gap: '0.75rem', marginTop: '0.75rem' }}>
                        <Link
                          to={`/booking/${loc.id}`}
                          className="btn btn-primary btn-sm"
                          onClick={(e) => e.stopPropagation()}
                        >
                          View Slots &amp; Book
                        </Link>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleSelectLocation(loc);
                          }}
                        >
                          Focus Map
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

        <div className="map-panel" aria-label="Interactive parking map">
          <div ref={mapContainerRef} style={{ width: '100%', height: '100%' }} />
        </div>
      </div>
    </div>
  );
}

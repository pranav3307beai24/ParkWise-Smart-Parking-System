import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../services/api';

export default function HomePage() {
  const [liveStats, setLiveStats] = useState({ locationsCount: null, availableSlots: null });

  useEffect(() => {
    const controller = new AbortController();
    api.locations
      .list({ limit: 50 }, controller.signal)
      .then((res) => {
        if (res?.success && Array.isArray(res.locations)) {
          const totalAvail = res.locations.reduce((sum, loc) => sum + (loc.availableSlots || 0), 0);
          setLiveStats({
            locationsCount: res.total ?? res.locations.length,
            availableSlots: totalAvail,
          });
        }
      })
      .catch(() => {
        // Public stats degrade silently if DB is not yet configured
      });
    return () => controller.abort();
  }, []);

  return (
    <div>
      <section className="home-section">
        <div className="hero-grid">
          <div>
            <span className="hero-eyebrow">MERN Smart Parking Platform</span>
            <h1 className="hero-title">Book Your Parking Slot in Seconds</h1>
            <p className="hero-subtitle">
              Discover active facilities on an interactive map, view rule-based top slot
              recommendations, and reserve immediately with atomic MongoDB transaction safety.
            </p>
            <div className="hero-cta-group">
              <Link to="/locations" className="btn btn-primary">
                Find Parking
              </Link>
              <Link to="/register" className="btn btn-outline">
                Create Account
              </Link>
            </div>
          </div>

          <div className="glass-card" style={{ textAlign: 'center' }}>
            <img
              src="/assets/images/hero-parking.svg"
              alt="ParkWise smart parking illustration"
              style={{ margin: '0 auto', maxHeight: 320 }}
            />
          </div>
        </div>
      </section>

      <section className="home-section" id="features">
        <h2>Core Capabilities</h2>
        <p className="muted">Powered by MongoDB, Express 5, React, and Node.js.</p>
        <div className="features-grid">
          <article className="feature-card">
            <h3>Real-Time Availability</h3>
            <p className="muted">
              Live slot counts across locations with automatic 30-second expiry reconciliation.
            </p>
          </article>
          <article className="feature-card">
            <h3>Smart Recommendations</h3>
            <p className="muted">
              Top-3 ranked slot picks weighted by hourly rate, distance from entry, and features.
            </p>
          </article>
          <article className="feature-card">
            <h3>Double-Booking Prevention</h3>
            <p className="muted">
              MongoDB replica-set ACID transactions and UUIDv4 idempotency prevent duplicate claims.
            </p>
          </article>
          <article className="feature-card">
            <h3>Saved Vehicles &amp; History</h3>
            <p className="muted">
              Autofill compatible vehicles, track server-synced live countdowns, and cancel atomically.
            </p>
          </article>
        </div>
      </section>

      <section className="home-section" id="how-it-works">
        <h2>How It Works</h2>
        <div className="steps-grid">
          <article className="step-card">
            <span className="step-num">01</span>
            <h3>Search a Facility</h3>
            <p className="muted">Filter by city, area, or facility name and explore pins on Leaflet.</p>
          </article>
          <article className="step-card">
            <span className="step-num">02</span>
            <h3>Compare Slots</h3>
            <p className="muted">Filter by Car, Bike, or EV and inspect top recommended slots.</p>
          </article>
          <article className="step-card">
            <span className="step-num">03</span>
            <h3>Confirm Booking</h3>
            <p className="muted">Select duration (1–24 hrs) and claim your slot immediately.</p>
          </article>
          <article className="step-card">
            <span className="step-num">04</span>
            <h3>Track Live Timer</h3>
            <p className="muted">Monitor remaining time on your dashboard or cancel anytime before expiry.</p>
          </article>
        </div>
      </section>

      <section className="home-section" id="statistics">
        <h2>Platform Overview</h2>
        <div className="stats-grid">
          <div className="stat-card">
            <div className="stat-value">
              {liveStats.locationsCount !== null ? liveStats.locationsCount : '—'}
            </div>
            <div className="stat-label">Public Parking Locations</div>
          </div>
          <div className="stat-card">
            <div className="stat-value">
              {liveStats.availableSlots !== null ? liveStats.availableSlots : '—'}
            </div>
            <div className="stat-label">Currently Available Slots</div>
          </div>
          <div className="stat-card">
            <div className="stat-value">ACID</div>
            <div className="stat-label">Transactional Slot Locking</div>
          </div>
          <div className="stat-card">
            <div className="stat-value">3</div>
            <div className="stat-label">Vehicle Classes (Car, Bike, EV)</div>
          </div>
        </div>
      </section>
    </div>
  );
}

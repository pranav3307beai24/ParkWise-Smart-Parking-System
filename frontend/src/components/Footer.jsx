import { Link } from 'react-router-dom';

export default function Footer() {
  return (
    <footer className="site-footer">
      <div className="footer-inner">
        <div>
          <strong>ParkWise</strong> — MERN Smart Parking Platform (MongoDB, Express, React, Node.js)
        </div>
        <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
          <Link to="/locations">Find Parking</Link>
          <Link to="/dashboard">Dashboard</Link>
          <Link to="/history">History</Link>
        </div>
        <div>&copy; 2026 ParkWise. All rights reserved.</div>
      </div>
    </footer>
  );
}

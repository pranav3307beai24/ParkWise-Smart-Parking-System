import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function Navbar() {
  const { isAuthenticated, isAdmin, user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <header className="site-header">
      <div className="header-inner">
        <Link to="/" className="logo">
          ParkWise
        </Link>

        <nav className="site-nav" aria-label="Main navigation">
          <NavLink to="/" end className={({ isActive }) => (isActive ? 'nav-active' : '')}>
            Home
          </NavLink>
          <NavLink to="/locations" className={({ isActive }) => (isActive ? 'nav-active' : '')}>
            Find Parking
          </NavLink>
          {isAuthenticated && (
            <>
              <NavLink to="/dashboard" className={({ isActive }) => (isActive ? 'nav-active' : '')}>
                Dashboard
              </NavLink>
              <NavLink to="/history" className={({ isActive }) => (isActive ? 'nav-active' : '')}>
                History
              </NavLink>
            </>
          )}
          {isAdmin && (
            <NavLink to="/admin" className={({ isActive }) => (isActive ? 'nav-active' : '')}>
              Admin Console
            </NavLink>
          )}
        </nav>

        <div className="header-auth">
          {isAuthenticated ? (
            <>
              <span className="user-pill">
                {user?.name || 'Driver'} {isAdmin ? '(Admin)' : ''}
              </span>
              <button type="button" className="btn btn-secondary btn-sm" onClick={handleLogout}>
                Logout
              </button>
            </>
          ) : (
            <>
              <Link to="/login" className="btn btn-secondary btn-sm">
                Login
              </Link>
              <Link to="/register" className="btn btn-primary btn-sm">
                Register
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}

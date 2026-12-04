import { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  Leaf,
  Menu,
  X,
  LogOut,
  ShieldAlert,
  ShieldCheck,
  UserCircle2,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import Magnetic from '../motion/Magnetic';
import { GlassNavGroup, GlassNavItem } from '../motion/GlassNavGroup';

const ROLE_LINKS = {
  donor: [
    { to: '/donor', label: 'Dashboard' },
    { to: '/donor/donate', label: 'Donate Device' },
    { to: '/donor/donations', label: 'My Donations' },
    { to: '/profile', label: 'Profile' },
  ],
  ngo: [
    { to: '/ngo', label: 'NGO Dashboard' },
    { to: '/ngo/pickups', label: 'Pickup Requests' },
    { to: '/ngo/refurbish', label: 'Refurbish Tracker' },
    { to: '/ngo/orders', label: 'Orders & Delivery' },
    { to: '/profile', label: 'Profile' },
  ],
  customer: [
    { to: '/marketplace', label: 'Marketplace' },
    { to: '/customer/orders', label: 'My Orders' },
    { to: '/profile', label: 'Profile' },
  ],
};

export default function Navbar() {
  const { firebaseUser, userProfile, role, isVerified, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    setMobileOpen(false);
    navigate('/');
  };

  const navItems = [
    { to: '/', label: 'Home' },
    ...(!role || role === 'ngo' || role === 'admin'
      ? [{ to: '/marketplace', label: 'Marketplace' }]
      : []),
    ...(role && ROLE_LINKS[role] ? ROLE_LINKS[role] : []),
  ];

  const mobileLinkClass = ({ isActive }) =>
    `rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
      isActive
        ? 'bg-emerald-50 text-eco-emerald'
        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
    }`;

  return (
    <header className="sticky top-12 z-40 px-3 sm:px-6 lg:px-8">
      <div className="liquid-glass mx-auto flex h-16 max-w-7xl items-center justify-between rounded-2xl px-4 sm:px-6">
        {/* Brand */}
        <Link
          to="/"
          className="flex items-center gap-2.5 text-slate-900 focus:outline-none"
        >
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-eco-emerald text-white shadow-sm">
            <Leaf className="h-5 w-5 text-emerald-300" />
          </div>
          <div>
            <span className="text-lg font-extrabold tracking-tight text-slate-900">
              Eco<span className="text-eco-emerald">Loop</span>
            </span>
            <span className="hidden text-[10px] font-semibold uppercase tracking-wider text-eco-mint sm:block">
              Circular E-Waste Portal
            </span>
          </div>
        </Link>

        {/* Desktop Navigation with GlassNavGroup */}
        <GlassNavGroup
          as="nav"
          hoverLayoutId="navbar-glass-hover"
          activeLayoutId="navbar-glass-active"
          variant="light"
          className="hidden items-center gap-1 md:flex"
        >
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/' || item.to === `/${role}`}
              className="focus:outline-none"
            >
              {({ isActive }) => (
                <GlassNavItem
                  id={item.to}
                  isActive={isActive}
                  className="px-3.5 py-2"
                >
                  <span
                    className={`text-sm font-semibold transition-colors ${
                      isActive
                        ? 'text-white'
                        : 'text-slate-700 hover:text-slate-900'
                    }`}
                  >
                    {item.label}
                  </span>
                </GlassNavItem>
              )}
            </NavLink>
          ))}
        </GlassNavGroup>

        {/* Right Controls */}
        <div className="hidden items-center gap-3 md:flex">
          {firebaseUser && userProfile ? (
            <>
              {role === 'ngo' && (
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${
                    isVerified
                      ? 'border border-emerald-200 bg-emerald-50 text-emerald-800'
                      : 'border border-amber-200 bg-amber-50 text-amber-800'
                  }`}
                >
                  {isVerified ? (
                    <>
                      <ShieldCheck className="h-3.5 w-3.5" />
                      Verified NGO
                    </>
                  ) : (
                    <>
                      <ShieldAlert className="h-3.5 w-3.5" />
                      Verification Pending
                    </>
                  )}
                </span>
              )}

              <Link
                to={role === 'admin' ? '/admin/profile' : '/profile'}
                title="Open Profile & Security"
                className="flex items-center gap-2 rounded-xl border border-white/60 bg-white/70 px-3 py-1.5 backdrop-blur transition hover:border-eco-mint hover:bg-white"
              >
                <UserCircle2 className="h-4 w-4 text-eco-emerald" />
                <div className="text-left leading-tight">
                  <p className="text-xs font-semibold text-slate-900">
                    {userProfile.name}
                  </p>
                  <p className="text-[10px] font-medium uppercase tracking-wide text-slate-500">
                    {role}
                  </p>
                </div>
              </Link>

              <Magnetic>
                <button
                  onClick={handleLogout}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200/80 bg-white/80 px-3 py-2 text-xs font-semibold text-slate-700 transition hover:border-red-200 hover:bg-red-50 hover:text-red-700"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Logout
                </button>
              </Magnetic>
            </>
          ) : (
            <div className="flex items-center gap-2">
              <Magnetic>
                <Link
                  to="/login"
                  className="rounded-xl px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-white/70"
                >
                  Log in
                </Link>
              </Magnetic>
              <Magnetic>
                <Link
                  to="/register"
                  className="rounded-xl bg-eco-emerald px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-900"
                >
                  Join EcoLoop
                </Link>
              </Magnetic>
            </div>
          )}
        </div>

        {/* Mobile Menu Button */}
        <button
          onClick={() => setMobileOpen((prev) => !prev)}
          className="inline-flex items-center justify-center rounded-lg p-2 text-slate-600 hover:bg-white/70 md:hidden"
          aria-label="Toggle Menu"
        >
          {mobileOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
        </button>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="liquid-glass mx-auto mt-2 max-w-7xl rounded-2xl px-4 py-4 md:hidden">
          <div className="flex flex-col gap-1">
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/' || item.to === `/${role}`}
                onClick={() => setMobileOpen(false)}
                className={mobileLinkClass}
              >
                {item.label}
              </NavLink>
            ))}
          </div>

          <div className="mt-4 border-t border-slate-200/70 pt-4">
            {firebaseUser && userProfile ? (
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    {userProfile.name}
                  </p>
                  <p className="text-xs uppercase text-slate-500">
                    Role: {role}{' '}
                    {role === 'ngo' &&
                      (isVerified ? '• Verified' : '• Pending Verification')}
                  </p>
                </div>
                <button
                  onClick={handleLogout}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-red-50 px-3 py-2 text-xs font-semibold text-red-700"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Logout
                </button>
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                <Link
                  to="/login"
                  onClick={() => setMobileOpen(false)}
                  className="rounded-xl border border-slate-200 bg-white/80 py-2.5 text-center text-sm font-semibold text-slate-700"
                >
                  Log in
                </Link>
                <Link
                  to="/register"
                  onClick={() => setMobileOpen(false)}
                  className="rounded-xl bg-eco-emerald py-2.5 text-center text-sm font-semibold text-white"
                >
                  Create Account
                </Link>
              </div>
            )}
          </div>
        </div>
      )}
    </header>
  );
}

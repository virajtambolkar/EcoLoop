import { useState } from 'react';
import { NavLink, useNavigate, Link } from 'react-router-dom';
import {
  LayoutDashboard,
  ShieldCheck,
  ReceiptText,
  Users,
  BarChart3,
  Sparkles,
  LogOut,
  Shield,
  Menu,
  X,
  ExternalLink,
  PanelLeftClose,
  PanelLeftOpen,
  UserCircle2,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import AdminAIDrawer from './AdminAIDrawer';
import AdminNotificationsBell from './AdminNotificationsBell';
import {
  GlassNavGroup,
  GlassNavItem,
  GlassSwitch,
} from '../motion/GlassNavGroup';
import PageTransition from '../motion/PageTransition';

const ADMIN_NAV = [
  { to: '/admin', label: 'Admin Home', Icon: LayoutDashboard, end: true },
  { to: '/admin/stats', label: 'Stats', Icon: BarChart3 },
  { to: '/admin/verify-ngos', label: 'Verify NGOs', Icon: ShieldCheck },
  { to: '/admin/users', label: 'Manage Users', Icon: Users },
  { to: '/admin/transactions', label: 'All Transactions', Icon: ReceiptText },
  { to: '/admin/profile', label: 'Profile', Icon: UserCircle2 },
];

export default function AdminLayout() {
  const { userProfile, logout } = useAuth();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [isAdminAIOpen, setIsAdminAIOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem('ecoloop_admin_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });

  const toggleSidebar = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('ecoloop_admin_sidebar_collapsed', String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const handleLogout = async () => {
    await logout();
    navigate('/admin/login', { replace: true });
  };

  const desktopNavLinkClass = ({ isActive }) =>
    `group relative flex items-center rounded-xl py-2.5 text-sm font-semibold transition-colors duration-200 ${
      collapsed ? 'justify-center px-2' : 'gap-3 px-3.5'
    } ${
      isActive
        ? 'text-slate-950'
        : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
    }`;

  const mobileNavLinkClass = ({ isActive }) =>
    `flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition ${
      isActive
        ? 'bg-eco-mint text-slate-950 shadow-sm'
        : 'text-slate-300 hover:bg-slate-800 hover:text-white'
    }`;

  const initials = (userProfile?.name || 'Admin')
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="flex min-h-screen bg-slate-100 text-slate-900">
      {/* Desktop Sidewise-Collapsible Liquid Glass Animated Sidebar */}
      <aside
        className={`relative hidden shrink-0 flex-col border-r border-white/10 bg-slate-900/95 text-white backdrop-blur-xl transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] lg:flex ${
          collapsed ? 'w-20' : 'w-64'
        }`}
      >
        {/* Ambient Motion Graphics Background */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className="animate-eco-aura absolute -left-10 -top-10 h-44 w-44 rounded-full bg-emerald-500/20 blur-3xl" />
          <div className="animate-eco-aura absolute -bottom-12 -right-10 h-44 w-44 rounded-full bg-teal-400/10 blur-3xl [animation-delay:2.5s]" />
        </div>

        {/* Sidebar Header with Animated Orbital Emblem & Toggle Symbol */}
        <div
          className={`relative z-10 flex h-16 items-center border-b border-slate-800/90 transition-all duration-300 ${
            collapsed ? 'justify-center px-2' : 'justify-between px-4'
          }`}
        >
          <div className="flex items-center gap-2.5 overflow-hidden">
            <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-eco-emerald text-emerald-300 shadow-inner">
              <svg
                viewBox="0 0 40 40"
                className="animate-eco-orbit pointer-events-none absolute inset-0 h-full w-full text-eco-mint/45"
                aria-hidden="true"
              >
                <circle
                  cx="20"
                  cy="20"
                  r="17"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.25"
                  strokeDasharray="5 4"
                />
              </svg>
              <Shield className="relative h-4 w-4" />
            </div>

            <div
              className={`overflow-hidden whitespace-nowrap transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                collapsed
                  ? 'max-w-0 -translate-x-2 opacity-0'
                  : 'max-w-[140px] translate-x-0 opacity-100'
              }`}
            >
              <p className="text-sm font-extrabold tracking-tight text-white">
                EcoLoop <span className="text-eco-mint">Admin</span>
              </p>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Governance Portal
              </p>
            </div>
          </div>

          {!collapsed && (
            <button
              type="button"
              onClick={toggleSidebar}
              title="Minimize sidebar"
              aria-label="Minimize sidebar"
              className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-800 hover:text-eco-mint"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Expand Symbol Button when Minimized */}
        {collapsed && (
          <div className="relative z-10 flex justify-center border-b border-slate-800/60 py-2">
            <button
              type="button"
              onClick={toggleSidebar}
              title="Expand sidebar"
              aria-label="Expand sidebar"
              className="group relative flex h-8 w-10 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-800 hover:text-eco-mint"
            >
              <PanelLeftOpen className="h-4 w-4 transition-transform duration-200 group-hover:scale-110" />
            </button>
          </div>
        )}

        {/* Navigation Links + AI Copilot Toggle with GlassNavGroup */}
        <GlassNavGroup
          as="nav"
          hoverLayoutId="sidebar-glass-hover"
          activeLayoutId="sidebar-glass-active"
          variant="dark"
          className="relative z-10 flex-1 space-y-1.5 p-3"
        >
          {ADMIN_NAV.map(({ to, label, Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className="block focus:outline-none"
            >
              {({ isActive }) => (
                <GlassNavItem id={to} isActive={isActive}>
                  <div
                    className={`flex items-center py-2.5 text-sm font-semibold transition-colors duration-200 ${
                      collapsed ? 'justify-center px-2' : 'gap-3 px-3.5'
                    } ${
                      isActive
                        ? 'text-slate-950'
                        : 'text-slate-300 group-hover/glass:text-white'
                    }`}
                  >
                    <Icon
                      className={`h-4 w-4 shrink-0 transition-transform duration-200 ${
                        isActive ? 'scale-110' : 'group-hover/glass:scale-110'
                      }`}
                    />
                    <span
                      className={`overflow-hidden whitespace-nowrap transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                        collapsed
                          ? 'max-w-0 -translate-x-2 opacity-0'
                          : 'max-w-[160px] translate-x-0 opacity-100'
                      }`}
                    >
                      {label}
                    </span>

                    {/* Floating Tooltip when Minimized */}
                    {collapsed && (
                      <span className="pointer-events-none absolute left-full z-40 ml-3 whitespace-nowrap rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-bold text-white opacity-0 shadow-xl transition-all duration-200 -translate-x-1 group-hover/glass:translate-x-0 group-hover/glass:opacity-100">
                        {label}
                      </span>
                    )}
                  </div>
                </GlassNavItem>
              )}
            </NavLink>
          ))}

          {/* AI Copilot Liquid-Glass Pill Toggle Switch */}
          <div className="pt-3">
            <GlassNavItem id="ai-copilot" isActive={false}>
              <button
                type="button"
                role="switch"
                aria-checked={isAdminAIOpen}
                aria-label="Toggle Admin AI Copilot"
                onClick={() => setIsAdminAIOpen((prev) => !prev)}
                className={`flex w-full items-center rounded-xl border py-2.5 text-sm font-semibold transition-all duration-300 ${
                  collapsed ? 'justify-center px-2' : 'justify-between px-3.5'
                } ${
                  isAdminAIOpen
                    ? 'border-emerald-400/45 bg-emerald-500/20 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.28)]'
                    : 'border-slate-800/80 bg-slate-800/35 text-slate-300 group-hover/glass:border-white/20 group-hover/glass:text-white'
                }`}
              >
                <span className="flex items-center gap-3">
                  <span className="relative flex items-center justify-center">
                    <Sparkles
                      className={`h-4 w-4 shrink-0 transition-transform duration-200 ${
                        isAdminAIOpen
                          ? 'scale-110 text-eco-mint'
                          : 'text-slate-300 group-hover/glass:scale-110 group-hover/glass:text-eco-mint'
                      }`}
                    />
                    {collapsed && isAdminAIOpen && (
                      <span className="absolute -right-1 -top-1 h-2 w-2 rounded-full bg-eco-mint ring-2 ring-slate-900" />
                    )}
                  </span>
                  <span
                    className={`overflow-hidden whitespace-nowrap transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                      collapsed
                        ? 'max-w-0 -translate-x-2 opacity-0'
                        : 'max-w-[110px] translate-x-0 opacity-100'
                    }`}
                  >
                    AI Copilot
                  </span>
                </span>

                {!collapsed && (
                  <span className="flex items-center gap-1.5">
                    <span
                      className={`text-[10px] font-bold uppercase tracking-wider ${
                        isAdminAIOpen ? 'text-eco-mint' : 'text-slate-400'
                      }`}
                    >
                      {isAdminAIOpen ? 'ON' : 'OFF'}
                    </span>
                    <GlassSwitch checked={isAdminAIOpen} />
                  </span>
                )}

                {collapsed && (
                  <span className="pointer-events-none absolute left-full z-40 ml-3 whitespace-nowrap rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-bold text-white opacity-0 shadow-xl transition-all duration-200 -translate-x-1 group-hover/glass:translate-x-0 group-hover/glass:opacity-100">
                    AI Copilot ({isAdminAIOpen ? 'ON' : 'OFF'})
                  </span>
                )}
              </button>
            </GlassNavItem>
          </div>
        </GlassNavGroup>

        {/* Sidebar Footer */}
        <div className="relative z-10 space-y-3 border-t border-slate-800/90 p-3">
          <Link
            to="/"
            title={collapsed ? 'Public Portal' : undefined}
            className={`group relative flex items-center rounded-xl border border-slate-700/80 bg-slate-800/60 py-2 text-xs font-medium text-slate-300 transition hover:border-slate-600 hover:bg-slate-800 hover:text-white ${
              collapsed ? 'justify-center px-2' : 'justify-between px-3'
            }`}
          >
            <span
              className={`overflow-hidden whitespace-nowrap transition-all duration-300 ${
                collapsed ? 'max-w-0 opacity-0' : 'max-w-[130px] opacity-100'
              }`}
            >
              Public Portal
            </span>
            <ExternalLink className="h-3.5 w-3.5 shrink-0 transition-transform duration-200 group-hover:translate-x-0.5" />
            {collapsed && (
              <span className="pointer-events-none absolute left-full z-40 ml-3 whitespace-nowrap rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-bold text-white opacity-0 shadow-xl transition-all duration-200 -translate-x-1 group-hover:translate-x-0 group-hover:opacity-100">
                Public Portal
              </span>
            )}
          </Link>

          <Link
            to="/admin/profile"
            className={`flex items-center rounded-xl bg-slate-800/80 py-2.5 transition-all duration-300 hover:bg-slate-800 ${
              collapsed ? 'justify-center px-1.5' : 'gap-2.5 px-3'
            }`}
            title={
              collapsed
                ? `${userProfile?.name || 'Administrator'} (${userProfile?.email || ''})`
                : 'Open Admin Profile'
            }
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-eco-emerald text-xs font-extrabold text-emerald-200">
              {initials}
            </div>
            <div
              className={`min-w-0 overflow-hidden transition-all duration-300 ${
                collapsed ? 'max-w-0 opacity-0' : 'max-w-[155px] opacity-100'
              }`}
            >
              <p className="truncate text-xs font-bold text-white">
                {userProfile?.name || 'Administrator'}
              </p>
              <p className="truncate text-[11px] text-slate-400">
                {userProfile?.email}
              </p>
            </div>
          </Link>

          <button
            type="button"
            onClick={handleLogout}
            title={collapsed ? 'Sign Out Admin' : undefined}
            className={`group relative flex w-full items-center justify-center rounded-xl border border-red-500/30 bg-red-500/10 py-2.5 text-xs font-bold text-red-300 transition hover:bg-red-500/20 ${
              collapsed ? 'px-2' : 'gap-2 px-3'
            }`}
          >
            <LogOut className="h-4 w-4 shrink-0 transition-transform duration-200 group-hover:-translate-x-0.5" />
            <span
              className={`overflow-hidden whitespace-nowrap transition-all duration-300 ${
                collapsed ? 'max-w-0 opacity-0' : 'max-w-[120px] opacity-100'
              }`}
            >
              Sign Out Admin
            </span>
            {collapsed && (
              <span className="pointer-events-none absolute left-full z-40 ml-3 whitespace-nowrap rounded-lg border border-red-500/40 bg-slate-900 px-2.5 py-1.5 text-xs font-bold text-red-200 opacity-0 shadow-xl transition-all duration-200 -translate-x-1 group-hover:translate-x-0 group-hover:opacity-100">
                Sign Out Admin
              </span>
            )}
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div
        className={`flex min-w-0 flex-1 flex-col pt-11 transition-[padding] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] lg:pt-8 ${
          isAdminAIOpen ? 'xl:pr-[420px]' : ''
        }`}
      >
        {/* Topbar (mobile + tablet) */}
        <header className="flex h-16 items-center justify-between border-b border-slate-200 bg-white px-4 sm:px-6 lg:hidden">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-eco-mint">
              <Shield className="h-4 w-4" />
            </div>
            <span className="text-base font-extrabold text-slate-900">
              EcoLoop Admin
            </span>
          </div>

          <div className="flex items-center gap-2">
            <AdminNotificationsBell />
            <button
              type="button"
              onClick={() => setMobileOpen((p) => !p)}
              className="rounded-lg p-2 text-slate-600 transition hover:bg-slate-100"
              aria-label="Toggle Admin Navigation"
            >
              {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </header>

        {/* Desktop Admin Top Alert Strip */}
        <div className="hidden items-center justify-end gap-3 px-8 pt-3 lg:flex">
          <AdminNotificationsBell />
        </div>

        {/* Animated Mobile Drawer */}
        <div
          className={`overflow-hidden border-slate-800 bg-slate-900 text-white transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] lg:hidden ${
            mobileOpen ? 'max-h-96 border-b p-4 opacity-100' : 'max-h-0 p-0 opacity-0'
          }`}
        >
          <nav className="space-y-1">
            {ADMIN_NAV.map(({ to, label, Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                onClick={() => setMobileOpen(false)}
                className={mobileNavLinkClass}
              >
                <Icon className="h-4 w-4" />
                {label}
              </NavLink>
            ))}
          </nav>

          <button
            type="button"
            role="switch"
            aria-checked={isAdminAIOpen}
            onClick={() => {
              setIsAdminAIOpen((prev) => !prev);
              setMobileOpen(false);
            }}
            className={`mt-2 flex w-full items-center justify-between rounded-xl border px-3.5 py-2.5 text-sm font-semibold transition ${
              isAdminAIOpen
                ? 'border-emerald-400/40 bg-emerald-500/15 text-white'
                : 'border-slate-800 bg-slate-800/50 text-slate-300'
            }`}
          >
            <span className="flex items-center gap-3">
              <Sparkles className="h-4 w-4 text-eco-mint" />
              AI Copilot
            </span>
            <span className="flex items-center gap-2 text-xs font-bold uppercase text-eco-mint">
              {isAdminAIOpen ? 'ON' : 'OFF'}
              <GlassSwitch checked={isAdminAIOpen} />
            </span>
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-red-500/20 py-2 text-xs font-bold text-red-200 transition hover:bg-red-500/30"
          >
            <LogOut className="h-4 w-4" />
            Sign Out Admin
          </button>
        </div>

        <main className="flex-1 overflow-y-auto">
          <PageTransition />
        </main>
      </div>

      {/* Docked / Slide-Over Admin AI Copilot Drawer */}
      <AdminAIDrawer
        isOpen={isAdminAIOpen}
        onClose={() => setIsAdminAIOpen(false)}
      />
    </div>
  );
}

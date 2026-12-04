import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  ChevronDown,
  Home,
  Info,
  Package,
  PlusCircle,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Truck,
  UserCircle2,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useIsland } from './IslandContext';

const ROLE_QUICK_LINKS = {
  admin: [
    { to: '/admin', label: 'Admin Home', Icon: ShieldCheck },
    { to: '/admin/stats', label: 'Stats', Icon: BarChart3 },
    { to: '/admin/verify-ngos', label: 'Verify NGOs', Icon: Users },
    { to: '/admin/profile', label: 'Profile', Icon: UserCircle2 },
  ],
  ngo: [
    { to: '/ngo', label: 'NGO Home', Icon: Wrench },
    { to: '/ngo/pickups', label: 'Pickups', Icon: Truck },
    { to: '/ngo/orders', label: 'Orders', Icon: ShoppingBag },
    { to: '/marketplace', label: 'Store', Icon: ShoppingBag },
    { to: '/profile', label: 'Profile', Icon: UserCircle2 },
  ],
  donor: [
    { to: '/donor', label: 'Dashboard', Icon: Home },
    { to: '/donor/donate', label: 'Donate', Icon: PlusCircle },
    { to: '/donor/donations', label: 'My Donations', Icon: Package },
    { to: '/profile', label: 'Profile', Icon: UserCircle2 },
  ],
  customer: [
    { to: '/', label: 'Home', Icon: Home },
    { to: '/marketplace', label: 'Marketplace', Icon: ShoppingBag },
    { to: '/customer/orders', label: 'My Orders', Icon: Package },
    { to: '/profile', label: 'Profile', Icon: UserCircle2 },
  ],
  guest: [
    { to: '/', label: 'Home', Icon: Home },
    { to: '/marketplace', label: 'Marketplace', Icon: ShoppingBag },
    { to: '/login', label: 'Sign In', Icon: ShieldCheck },
    { to: '/register', label: 'Join EcoLoop', Icon: PlusCircle },
  ],
};

function getNotificationTone(type) {
  switch (type) {
    case 'error':
      return {
        bg: 'border-red-400/30 bg-red-500/15 text-red-100',
        Icon: AlertTriangle,
        iconColor: 'text-red-400',
      };
    case 'warning':
      return {
        bg: 'border-amber-400/30 bg-amber-500/15 text-amber-100',
        Icon: AlertTriangle,
        iconColor: 'text-amber-300',
      };
    case 'ai':
      return {
        bg: 'border-emerald-400/35 bg-emerald-500/15 text-emerald-100',
        Icon: Sparkles,
        iconColor: 'text-eco-mint',
      };
    case 'info':
      return {
        bg: 'border-sky-400/30 bg-sky-500/15 text-sky-100',
        Icon: Info,
        iconColor: 'text-sky-300',
      };
    default:
      return {
        bg: 'border-emerald-400/35 bg-emerald-500/15 text-emerald-100',
        Icon: CheckCircle2,
        iconColor: 'text-eco-mint',
      };
  }
}

export default function DynamicIsland() {
  const { role, isVerified, userProfile } = useAuth();
  const { notification, pinned, setPinned, togglePinned, dismiss } = useIsland();
  const location = useLocation();
  const [hovered, setHovered] = useState(false);

  const activeRole = role || 'guest';
  const isExpanded = pinned || hovered || Boolean(notification);

  const statusText = (() => {
    if (notification) return notification.title;
    if (activeRole === 'admin') return 'Governance Active';
    if (activeRole === 'ngo') {
      return isVerified ? 'Verified NGO Partner' : 'Verification Pending';
    }
    if (activeRole === 'donor') return 'Donor Portal Live';
    if (activeRole === 'customer') return 'Reuse Marketplace';
    return 'Circular E-Waste Network';
  })();

  const roleBadge = activeRole === 'guest' ? 'ECOLOOP' : activeRole.toUpperCase();
  const quickLinks = ROLE_QUICK_LINKS[activeRole] || ROLE_QUICK_LINKS.guest;
  const tone = getNotificationTone(notification?.type);
  const CustomNotifIcon = notification?.icon || tone.Icon;

  return (
    <>
      {/* Subtle Backdrop Isolation Dim/Blur when Island is Pinned Open */}
      <AnimatePresence>
        {pinned && (
          <motion.div
            key="island-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={() => setPinned(false)}
            className="fixed inset-0 z-[55] bg-slate-950/25 backdrop-blur-[3px]"
            aria-hidden="true"
          />
        )}
      </AnimatePresence>

      {/* Top-Center Floating Dynamic Island Shell */}
      <div className="pointer-events-none fixed inset-x-0 top-2.5 z-[60] flex justify-center px-3">
        <motion.div
          layout
          onMouseEnter={() => setHovered(true)}
          onMouseLeave={() => setHovered(false)}
          transition={{ type: 'spring', stiffness: 380, damping: 30, mass: 0.8 }}
          className={`pointer-events-auto liquid-glass-dark text-white transition-colors ${
            isExpanded
              ? 'w-full max-w-[400px] rounded-[26px] px-4 py-3.5'
              : 'rounded-full px-3.5 py-1.5'
          }`}
        >
          {/* Compact Top Row (Always Visible) */}
          <button
            type="button"
            onClick={togglePinned}
            className="flex w-full items-center justify-between gap-2.5 text-left focus:outline-none"
            aria-expanded={isExpanded}
            aria-label="Toggle EcoLoop Dynamic Island"
          >
            <span className="flex min-w-0 items-center gap-2">
              <span className="relative flex h-2.5 w-2.5 shrink-0 items-center justify-center">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-eco-mint opacity-65" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-eco-mint" />
              </span>

              <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-extrabold tracking-wider text-eco-mint">
                {roleBadge}
              </span>

              <span className="truncate text-xs font-semibold text-slate-100">
                {statusText}
              </span>
            </span>

            <ChevronDown
              className={`h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform duration-300 ${
                isExpanded ? 'rotate-180 text-eco-mint' : 'rotate-0'
              }`}
            />
          </button>

          {/* Expanded Island Body */}
          <AnimatePresence initial={false}>
            {isExpanded && (
              <motion.div
                key="island-expanded-body"
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.2 }}
                className="mt-3 space-y-3 border-t border-white/10 pt-3"
              >
                {/* Live Alert / Notification Card */}
                {notification ? (
                  <div
                    className={`flex items-start justify-between gap-2.5 rounded-2xl border p-2.5 text-xs ${tone.bg}`}
                  >
                    <div className="flex items-start gap-2">
                      <CustomNotifIcon
                        className={`mt-0.5 h-4 w-4 shrink-0 ${tone.iconColor}`}
                      />
                      <div>
                        <p className="font-bold text-white">{notification.title}</p>
                        {notification.subtitle && (
                          <p className="mt-0.5 text-[11px] leading-snug text-slate-200/90">
                            {notification.subtitle}
                          </p>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={dismiss}
                      aria-label="Dismiss notification"
                      className="rounded-lg p-1 text-slate-300 hover:bg-white/10 hover:text-white"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center justify-between text-[11px] text-slate-300">
                    <span className="truncate">
                      {userProfile?.name
                        ? `Signed in as ${userProfile.name}`
                        : 'EcoLoop Circular E-Waste Portal'}
                    </span>
                    <span className="shrink-0 font-semibold text-eco-mint">
                      Live
                    </span>
                  </div>
                )}

                {/* Quick Navigation Shortcuts */}
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                  {quickLinks.map(({ to, label, Icon }) => {
                    const active = location.pathname === to;
                    return (
                      <Link
                        key={to}
                        to={to}
                        onClick={() => {
                          setPinned(false);
                          setHovered(false);
                        }}
                        className={`flex items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-[11px] font-bold transition ${
                          active
                            ? 'bg-eco-mint text-slate-950 shadow-sm'
                            : 'bg-white/10 text-slate-200 hover:bg-white/20 hover:text-white'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{label}</span>
                      </Link>
                    );
                  })}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      </div>
    </>
  );
}

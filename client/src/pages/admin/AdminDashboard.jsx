import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Users,
  ShieldAlert,
  ShieldCheck,
  Package,
  ShoppingBag,
  Wrench,
  ArrowRight,
  IndianRupee,
  AlertCircle,
  RefreshCw,
  CheckCircle2,
  XCircle,
  Loader2,
  ExternalLink,
  ReceiptText,
  Bell,
  UserCog,
} from 'lucide-react';
import {
  formatTimestamp,
  getAllDonations,
  getAllOrders,
  getAllUsers,
  getMarketplaceItems,
  setNgoVerification,
} from '../../firebase/firestoreHelpers';
import {
  fetchAdminNotifications,
  markAdminNotificationRead,
  markAllAdminNotificationsRead,
} from '../../utils/adminNotificationsService';
import { useAuth } from '../../context/AuthContext';
import StatusBadge from '../../components/common/StatusBadge';
import SpotlightCard from '../../components/motion/SpotlightCard';
import Magnetic from '../../components/motion/Magnetic';
import { useIsland } from '../../components/motion/IslandContext';

export default function AdminDashboard() {
  const { firebaseUser, userProfile } = useAuth();
  const { notify } = useIsland();

  const [metrics, setMetrics] = useState({
    users: 0,
    donors: 0,
    customers: 0,
    admins: 0,
    pendingNgos: 0,
    verifiedNgos: 0,
    donations: 0,
    pendingDonations: 0,
    refurbished: 0,
    recycled: 0,
    marketplaceItems: 0,
    availableItems: 0,
    orders: 0,
    totalRevenue: 0,
  });
  const [pendingNgoList, setPendingNgoList] = useState([]);
  const [recentDonations, setRecentDonations] = useState([]);
  const [recentOrders, setRecentOrders] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [updatingUid, setUpdatingUid] = useState(null);

  const fetchDashboardData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [users, donations, items, orders, notifData] = await Promise.all([
        getAllUsers(),
        getAllDonations(),
        getMarketplaceItems(),
        getAllOrders(),
        firebaseUser
          ? fetchAdminNotifications(firebaseUser).catch(() => ({
              notifications: [],
              unreadCount: 0,
            }))
          : Promise.resolve({ notifications: [], unreadCount: 0 }),
      ]);

      const ngos = users.filter((u) => u.role === 'ngo');
      const pendingNgos = ngos.filter((n) => !n.isVerified);

      setMetrics({
        users: users.length,
        donors: users.filter((u) => u.role === 'donor').length,
        customers: users.filter((u) => u.role === 'customer').length,
        admins: users.filter((u) => u.role === 'admin').length,
        pendingNgos: pendingNgos.length,
        verifiedNgos: ngos.filter((n) => n.isVerified).length,
        donations: donations.length,
        pendingDonations: donations.filter((d) => d.status === 'pending').length,
        refurbished: donations.filter((d) => d.status === 'refurbished').length,
        recycled: donations.filter((d) => d.status === 'recycled').length,
        marketplaceItems: items.length,
        availableItems: items.filter((i) => !i.isSold).length,
        orders: orders.length,
        totalRevenue: orders.reduce((sum, o) => sum + Number(o.amount || 0), 0),
      });

      setPendingNgoList(pendingNgos.slice(0, 5));
      setRecentDonations(donations.slice(0, 5));
      setRecentOrders(orders.slice(0, 5));
      setNotifications(notifData.notifications || []);
      setUnreadCount(Number(notifData.unreadCount || 0));
    } catch (err) {
      console.error('[AdminDashboard] Load error:', err);
      setError(
        err.message ||
          'Could not load admin governance metrics from Firestore.'
      );
    } finally {
      setLoading(false);
    }
  }, [firebaseUser]);

  const handleMarkNotifRead = async (notificationId) => {
    setNotifications((prev) =>
      prev.map((n) =>
        n.notificationId === notificationId ? { ...n, isRead: true } : n
      )
    );
    setUnreadCount((c) => Math.max(0, c - 1));
    await markAdminNotificationRead(firebaseUser, notificationId).catch(() => {});
  };

  const handleMarkAllNotifsRead = async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    setUnreadCount(0);
    await markAllAdminNotificationsRead(firebaseUser).catch(() => {});
  };

  useEffect(() => {
    fetchDashboardData();
  }, [fetchDashboardData]);

  const handleNgoDecision = async (ngoUid, approve) => {
    setUpdatingUid(ngoUid);
    try {
      await setNgoVerification(ngoUid, approve);
      notify({
        title: approve ? 'NGO verified' : 'NGO kept pending',
        subtitle: approve
          ? 'Partner unlocked for pickup claiming & marketplace publishing.'
          : 'Verification status remains pending.',
        type: approve ? 'success' : 'info',
      });
      await fetchDashboardData();
    } catch (err) {
      setError(err.message || 'Failed to update NGO verification status.');
    } finally {
      setUpdatingUid(null);
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6 lg:px-8">
      {/* Admin Home Hero Banner */}
      <section className="relative overflow-hidden rounded-3xl bg-slate-900 p-6 text-white shadow-xl sm:p-8">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_right,_rgba(16,185,129,0.22),_transparent_55%)]" />
        <div className="relative flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-bold text-eco-mint">
              <ShieldCheck className="h-3.5 w-3.5" />
              Verified Admin Session • {userProfile?.email}
            </div>
            <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
              Welcome back, {userProfile?.name || 'Administrator'}
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm text-slate-300">
              EcoLoop Governance Home — monitor circular e-waste conversion,
              approve refurbishment NGO partners, and audit marketplace orders in
              real time.
            </p>
          </div>

          <div className="flex flex-wrap gap-2.5">
            <Magnetic maxOffset={5}>
              <Link
                to="/admin/verify-ngos"
                className="inline-flex items-center gap-2 rounded-xl bg-eco-mint px-4 py-2.5 text-sm font-bold text-slate-950 shadow-sm transition hover:bg-emerald-400"
              >
                <ShieldAlert className="h-4 w-4" />
                Verify NGOs ({metrics.pendingNgos})
              </Link>
            </Magnetic>
            <Magnetic maxOffset={5}>
              <Link
                to="/admin/transactions"
                className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-800 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-slate-700"
              >
                <ReceiptText className="h-4 w-4 text-eco-mint" />
                Audit Ledger
              </Link>
            </Magnetic>
            <Magnetic maxOffset={5}>
              <Link
                to="/"
                className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-800/60 px-4 py-2.5 text-sm font-semibold text-slate-200 transition hover:bg-slate-800"
              >
                Public Home
                <ExternalLink className="h-3.5 w-3.5" />
              </Link>
            </Magnetic>
          </div>
        </div>
      </section>

      {/* Error State */}
      {error && (
        <div className="flex flex-col justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 sm:flex-row sm:items-center">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
            <div>
              <p className="font-bold">Firestore Load Error</p>
              <p className="text-xs text-red-700">{error}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={fetchDashboardData}
            className="inline-flex items-center gap-1.5 self-start rounded-xl bg-red-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-red-700 sm:self-center"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </button>
        </div>
      )}

      {/* KPI Cards */}
      {loading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div
              key={n}
              className="h-32 animate-pulse rounded-2xl border border-slate-200 bg-white p-5"
            />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <SpotlightCard className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500">
                Pending NGO Approvals
              </span>
              <ShieldAlert className="h-5 w-5 text-amber-500" />
            </div>
            <p className="mt-3 text-3xl font-extrabold text-slate-900">
              {metrics.pendingNgos}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {metrics.verifiedNgos} verified NGOs active
            </p>
          </SpotlightCard>

          <SpotlightCard className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500">
                Total Registered Users
              </span>
              <Users className="h-5 w-5 text-eco-emerald" />
            </div>
            <p className="mt-3 text-3xl font-extrabold text-slate-900">
              {metrics.users}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {metrics.donors} Donors • {metrics.customers} Customers •{' '}
              {metrics.admins} Admins
            </p>
          </SpotlightCard>

          <SpotlightCard className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500">
                Total E-Waste Donations
              </span>
              <Package className="h-5 w-5 text-sky-600" />
            </div>
            <p className="mt-3 text-3xl font-extrabold text-slate-900">
              {metrics.donations}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {metrics.pendingDonations} awaiting NGO pickup
            </p>
          </SpotlightCard>

          <SpotlightCard className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500">
                Refurbished vs Recycled
              </span>
              <Wrench className="h-5 w-5 text-eco-mint" />
            </div>
            <p className="mt-3 text-3xl font-extrabold text-slate-900">
              {metrics.refurbished}{' '}
              <span className="text-lg font-bold text-slate-400">
                / {metrics.recycled}
              </span>
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Refurbished for reuse / Responsibly recycled
            </p>
          </SpotlightCard>

          <SpotlightCard className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500">
                Marketplace Listings
              </span>
              <ShoppingBag className="h-5 w-5 text-indigo-600" />
            </div>
            <p className="mt-3 text-3xl font-extrabold text-slate-900">
              {metrics.marketplaceItems}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {metrics.availableItems} available • {metrics.orders} orders placed
            </p>
          </SpotlightCard>

          <SpotlightCard className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500">
                Circular Marketplace GMV
              </span>
              <IndianRupee className="h-5 w-5 text-eco-emerald" />
            </div>
            <p className="mt-3 text-3xl font-extrabold text-slate-900">
              ₹{metrics.totalRevenue.toLocaleString('en-IN')}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Total value of reused electronics
            </p>
          </SpotlightCard>
        </div>
      )}

      {/* Pending NGO Verification Queue Preview */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-col justify-between gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Pending NGO Verification Queue
            </h2>
            <p className="text-xs text-slate-500">
              Approve NGO organizations directly from Admin Home to unlock pickup
              claiming.
            </p>
          </div>
          <Link
            to="/admin/verify-ngos"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-eco-emerald hover:underline"
          >
            Open Full NGO Directory <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {pendingNgoList.length === 0 ? (
          <div className="py-8 text-center">
            <ShieldCheck className="mx-auto h-9 w-9 text-emerald-500" />
            <p className="mt-2 text-sm font-bold text-slate-900">
              All NGO applications reviewed
            </p>
            <p className="mt-0.5 text-xs text-slate-500">
              No pending refurbishment NGOs are waiting for approval right now.
            </p>
          </div>
        ) : (
          <div className="mt-4 divide-y divide-slate-100">
            {pendingNgoList.map((ngo) => (
              <div
                key={ngo.uid}
                className="flex flex-col justify-between gap-3 py-3.5 sm:flex-row sm:items-center"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-bold text-slate-900">
                      {ngo.name}
                    </p>
                    <StatusBadge status="unverified" />
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {ngo.email} {ngo.phone ? `• ${ngo.phone}` : ''}{' '}
                    {ngo.address ? `• ${ngo.address}` : ''}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={updatingUid === ngo.uid}
                    onClick={() => handleNgoDecision(ngo.uid, true)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-eco-emerald px-3.5 py-2 text-xs font-bold text-white transition hover:bg-emerald-900 disabled:opacity-60"
                  >
                    {updatingUid === ngo.uid ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    )}
                    Approve NGO
                  </button>
                  <button
                    type="button"
                    disabled={updatingUid === ngo.uid}
                    onClick={() => handleNgoDecision(ngo.uid, false)}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-60"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    Keep Pending
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Recent Donations & Recent Orders */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-100 pb-4">
            <h2 className="text-base font-bold text-slate-900">
              Recent E-Waste Donations
            </h2>
            <Link
              to="/admin/transactions"
              className="inline-flex items-center gap-1 text-xs font-bold text-eco-emerald hover:underline"
            >
              View All <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {recentDonations.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-500">
              No donations recorded yet.
            </p>
          ) : (
            <div className="mt-3 divide-y divide-slate-100">
              {recentDonations.map((don) => (
                <div
                  key={don.donationId}
                  className="flex items-center justify-between gap-3 py-3 text-xs"
                >
                  <div className="min-w-0">
                    <p className="truncate font-bold text-slate-900">
                      {don.deviceName}
                    </p>
                    <p className="text-slate-500">
                      {don.donorName} • {don.category} •{' '}
                      {formatTimestamp(don.createdAt)}
                    </p>
                  </div>
                  <StatusBadge status={don.status} />
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-100 pb-4">
            <h2 className="text-base font-bold text-slate-900">
              Recent Customer Orders
            </h2>
            <Link
              to="/admin/transactions"
              className="inline-flex items-center gap-1 text-xs font-bold text-eco-emerald hover:underline"
            >
              Manage Orders <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {recentOrders.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-500">
              No customer orders placed yet.
            </p>
          ) : (
            <div className="mt-3 divide-y divide-slate-100">
              {recentOrders.map((ord) => (
                <div
                  key={ord.orderId}
                  className="flex items-center justify-between gap-3 py-3 text-xs"
                >
                  <div className="min-w-0">
                    <p className="truncate font-bold text-slate-900">
                      {ord.itemTitle}
                    </p>
                    <p className="text-slate-500">
                      ₹{Number(ord.amount || 0).toLocaleString('en-IN')} •{' '}
                      {formatTimestamp(ord.createdAt)}
                    </p>
                  </div>
                  <StatusBadge status={ord.status} />
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* User Profile & Security Change Alerts */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-eco-emerald" />
            <h2 className="text-base font-bold text-slate-900">
              User Profile Change Notifications
            </h2>
            {unreadCount > 0 && (
              <span className="rounded-full bg-red-500 px-2 py-0.5 text-[11px] font-bold text-white">
                {unreadCount} unread
              </span>
            )}
          </div>
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={handleMarkAllNotifsRead}
              className="text-xs font-bold text-eco-emerald hover:underline"
            >
              Mark all read
            </button>
          )}
        </div>

        {notifications.length === 0 ? (
          <p className="py-8 text-center text-xs text-slate-500">
            No user profile updates recorded yet. Alerts appear here whenever any
            Donor, NGO, or Buyer edits their profile or updates their password.
          </p>
        ) : (
          <div className="mt-3 divide-y divide-slate-100">
            {notifications.slice(0, 8).map((n) => (
              <div
                key={n.notificationId}
                className={`flex flex-col justify-between gap-2 py-3 text-xs sm:flex-row sm:items-center ${
                  n.isRead ? '' : 'rounded-xl bg-emerald-50/50 px-3'
                }`}
              >
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 font-bold text-slate-900">
                    <UserCog className="h-3.5 w-3.5 shrink-0 text-eco-emerald" />
                    <span>{n.summary}</span>
                  </p>
                  <p className="mt-0.5 text-slate-500">
                    {n.actorEmail} •{' '}
                    {n.createdAtMs
                      ? new Date(n.createdAtMs).toLocaleString('en-IN', {
                          dateStyle: 'medium',
                          timeStyle: 'short',
                        })
                      : 'Just now'}
                  </p>
                </div>
                {!n.isRead ? (
                  <button
                    type="button"
                    onClick={() => handleMarkNotifRead(n.notificationId)}
                    className="self-start rounded-lg bg-emerald-100 px-2.5 py-1 text-[11px] font-bold text-eco-emerald hover:bg-emerald-200 sm:self-center"
                  >
                    Mark Read
                  </button>
                ) : (
                  <span className="text-[11px] font-medium text-slate-400">
                    Read
                  </span>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

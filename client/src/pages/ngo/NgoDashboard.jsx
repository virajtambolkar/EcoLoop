import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Truck,
  Wrench,
  Recycle,
  ShieldAlert,
  ShieldCheck,
  RefreshCw,
  ArrowRight,
  PackageCheck,
  MapPin,
  ShoppingBag,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  subscribeNgoDonations,
  subscribeNgoOrders,
  subscribePendingDonations,
} from '../../firebase/firestoreHelpers';
import SpotlightCard from '../../components/motion/SpotlightCard';
import Magnetic from '../../components/motion/Magnetic';

export default function NgoDashboard() {
  const { firebaseUser, userProfile, isVerified, refreshProfile } = useAuth();
  const [myDonations, setMyDonations] = useState([]);
  const [pendingList, setPendingList] = useState([]);
  const [ngoOrders, setNgoOrders] = useState([]);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    if (!firebaseUser?.uid) return () => {};
    const unsubMine = subscribeNgoDonations(firebaseUser.uid, setMyDonations);
    const unsubPending = subscribePendingDonations(setPendingList);
    const unsubOrders = subscribeNgoOrders(firebaseUser.uid, setNgoOrders);
    return () => {
      unsubMine();
      unsubPending();
      unsubOrders();
    };
  }, [firebaseUser?.uid]);

  const handleRefreshStatus = async () => {
    setRefreshing(true);
    await refreshProfile();
    setRefreshing(false);
  };

  const activeOrdersCount = ngoOrders.filter(
    (o) => o.status !== 'delivered'
  ).length;
  const activeWork = myDonations.filter(
    (d) => d.status === 'accepted' || d.status === 'picked_up'
  ).length;
  const refurbishedCount = myDonations.filter(
    (d) => d.status === 'refurbished'
  ).length;
  const recycledCount = myDonations.filter((d) => d.status === 'recycled').length;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-eco-emerald">
            NGO Operations Portal
          </span>
          <h1 className="mt-1 text-2xl font-extrabold text-slate-900 sm:text-3xl">
            {userProfile?.name || 'NGO Partner'}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Claim nearby e-waste pickups, log repairs, and publish certified tech.
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <Magnetic>
            <Link
              to="/ngo/pickups?view=radar"
              className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-slate-800"
            >
              <MapPin className="h-4 w-4 text-emerald-400" />
              Map Radar
            </Link>
          </Magnetic>
          <Magnetic>
            <Link
              to="/ngo/pickups"
              className="inline-flex items-center gap-2 rounded-xl bg-eco-emerald px-4 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-emerald-900"
            >
              <Truck className="h-4 w-4" />
              Pickup Requests ({pendingList.length})
            </Link>
          </Magnetic>
          <Magnetic>
            <Link
              to="/ngo/refurbish"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-bold text-slate-700 shadow-sm hover:bg-slate-50"
            >
              <Wrench className="h-4 w-4 text-eco-emerald" />
              Refurbish Tracker
            </Link>
          </Magnetic>
          <Magnetic>
            <Link
              to="/ngo/orders"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-bold text-slate-700 shadow-sm hover:bg-slate-50"
            >
              <ShoppingBag className="h-4 w-4 text-eco-emerald" />
              Orders &amp; Delivery ({activeOrdersCount})
            </Link>
          </Magnetic>
          <Magnetic>
            <Link
              to="/marketplace?publish=1"
              className="inline-flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm font-bold text-eco-emerald shadow-sm hover:bg-emerald-100"
            >
              <PackageCheck className="h-4 w-4" />
              Add to Marketplace
            </Link>
          </Magnetic>
        </div>
      </div>

      {/* NGO Verification Gate Banner */}
      {!isVerified ? (
        <div className="mt-6 flex flex-col justify-between gap-4 rounded-2xl border border-amber-300 bg-amber-50 p-5 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3">
            <ShieldAlert className="mt-0.5 h-6 w-6 shrink-0 text-amber-600" />
            <div>
              <h3 className="text-sm font-bold text-amber-950">
                Verification Pending — Action Locked
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-amber-900">
                Your NGO account currently has <code>isVerified: false</code>. An
                EcoLoop Administrator must verify your organization before you can
                claim donation pickups or publish items to the marketplace.
              </p>
            </div>
          </div>
          <button
            onClick={handleRefreshStatus}
            disabled={refreshing}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-amber-300 bg-white px-3.5 py-2 text-xs font-bold text-amber-900 hover:bg-amber-100"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`}
            />
            Check Status
          </button>
        </div>
      ) : (
        <div className="mt-6 flex items-center gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs font-semibold text-eco-emerald">
          <ShieldCheck className="h-4 w-4 shrink-0" />
          Verified EcoLoop NGO Partner — Full pickup &amp; marketplace publishing
          privileges active.
        </div>
      )}

      {/* KPI Cards */}
      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <SpotlightCard className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">
              Open Pickups Nearby
            </span>
            <Truck className="h-5 w-5 text-amber-500" />
          </div>
          <p className="mt-3 text-3xl font-extrabold text-slate-900">
            {pendingList.length}
          </p>
        </SpotlightCard>

        <SpotlightCard className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">
              In Workshop / Accepted
            </span>
            <PackageCheck className="h-5 w-5 text-sky-600" />
          </div>
          <p className="mt-3 text-3xl font-extrabold text-slate-900">
            {activeWork}
          </p>
        </SpotlightCard>

        <SpotlightCard className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">
              Published &amp; Refurbished
            </span>
            <Wrench className="h-5 w-5 text-eco-mint" />
          </div>
          <p className="mt-3 text-3xl font-extrabold text-slate-900">
            {refurbishedCount}
          </p>
        </SpotlightCard>

        <SpotlightCard className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">
              Responsibly Recycled
            </span>
            <Recycle className="h-5 w-5 text-teal-600" />
          </div>
          <p className="mt-3 text-3xl font-extrabold text-slate-900">
            {recycledCount}
          </p>
        </SpotlightCard>
      </div>

      {/* Quick Action Cards */}
      <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-3">
        <SpotlightCard className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h3 className="text-base font-bold text-slate-900">
            1. Claim Pending Donor Pickups
          </h3>
          <p className="mt-1.5 text-sm text-slate-600">
            Review incoming e-waste submissions with photos and pickup addresses.
          </p>
          <Link
            to="/ngo/pickups"
            className="mt-4 inline-flex items-center gap-1.5 text-sm font-bold text-eco-emerald hover:underline"
          >
            Go to Pickup Requests <ArrowRight className="h-4 w-4" />
          </Link>
        </SpotlightCard>

        <SpotlightCard className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h3 className="text-base font-bold text-slate-900">
            2. Log Repairs &amp; Publish to Store
          </h3>
          <p className="mt-1.5 text-sm text-slate-600">
            Update pickup status, document parts replaced, or route e-waste for
            certified recycling.
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-4">
            <Link
              to="/ngo/refurbish"
              className="inline-flex items-center gap-1.5 text-sm font-bold text-eco-emerald hover:underline"
            >
              Open Refurbish Tracker <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              to="/marketplace?publish=1"
              className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-700 hover:text-eco-emerald hover:underline"
            >
              Add Directly on Marketplace <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </SpotlightCard>

        <SpotlightCard className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h3 className="text-base font-bold text-slate-900">
            3. Accept Orders &amp; Drop-Off
          </h3>
          <p className="mt-1.5 text-sm text-slate-600">
            Accept buyer marketplace orders ({activeOrdersCount} active), share
            live GPS en route, and confirm delivery at buyer address.
          </p>
          <Link
            to="/ngo/orders"
            className="mt-4 inline-flex items-center gap-1.5 text-sm font-bold text-eco-emerald hover:underline"
          >
            Open Orders &amp; Delivery <ArrowRight className="h-4 w-4" />
          </Link>
        </SpotlightCard>
      </div>
    </div>
  );
}

import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  PlusCircle,
  Package,
  Clock,
  Wrench,
  Recycle,
  ArrowRight,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  subscribeDonorDonations,
  formatTimestamp,
} from '../../firebase/firestoreHelpers';
import StatusBadge from '../../components/common/StatusBadge';
import SpotlightCard from '../../components/motion/SpotlightCard';
import Magnetic from '../../components/motion/Magnetic';

export default function DonorDashboard() {
  const { firebaseUser, userProfile } = useAuth();
  const [donations, setDonations] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!firebaseUser?.uid) return () => {};
    const unsub = subscribeDonorDonations(
      firebaseUser.uid,
      (list) => {
        setDonations(list);
        setLoading(false);
      },
      () => setLoading(false)
    );
    return () => unsub();
  }, [firebaseUser?.uid]);

  const counts = {
    total: donations.length,
    pending: donations.filter((d) => d.status === 'pending').length,
    refurbished: donations.filter((d) => d.status === 'refurbished').length,
    recycled: donations.filter((d) => d.status === 'recycled').length,
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-eco-emerald">
            Donor Portal
          </span>
          <h1 className="mt-1 text-2xl font-extrabold text-slate-900 sm:text-3xl">
            Welcome, {userProfile?.name || 'Donor'}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Track your e-waste donations in real time from pickup to refurbishment.
          </p>
        </div>
        <Magnetic>
          <Link
            to="/donor/donate"
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-eco-emerald px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-900"
          >
            <PlusCircle className="h-4 w-4" />
            Donate a Device
          </Link>
        </Magnetic>
      </div>

      {/* Stats */}
      <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <SpotlightCard className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">
              Total Donations
            </span>
            <Package className="h-5 w-5 text-eco-emerald" />
          </div>
          <p className="mt-3 text-3xl font-extrabold text-slate-900">
            {counts.total}
          </p>
        </SpotlightCard>

        <SpotlightCard className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">
              Pending Pickup
            </span>
            <Clock className="h-5 w-5 text-amber-500" />
          </div>
          <p className="mt-3 text-3xl font-extrabold text-slate-900">
            {counts.pending}
          </p>
        </SpotlightCard>

        <SpotlightCard className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">
              Refurbished for Reuse
            </span>
            <Wrench className="h-5 w-5 text-eco-mint" />
          </div>
          <p className="mt-3 text-3xl font-extrabold text-slate-900">
            {counts.refurbished}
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
            {counts.recycled}
          </p>
        </SpotlightCard>
      </div>

      {/* Eco Tip Banner */}
      <div className="mt-6 flex items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4">
        <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-eco-emerald" />
        <p className="text-xs leading-relaxed text-slate-700">
          <strong>Tip:</strong> Not sure whether your device can be refurbished or
          needs recycling? Click <strong>EcoAssistant AI</strong> at the bottom right
          for instant e-waste triage and safe data-wipe advice!
        </p>
      </div>

      {/* Recent Donations */}
      <div className="mt-8 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-slate-900">Recent Donations</h2>
          <Link
            to="/donor/donations"
            className="inline-flex items-center gap-1 text-xs font-bold text-eco-emerald hover:underline"
          >
            View All &amp; Track <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {loading ? (
          <p className="mt-6 text-sm text-slate-500">Loading your donations...</p>
        ) : donations.length === 0 ? (
          <div className="mt-6 rounded-xl border border-dashed border-slate-200 p-8 text-center">
            <p className="text-sm font-medium text-slate-600">
              You haven&apos;t donated any devices yet.
            </p>
            <Link
              to="/donor/donate"
              className="mt-3 inline-flex items-center gap-1.5 text-sm font-bold text-eco-emerald hover:underline"
            >
              Submit your first e-waste pickup <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        ) : (
          <div className="mt-4 divide-y divide-slate-100">
            {donations.slice(0, 5).map((d) => (
              <div
                key={d.donationId}
                className="flex flex-col justify-between gap-3 py-4 sm:flex-row sm:items-center"
              >
                <div className="flex items-center gap-3.5">
                  {d.imageUrl ? (
                    <img
                      src={d.imageUrl}
                      alt={d.deviceName}
                      className="h-12 w-12 rounded-xl object-cover border border-slate-200"
                    />
                  ) : (
                    <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 text-slate-400">
                      <Package className="h-5 w-5" />
                    </div>
                  )}
                  <div>
                    <p className="text-sm font-bold text-slate-900">
                      {d.deviceName}
                    </p>
                    <p className="text-xs text-slate-500">
                      {d.category} • {d.condition} • {formatTimestamp(d.createdAt)}
                    </p>
                  </div>
                </div>
                <StatusBadge status={d.status} />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

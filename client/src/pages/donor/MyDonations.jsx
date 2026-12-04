import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ChevronDown,
  MapPin,
  Package,
  PlusCircle,
  Radio,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  subscribeDonorDonations,
  formatTimestamp,
} from '../../firebase/firestoreHelpers';
import { isValidPickupLocation } from '../../utils/locationService';
import StatusBadge from '../../components/common/StatusBadge';
import SpotlightCard from '../../components/motion/SpotlightCard';
import Magnetic from '../../components/motion/Magnetic';
import { GlassNavGroup, GlassNavItem } from '../../components/motion/GlassNavGroup';
import LivePickupLocatorMap from '../../components/maps/LivePickupLocatorMap';

const STEPS = [
  { key: 'pending', label: 'Pending' },
  { key: 'accepted', label: 'Accepted' },
  { key: 'picked_up', label: 'Picked Up' },
  { key: 'final', label: 'Refurbished / Recycled' },
];

function getStepIndex(status) {
  if (status === 'pending') return 0;
  if (status === 'accepted') return 1;
  if (status === 'picked_up') return 2;
  if (status === 'refurbished' || status === 'recycled') return 3;
  return 0;
}

const DONATION_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'pending', label: 'Pending' },
  { id: 'in_progress', label: 'In Progress' },
  { id: 'refurbished', label: 'Refurbished' },
  { id: 'recycled', label: 'Recycled' },
];

export default function MyDonations() {
  const { firebaseUser } = useAuth();
  const [donations, setDonations] = useState([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [expandedMapIds, setExpandedMapIds] = useState({});

  const toggleMapExpand = (donation) => {
    const id = donation.donationId;
    setExpandedMapIds((prev) => {
      const current = prev[id] ?? Boolean(donation.ngoLiveLocation);
      return { ...prev, [id]: !current };
    });
  };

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

  const filteredDonations = donations.filter((d) => {
    if (statusFilter === 'all') return true;
    if (statusFilter === 'in_progress') {
      return d.status === 'accepted' || d.status === 'picked_up';
    }
    return d.status === statusFilter;
  });

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-6 sm:flex-row sm:items-center">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-eco-emerald">
            Real-Time Tracker
          </span>
          <h1 className="mt-1 text-2xl font-extrabold text-slate-900 sm:text-3xl">
            My E-Waste Donations
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Live Firestore updates as verified NGOs claim, pick up, and refurbish
            your devices.
          </p>
        </div>

        <Magnetic>
          <Link
            to="/donor/donate"
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-eco-emerald px-4 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-emerald-900"
          >
            <PlusCircle className="h-4 w-4" />
            New Donation
          </Link>
        </Magnetic>
      </div>

      {donations.length > 0 && (
        <GlassNavGroup
          hoverLayoutId="donor-filter-hover"
          activeLayoutId="donor-filter-active"
          variant="light"
          className="mt-6 flex flex-wrap gap-2"
        >
          {DONATION_FILTERS.map((f) => (
            <GlassNavItem
              key={f.id}
              id={f.id}
              isActive={statusFilter === f.id}
            >
              <button
                type="button"
                onClick={() => setStatusFilter(f.id)}
                className={`px-3.5 py-2 text-xs font-bold transition-colors ${
                  statusFilter === f.id
                    ? 'text-white'
                    : 'rounded-xl border border-slate-200/80 bg-white/70 text-slate-600 hover:text-slate-900'
                }`}
              >
                {f.label}
              </button>
            </GlassNavItem>
          ))}
        </GlassNavGroup>
      )}

      {loading ? (
        <p className="mt-8 text-sm text-slate-500">Syncing live donation status...</p>
      ) : filteredDonations.length === 0 ? (
        <div className="mt-10 rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
          <Package className="mx-auto h-10 w-10 text-slate-400" />
          <h3 className="mt-3 text-base font-bold text-slate-900">
            No donations submitted yet
          </h3>
          <p className="mt-1 text-sm text-slate-500">
            Ready to recycle or donate old tech? Submit a pickup request now.
          </p>
          <Link
            to="/donor/donate"
            className="mt-4 inline-flex items-center gap-2 rounded-xl bg-eco-emerald px-4 py-2.5 text-xs font-bold text-white"
          >
            Donate Device
          </Link>
        </div>
      ) : (
        <div className="mt-8 space-y-5">
          {filteredDonations.map((d) => {
            const activeStep = getStepIndex(d.status);
            const hasCoords = isValidPickupLocation(d.pickupLocation);
            const isMapOpen =
              hasCoords && (expandedMapIds[d.donationId] ?? Boolean(d.ngoLiveLocation));
            return (
              <SpotlightCard
                key={d.donationId}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"
              >
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                  <div className="flex items-start gap-4">
                    {d.imageUrl ? (
                      <div className="shrink-0">
                        <div className="relative">
                          <img
                            src={d.imageUrl}
                            alt={d.deviceName}
                            className="h-20 w-20 rounded-xl border border-slate-200 object-cover"
                          />
                          {Array.isArray(d.imageUrls) && d.imageUrls.length > 1 && (
                            <span className="absolute bottom-1 right-1 rounded-md bg-slate-900/75 px-1.5 py-0.5 text-[10px] font-bold text-white">
                              +{d.imageUrls.length - 1}
                            </span>
                          )}
                        </div>
                        {Array.isArray(d.imageUrls) && d.imageUrls.length > 1 && (
                          <div className="mt-1.5 flex gap-1">
                            {d.imageUrls.slice(1, 4).map((url, idx) => (
                              <img
                                key={idx}
                                src={url}
                                alt={`${d.deviceName} view ${idx + 2}`}
                                className="h-6 w-6 rounded border border-slate-200 object-cover"
                              />
                            ))}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-400">
                        <Package className="h-8 w-8" />
                      </div>
                    )}
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-lg font-bold text-slate-900">
                          {d.deviceName}
                        </h3>
                        <span className="rounded-lg bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">
                          {d.category}
                        </span>
                        {d.aiVerification?.verified && (
                          <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-eco-emerald">
                            <ShieldCheck className="h-3 w-3" />
                            AI Verified ({d.aiVerification.authenticityScore}%)
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs font-medium text-slate-500">
                        Condition: {d.condition} • Submitted{' '}
                        {formatTimestamp(d.createdAt)}
                      </p>
                      <p className="mt-2 text-sm text-slate-700">{d.description}</p>
                      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3.5 w-3.5 text-slate-400" />
                          {d.pickupAddress}
                        </span>
                        {!isValidPickupLocation(d.pickupLocation) && (
                          <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-500">
                            Text address only
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-col items-start gap-2 sm:items-end">
                    <StatusBadge status={d.status} />
                    {d.assignedNgoName && (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-600">
                        <ShieldCheck className="h-3.5 w-3.5 text-eco-mint" />
                        NGO: {d.assignedNgoName}
                      </span>
                    )}
                    {hasCoords && (
                      <button
                        type="button"
                        onClick={() => toggleMapExpand(d)}
                        className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-[11px] font-bold transition ${
                          isMapOpen
                            ? 'border-emerald-200 bg-emerald-50 text-eco-emerald'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-eco-mint hover:text-eco-emerald'
                        }`}
                      >
                        {d.ngoLiveLocation ? (
                          <Radio className="h-3.5 w-3.5 animate-pulse text-sky-600" />
                        ) : (
                          <MapPin className="h-3.5 w-3.5" />
                        )}
                        {isMapOpen
                          ? 'Hide Live Map'
                          : d.ngoLiveLocation
                          ? 'NGO Live Map'
                          : 'Track Pickup Map'}
                        <ChevronDown
                          className={`h-3 w-3 transition-transform ${
                            isMapOpen ? 'rotate-180' : ''
                          }`}
                        />
                      </button>
                    )}
                  </div>
                </div>

                {/* Expandable Real-Time Pickup Locator Map */}
                {isMapOpen && (
                  <div className="mt-5">
                    <LivePickupLocatorMap
                      donationId={d.donationId}
                      initialDonation={d}
                      compact
                    />
                  </div>
                )}

                {/* Progress Stepper */}
                <div className="mt-6 border-t border-slate-100 pt-4">
                  <div className="grid grid-cols-4 gap-2">
                    {STEPS.map((step, idx) => {
                      const reached = idx <= activeStep;
                      return (
                        <div key={step.key} className="flex flex-col gap-1.5">
                          <div
                            className={`h-2 rounded-full transition ${
                              reached ? 'bg-eco-mint' : 'bg-slate-200'
                            }`}
                          />
                          <span
                            className={`text-[11px] font-semibold ${
                              reached ? 'text-eco-emerald' : 'text-slate-400'
                            }`}
                          >
                            {step.key === 'final' && d.status === 'recycled'
                              ? 'Recycled'
                              : step.key === 'final' && d.status === 'refurbished'
                              ? 'Refurbished'
                              : step.label}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </SpotlightCard>
            );
          })}
        </div>
      )}
    </div>
  );
}

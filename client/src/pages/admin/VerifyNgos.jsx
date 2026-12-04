import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Loader2,
  Mail,
  MapPin,
  Phone,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import {
  formatTimestamp,
  getAllNgos,
  setNgoVerification,
} from '../../firebase/firestoreHelpers';
import StatusBadge from '../../components/common/StatusBadge';
import SpotlightCard from '../../components/motion/SpotlightCard';
import { GlassNavGroup, GlassNavItem } from '../../components/motion/GlassNavGroup';
import Magnetic from '../../components/motion/Magnetic';
import { useIsland } from '../../components/motion/IslandContext';

export default function VerifyNgos() {
  const { notify } = useIsland();
  const [ngos, setNgos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all');
  const [updatingUid, setUpdatingUid] = useState(null);

  const loadNgos = async () => {
    try {
      const list = await getAllNgos();
      setNgos(list);
    } catch (err) {
      console.error('[VerifyNgos] Error loading NGOs:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadNgos();
  }, []);

  const handleToggleVerification = async (ngoUid, targetState) => {
    setUpdatingUid(ngoUid);
    try {
      await setNgoVerification(ngoUid, targetState);
      setNgos((prev) =>
        prev.map((n) =>
          n.uid === ngoUid ? { ...n, isVerified: targetState } : n
        )
      );
      const targetNgo = ngos.find((n) => n.uid === ngoUid);
      notify({
        title: targetState ? 'NGO verified' : 'NGO verification revoked',
        subtitle: targetNgo?.name || 'Organization status updated.',
        type: targetState ? 'success' : 'warning',
      });
    } catch (err) {
      console.error('[VerifyNgos] Failed to update status:', err);
    } finally {
      setUpdatingUid(null);
    }
  };

  const filteredNgos = ngos.filter((n) => {
    if (filter === 'pending') return !n.isVerified;
    if (filter === 'verified') return Boolean(n.isVerified);
    return true;
  });

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-6 sm:flex-row sm:items-end">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-eco-emerald">
            NGO Verification Gate
          </span>
          <h1 className="mt-1 text-2xl font-extrabold text-slate-900 sm:text-3xl">
            Verify Refurbishment NGOs
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Approve legitimate e-waste NGOs to unlock pickup claiming and
            marketplace publishing.
          </p>
        </div>

        <GlassNavGroup
          hoverLayoutId="verify-ngos-hover"
          activeLayoutId="verify-ngos-active"
          variant="light"
          className="flex flex-wrap gap-2"
        >
          {[
            { id: 'all', label: `All (${ngos.length})` },
            {
              id: 'pending',
              label: `Pending (${ngos.filter((n) => !n.isVerified).length})`,
            },
            {
              id: 'verified',
              label: `Verified (${ngos.filter((n) => n.isVerified).length})`,
            },
          ].map((tab) => (
            <GlassNavItem key={tab.id} id={tab.id} isActive={filter === tab.id}>
              <button
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-3.5 py-2 text-xs font-bold transition-colors ${
                  filter === tab.id
                    ? 'text-white'
                    : 'rounded-xl border border-slate-200/80 bg-white/70 text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            </GlassNavItem>
          ))}
        </GlassNavGroup>
      </div>

      {loading ? (
        <p className="mt-8 text-sm text-slate-500">Loading NGO accounts...</p>
      ) : filteredNgos.length === 0 ? (
        <div className="mt-10 rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
          <ShieldCheck className="mx-auto h-10 w-10 text-slate-400" />
          <h3 className="mt-3 text-base font-bold text-slate-900">
            No NGOs in this category
          </h3>
          <p className="mt-1 text-sm text-slate-500">
            Registered NGO accounts will appear here for review.
          </p>
        </div>
      ) : (
        <div className="mt-8 space-y-4">
          {filteredNgos.map((ngo) => (
            <SpotlightCard
              key={ngo.uid}
              className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:flex-row sm:items-center"
            >
              <div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <h3 className="text-lg font-bold text-slate-900">{ngo.name}</h3>
                  <StatusBadge
                    status={ngo.isVerified ? 'verified' : 'unverified'}
                  />
                </div>
                <div className="mt-2 flex flex-wrap gap-4 text-xs text-slate-600">
                  <span className="inline-flex items-center gap-1">
                    <Mail className="h-3.5 w-3.5 text-slate-400" />
                    {ngo.email}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Phone className="h-3.5 w-3.5 text-slate-400" />
                    {ngo.phone || 'N/A'}
                  </span>
                </div>
                <p className="mt-1.5 inline-flex items-center gap-1 text-xs text-slate-500">
                  <MapPin className="h-3.5 w-3.5 text-slate-400" />
                  {ngo.address || 'No address provided'} • Registered{' '}
                  {formatTimestamp(ngo.createdAt)}
                </p>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                {ngo.isVerified ? (
                  <Magnetic maxOffset={5}>
                    <button
                      onClick={() => handleToggleVerification(ngo.uid, false)}
                      disabled={updatingUid === ngo.uid}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-xs font-bold text-red-700 hover:bg-red-100 disabled:opacity-50"
                    >
                      {updatingUid === ngo.uid ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <XCircle className="h-3.5 w-3.5" />
                      )}
                      Revoke Verification
                    </button>
                  </Magnetic>
                ) : (
                  <Magnetic maxOffset={5}>
                    <button
                      onClick={() => handleToggleVerification(ngo.uid, true)}
                      disabled={updatingUid === ngo.uid}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-eco-emerald px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-emerald-900 disabled:opacity-50"
                    >
                      {updatingUid === ngo.uid ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      )}
                      Approve &amp; Verify NGO
                    </button>
                  </Magnetic>
                )}
              </div>
            </SpotlightCard>
          ))}
        </div>
      )}
    </div>
  );
}

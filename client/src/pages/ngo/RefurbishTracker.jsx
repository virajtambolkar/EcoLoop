import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  ClipboardList,
  ExternalLink,
  Loader2,
  MapPin,
  Navigation,
  Package,
  Radio,
  Recycle,
  ShieldAlert,
  ShoppingBag,
  Truck,
  Wrench,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  addRefurbishLog,
  formatTimestamp,
  getRefurbishLogsByDonation,
  subscribeNgoDonations,
  subscribeNgoMarketplaceItems,
  updateDonationStatus,
} from '../../firebase/firestoreHelpers';
import {
  calculateDistanceKm,
  formatDistanceLabel,
  getGoogleMapsDirectionsUrl,
} from '../../utils/locationService';
import {
  useNgoLiveTracking,
  useResolvedPickupLocations,
} from '../../hooks/useNgoLiveTracking';
import NgoOriginBar from '../../components/maps/NgoOriginBar';
import NgoMarketplacePublisher from '../../components/marketplace/NgoMarketplacePublisher';
import StatusBadge from '../../components/common/StatusBadge';
import SpotlightCard from '../../components/motion/SpotlightCard';
import Magnetic from '../../components/motion/Magnetic';
import { GlassNavGroup, GlassNavItem } from '../../components/motion/GlassNavGroup';
import { useIsland } from '../../components/motion/IslandContext';
import { AnimatePresence, motion } from 'motion/react';

const TRACKER_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'accepted', label: 'Accepted' },
  { id: 'picked_up', label: 'Picked Up' },
  { id: 'refurbished', label: 'Refurbished' },
  { id: 'recycled', label: 'Recycled' },
];

export default function RefurbishTracker() {
  const { firebaseUser, userProfile, isVerified, refreshProfile } = useAuth();
  const { notify } = useIsland();
  const [donations, setDonations] = useState([]);
  const [ngoListings, setNgoListings] = useState([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [logsMap, setLogsMap] = useState({});
  const [activeLogId, setActiveLogId] = useState(null);
  const [activePublishId, setActivePublishId] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [message, setMessage] = useState({ type: '', text: '' });

  const {
    ngoCoords,
    locatingGps,
    savingLocation,
    activeLiveDonationId,
    gpsError,
    fetchNgoLocation,
    requestGpsSnapshot,
    setCustomNgoLocation,
    toggleLiveShare,
    stopLiveShare,
  } = useNgoLiveTracking({
    userProfile,
    refreshProfile,
    onNotify: notify,
  });

  const { getDonationCoords, reResolveDonations } =
    useResolvedPickupLocations(donations);

  // Form state for adding a repair log
  const [logForm, setLogForm] = useState({
    partsReplaced: '',
    repairNotes: '',
  });

  const listedByDonation = useMemo(() => {
    const map = new Map();
    for (const item of ngoListings) {
      if (item?.donationId) map.set(item.donationId, item);
    }
    return map;
  }, [ngoListings]);

  useEffect(() => {
    if (!firebaseUser?.uid) return () => {};
    const unsubDon = subscribeNgoDonations(
      firebaseUser.uid,
      (list) => {
        setDonations(list);
        setLoading(false);
      },
      () => setLoading(false)
    );
    const unsubItems = subscribeNgoMarketplaceItems(
      firebaseUser.uid,
      setNgoListings
    );
    return () => {
      unsubDon();
      unsubItems();
    };
  }, [firebaseUser?.uid]);

  const loadLogs = async (donationId) => {
    const history = await getRefurbishLogsByDonation(donationId);
    setLogsMap((prev) => ({ ...prev, [donationId]: history }));
  };

  const handleMarkPickedUp = async (donationId) => {
    if (!isVerified) return;
    setBusyId(donationId);
    setMessage({ type: '', text: '' });
    try {
      await stopLiveShare(donationId);
      await updateDonationStatus(donationId, 'picked_up');
      notify({
        title: 'Status updated',
        subtitle: 'Donation marked as Picked Up.',
        type: 'info',
      });
      setMessage({ type: 'success', text: 'Marked as Picked Up!' });
    } catch (err) {
      setMessage({ type: 'error', text: err.message });
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkRecycled = async (donationId) => {
    if (!isVerified) return;
    setBusyId(donationId);
    setMessage({ type: '', text: '' });
    try {
      await updateDonationStatus(donationId, 'recycled');
      notify({
        title: 'Responsibly recycled',
        subtitle: 'Device routed for certified material recycling.',
        type: 'success',
      });
      setMessage({
        type: 'success',
        text: 'Device routed & marked as Responsibly Recycled.',
      });
    } catch (err) {
      setMessage({ type: 'error', text: err.message });
    } finally {
      setBusyId(null);
    }
  };

  const openLogModal = async (donation) => {
    setActivePublishId(null);
    setActiveLogId(
      activeLogId === donation.donationId ? null : donation.donationId
    );
    setLogForm({ partsReplaced: '', repairNotes: '' });
    await loadLogs(donation.donationId);
  };

  const handleSaveLog = async (e, donationId) => {
    e.preventDefault();
    if (!isVerified) return;
    setBusyId(donationId);
    setMessage({ type: '', text: '' });
    try {
      await addRefurbishLog({
        donationId,
        ngoId: firebaseUser.uid,
        partsReplaced: logForm.partsReplaced.trim(),
        repairNotes: logForm.repairNotes.trim(),
      });
      await loadLogs(donationId);
      setLogForm({ partsReplaced: '', repairNotes: '' });
      notify({
        title: 'Repair log saved',
        subtitle: 'Refurbishment history updated in Firestore.',
        type: 'success',
      });
      setMessage({
        type: 'success',
        text: 'Refurbishment repair log saved to Firestore.',
      });
    } catch (err) {
      setMessage({ type: 'error', text: err.message });
    } finally {
      setBusyId(null);
    }
  };

  const openPublishPanel = (donation) => {
    setActiveLogId(null);
    setActivePublishId((prev) =>
      prev === donation.donationId ? null : donation.donationId
    );
  };

  const filteredDonations = donations.filter(
    (d) => statusFilter === 'all' || d.status === statusFilter
  );

  const handleCalculateDistances = async () => {
    await Promise.all([fetchNgoLocation(), reResolveDonations(donations)]);
  };

  const distanceSummaryText = useMemo(() => {
    if (filteredDonations.length === 0) return '';
    if (!ngoCoords) {
      return 'Click "Calculate Distances" or set your NGO workshop address to measure distances.';
    }
    const kmList = filteredDonations
      .map((d) => {
        const coords = getDonationCoords(d);
        if (!coords) return null;
        return calculateDistanceKm(
          ngoCoords.lat,
          ngoCoords.lng,
          coords.lat,
          coords.lng
        );
      })
      .filter((v) => typeof v === 'number' && Number.isFinite(v));

    if (kmList.length === 0) {
      return `Monitoring ${filteredDonations.length} device(s) — resolving pickup addresses...`;
    }
    const totalKm = kmList.reduce((sum, km) => sum + km, 0);
    const avgKm = totalKm / kmList.length;
    return `Resolved ${kmList.length}/${filteredDonations.length} device(s) • Combined radial distance: ${formatDistanceLabel(totalKm)} (avg ${formatDistanceLabel(avgKm)})`;
  }, [filteredDonations, getDonationCoords, ngoCoords]);

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-6 lg:flex-row lg:items-end">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-eco-emerald">
            NGO Workshop
          </span>
          <h1 className="mt-1 text-2xl font-extrabold text-slate-900 sm:text-3xl">
            Refurbishment &amp; Recycling Tracker
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Log diagnostics, replaced parts, or mark irreparable hardware as
            recycled. Publish ready units directly to the Marketplace.
          </p>
        </div>

        <GlassNavGroup
          hoverLayoutId="ngo-tracker-hover"
          activeLayoutId="ngo-tracker-active"
          variant="light"
          className="flex flex-wrap gap-2"
        >
          {TRACKER_FILTERS.map((f) => (
            <GlassNavItem
              key={f.id}
              id={f.id}
              isActive={statusFilter === f.id}
            >
              <button
                type="button"
                onClick={() => setStatusFilter(f.id)}
                className={`px-3 py-1.5 text-xs font-bold transition-colors ${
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
      </div>

      {!isVerified && (
        <div className="mt-6 flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
          <span>
            <strong>Verification Required:</strong> Publishing to marketplace and
            workshop actions require Admin approval (<code>isVerified: true</code>).
          </span>
        </div>
      )}

      {(message.text || gpsError) && (
        <div
          className={`mt-5 rounded-xl border p-3.5 text-xs font-semibold ${
            message.type === 'success' && !gpsError
              ? 'border-emerald-200 bg-emerald-50 text-eco-emerald'
              : 'border-red-200 bg-red-50 text-red-700'
          }`}
        >
          {gpsError || message.text}
        </div>
      )}

      <div className="mt-5">
        <NgoOriginBar
          ngoCoords={ngoCoords}
          userProfile={userProfile}
          locatingGps={locatingGps}
          savingLocation={savingLocation}
          onFetchNgoLocation={handleCalculateDistances}
          onRequestDeviceGps={requestGpsSnapshot}
          onSelectCustomLocation={setCustomNgoLocation}
          distanceSummaryText={distanceSummaryText}
        />
      </div>

      {loading ? (
        <p className="mt-8 text-sm text-slate-500">Loading assigned donations...</p>
      ) : filteredDonations.length === 0 ? (
        <div className="mt-10 rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
          <Wrench className="mx-auto h-10 w-10 text-slate-400" />
          <h3 className="mt-3 text-base font-bold text-slate-900">
            No donations in this view
          </h3>
          <p className="mt-1 text-sm text-slate-500">
            Visit Pickup Requests to claim pending e-waste from donors or switch
            filter pills above.
          </p>
        </div>
      ) : (
        <motion.div layout className="mt-8 space-y-6">
          {filteredDonations.map((d) => {
            const isTerminal =
              d.status === 'refurbished' || d.status === 'recycled';
            const logs = logsMap[d.donationId] || [];
            const coords = getDonationCoords(d);
            const isSharingLive = activeLiveDonationId === d.donationId;
            const distText =
              coords && ngoCoords
                ? formatDistanceLabel(
                    calculateDistanceKm(
                      ngoCoords.lat,
                      ngoCoords.lng,
                      coords.lat,
                      coords.lng
                    )
                  )
                : '';

            return (
              <SpotlightCard
                key={d.donationId}
                lift={false}
                className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
              >
                <div className="flex flex-col justify-between gap-4 md:flex-row md:items-start">
                  <div className="flex items-start gap-4">
                    {d.imageUrl ? (
                      <img
                        src={d.imageUrl}
                        alt={d.deviceName}
                        className="h-16 w-16 shrink-0 rounded-xl border border-slate-200 object-cover"
                      />
                    ) : (
                      <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-400">
                        <Package className="h-7 w-7" />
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
                        {distText && (
                          <span className="rounded-lg bg-sky-50 px-2 py-0.5 text-xs font-bold text-sky-700">
                            {distText} from NGO
                            {coords?.isEstimated ? ' (est.)' : ''}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500">
                        Donor: {d.donorName} • Condition: {d.condition}
                      </p>
                      <p className="mt-2 text-sm text-slate-700">{d.description}</p>
                      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3.5 w-3.5 text-slate-400" />
                          {d.pickupAddress}
                        </span>
                        {!coords ? (
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">
                            Text address only
                          </span>
                        ) : coords.isEstimated ? (
                          <span className="rounded bg-amber-100/80 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                            Est. from address
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </div>

                  <StatusBadge status={d.status} />
                </div>

                {/* Action Buttons */}
                <div className="mt-5 flex flex-wrap gap-2.5 border-t border-slate-100 pt-4">
                  {d.status === 'accepted' && (
                    <>
                      <Magnetic maxOffset={5} disabled={!isVerified}>
                        <button
                          type="button"
                          onClick={() => toggleLiveShare(d)}
                          disabled={!isVerified}
                          className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition disabled:opacity-50 ${
                            isSharingLive
                              ? 'bg-sky-600 text-white hover:bg-sky-700'
                              : 'border border-sky-200 bg-sky-50 text-sky-800 hover:bg-sky-100'
                          }`}
                        >
                          <Radio
                            className={`h-3.5 w-3.5 ${
                              isSharingLive ? 'animate-pulse' : ''
                            }`}
                          />
                          {isSharingLive
                            ? 'Stop Live Location'
                            : 'Share Live Location for Pickup'}
                        </button>
                      </Magnetic>

                      {coords && (
                        <a
                          href={getGoogleMapsDirectionsUrl(
                            coords.lat,
                            coords.lng,
                            ngoCoords
                          )}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 transition hover:border-eco-mint hover:text-eco-emerald"
                        >
                          <Navigation className="h-3.5 w-3.5" />
                          Open in Google Maps
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}

                      <Magnetic maxOffset={5} disabled={!isVerified}>
                        <button
                          onClick={() => handleMarkPickedUp(d.donationId)}
                          disabled={!isVerified || busyId === d.donationId}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
                        >
                          <Truck className="h-3.5 w-3.5" />
                          Mark Picked Up
                        </button>
                      </Magnetic>
                    </>
                  )}

                  {!isTerminal && (
                    <>
                      <Magnetic maxOffset={5} disabled={!isVerified}>
                        <button
                          onClick={() => openLogModal(d)}
                          disabled={!isVerified}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                        >
                          <ClipboardList className="h-3.5 w-3.5 text-eco-emerald" />
                          Log Repair Notes
                        </button>
                      </Magnetic>

                      <Magnetic maxOffset={5} disabled={!isVerified}>
                        <button
                          onClick={() => openPublishPanel(d)}
                          disabled={!isVerified}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-eco-emerald px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-900 disabled:opacity-50"
                        >
                          <ShoppingBag className="h-3.5 w-3.5" />
                          Publish to Marketplace
                        </button>
                      </Magnetic>

                      <Magnetic maxOffset={5} disabled={!isVerified}>
                        <button
                          onClick={() => handleMarkRecycled(d.donationId)}
                          disabled={!isVerified || busyId === d.donationId}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-teal-200 bg-teal-50 px-3.5 py-2 text-xs font-bold text-teal-800 hover:bg-teal-100 disabled:opacity-50"
                        >
                          <Recycle className="h-3.5 w-3.5" />
                          Mark Recycled
                        </button>
                      </Magnetic>
                    </>
                  )}

                  {isTerminal && (
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500">
                        <CheckCircle2 className="h-4 w-4 text-eco-mint" />
                        Workflow completed ({d.status}).
                      </span>
                      {listedByDonation.get(d.donationId) ? (
                        <Link
                          to={`/marketplace/${listedByDonation.get(d.donationId).itemId}`}
                          className="inline-flex items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-eco-emerald hover:bg-emerald-100"
                        >
                          <ShoppingBag className="h-3.5 w-3.5" />
                          View on Marketplace
                        </Link>
                      ) : (
                        <button
                          type="button"
                          onClick={() => openPublishPanel(d)}
                          disabled={!isVerified}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-eco-emerald px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-900 disabled:opacity-50"
                        >
                          <ShoppingBag className="h-3.5 w-3.5" />
                          Publish to Reuse Marketplace
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Repair Log Form & History Drawer */}
                <AnimatePresence>
                  {activeLogId === d.donationId && (
                    <motion.div
                      initial={{ opacity: 0, y: -6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4"
                    >
                    <h4 className="text-sm font-bold text-slate-900">
                      Add Refurbishment Log Entry
                    </h4>
                    <form
                      onSubmit={(e) => handleSaveLog(e, d.donationId)}
                      className="mt-3 space-y-3"
                    >
                      <input
                        type="text"
                        required
                        value={logForm.partsReplaced}
                        onChange={(e) =>
                          setLogForm((p) => ({
                            ...p,
                            partsReplaced: e.target.value,
                          }))
                        }
                        placeholder="Parts replaced (e.g., 256GB NVMe SSD, 48Wh Battery, Thermal Paste)"
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-eco-mint focus:outline-none"
                      />
                      <textarea
                        rows={2}
                        required
                        value={logForm.repairNotes}
                        onChange={(e) =>
                          setLogForm((p) => ({
                            ...p,
                            repairNotes: e.target.value,
                          }))
                        }
                        placeholder="Diagnostic tests run & repair summary..."
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-eco-mint focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={busyId === d.donationId}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-eco-emerald px-4 py-2 text-xs font-bold text-white hover:bg-emerald-900"
                      >
                        {busyId === d.donationId && (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        )}
                        Save Log Entry
                      </button>
                    </form>

                    {logs.length > 0 && (
                      <div className="mt-4 space-y-2 border-t border-slate-200 pt-3">
                        <p className="text-xs font-bold text-slate-600">
                          Previous Logs ({logs.length}):
                        </p>
                        {logs.map((l) => (
                          <div
                            key={l.logId}
                            className="rounded-lg bg-white p-2.5 text-xs border border-slate-200"
                          >
                            <div className="flex justify-between font-semibold text-slate-700">
                              <span>Parts: {l.partsReplaced}</span>
                              <span className="text-slate-400">
                                {formatTimestamp(l.updatedAt)}
                              </span>
                            </div>
                            <p className="mt-1 text-slate-600">{l.repairNotes}</p>
                          </div>
                        ))}
                      </div>
                    )}
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* Publish to Marketplace Drawer */}
                <AnimatePresence>
                  {activePublishId === d.donationId && (
                    <motion.div
                      initial={{ opacity: 0, y: -6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      className="mt-5"
                    >
                      <NgoMarketplacePublisher
                        userProfile={userProfile}
                        presetDonation={d}
                        onSuccess={(created) => {
                          setActivePublishId(null);
                          setMessage({
                            type: 'success',
                            text: `"${created.title}" published to EcoLoop Reuse Marketplace & marked Refurbished!`,
                          });
                        }}
                        onCancel={() => setActivePublishId(null)}
                      />
                    </motion.div>
                  )}
                </AnimatePresence>
              </SpotlightCard>
            );
          })}
        </motion.div>
      )}
    </div>
  );
}

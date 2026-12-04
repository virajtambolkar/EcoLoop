import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  CheckCircle2,
  ExternalLink,
  ListFilter,
  Loader2,
  Map as MapIcon,
  MapPin,
  Navigation,
  Package,
  Radio,
  ShieldAlert,
  Truck,
  User,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  claimDonation,
  formatTimestamp,
  subscribeNgoDonations,
  subscribePendingDonations,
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
import StatusBadge from '../../components/common/StatusBadge';
import SpotlightCard from '../../components/motion/SpotlightCard';
import Magnetic from '../../components/motion/Magnetic';
import { GlassNavGroup, GlassNavItem } from '../../components/motion/GlassNavGroup';
import { useIsland } from '../../components/motion/IslandContext';
import NgoOriginBar from '../../components/maps/NgoOriginBar';
import NgoPickupRadarMap from '../../components/maps/NgoPickupRadarMap';
import { AnimatePresence, motion } from 'motion/react';

const VIEW_TABS = [
  { id: 'list', label: 'List View', Icon: ListFilter },
  { id: 'radar', label: 'Map Radar', Icon: MapIcon },
];

export default function PickupRequests() {
  const { firebaseUser, userProfile, isVerified, refreshProfile } = useAuth();
  const { notify } = useIsland();
  const [searchParams, setSearchParams] = useSearchParams();

  const initialView = searchParams.get('view') === 'radar' ? 'radar' : 'list';
  const [viewMode, setViewMode] = useState(initialView);

  const [pending, setPending] = useState([]);
  const [myAccepted, setMyAccepted] = useState([]);
  const [loading, setLoading] = useState(true);
  const [claimingId, setClaimingId] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [feedback, setFeedback] = useState({ type: '', text: '' });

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

  const combinedDonations = useMemo(
    () => [...myAccepted, ...pending],
    [myAccepted, pending]
  );

  const { getDonationCoords, reResolveDonations } =
    useResolvedPickupLocations(combinedDonations);

  const handleCalculateAllDistances = async () => {
    await Promise.all([
      fetchNgoLocation(),
      reResolveDonations(combinedDonations),
    ]);
  };

  const distanceSummaryText = useMemo(() => {
    if (combinedDonations.length === 0) return '';
    if (!ngoCoords) {
      return 'Click "Calculate Distances" or set your NGO workshop address to measure pickup distances.';
    }
    const kmList = combinedDonations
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
      return `Monitoring ${combinedDonations.length} pickup(s) — resolving pickup addresses...`;
    }
    const totalKm = kmList.reduce((sum, km) => sum + km, 0);
    const avgKm = totalKm / kmList.length;
    return `Resolved ${kmList.length}/${combinedDonations.length} pickup(s) • Combined radial distance: ${formatDistanceLabel(totalKm)} (avg ${formatDistanceLabel(avgKm)})`;
  }, [combinedDonations, getDonationCoords, ngoCoords]);

  useEffect(() => {
    if (searchParams.get('view') === 'radar') {
      setViewMode('radar');
    }
  }, [searchParams]);

  useEffect(() => {
    const unsubPending = subscribePendingDonations(
      (list) => {
        setPending(list);
        setLoading(false);
      },
      () => setLoading(false)
    );
    const unsubMine = firebaseUser?.uid
      ? subscribeNgoDonations(firebaseUser.uid, (list) => {
          setMyAccepted(list.filter((d) => d.status === 'accepted'));
        })
      : () => {};

    return () => {
      unsubPending();
      unsubMine();
    };
  }, [firebaseUser?.uid]);

  const switchViewMode = (mode) => {
    setViewMode(mode);
    setSearchParams(mode === 'radar' ? { view: 'radar' } : {});
  };

  const handleClaim = async (donationId) => {
    setFeedback({ type: '', text: '' });
    if (!isVerified) {
      setFeedback({
        type: 'error',
        text: 'Your NGO account must be verified by an Admin before claiming pickups.',
      });
      return;
    }

    setClaimingId(donationId);
    try {
      await claimDonation(donationId, userProfile);
      notify({
        title: 'Pickup claimed',
        subtitle: 'Added to your active NGO pickup queue.',
        type: 'success',
      });
      setFeedback({
        type: 'success',
        text: 'Pickup claimed! Share your live GPS or launch Google Maps directions below.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err.message || 'Could not claim pickup.',
      });
    } finally {
      setClaimingId(null);
    }
  };

  const handleMarkPickedUp = async (donationId) => {
    if (!isVerified) return;
    setBusyId(donationId);
    setFeedback({ type: '', text: '' });
    try {
      await stopLiveShare(donationId);
      await updateDonationStatus(donationId, 'picked_up');
      notify({
        title: 'Marked Picked Up',
        subtitle: 'Device collected cleanly—ready for Refurbish Tracker.',
        type: 'success',
      });
      setFeedback({
        type: 'success',
        text: 'Pickup completed! Manage repairs in your Refurbish Tracker.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err.message || 'Could not update pickup status.',
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-6 sm:flex-row sm:items-end">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-eco-emerald">
            NGO Pickup Queue &amp; Live Radar
          </span>
          <h1 className="mt-1 text-2xl font-extrabold text-slate-900 sm:text-3xl">
            Available E-Waste Pickup Requests
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Browse local pending donations, claim nearby pickups on the radar map,
            and stream live arrival coordinates to donors.
          </p>
        </div>

        {/* List View / Map Radar Toggle */}
        <GlassNavGroup
          hoverLayoutId="ngo-pickup-view-hover"
          activeLayoutId="ngo-pickup-view-active"
          variant="light"
          className="inline-flex self-start rounded-2xl border border-slate-200/80 bg-slate-100/80 p-1 sm:self-auto"
        >
          {VIEW_TABS.map(({ id, label, Icon }) => {
            const active = viewMode === id;
            return (
              <GlassNavItem key={id} id={id} isActive={active}>
                <button
                  type="button"
                  onClick={() => switchViewMode(id)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold transition-colors ${
                    active ? 'text-white' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{label}</span>
                </button>
              </GlassNavItem>
            );
          })}
        </GlassNavGroup>
      </div>

      {!isVerified && (
        <div className="mt-6 flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
          <div>
            <p className="font-bold">NGO Verification Gate Active</p>
            <p className="mt-0.5 text-xs">
              Claim buttons are disabled until an Admin sets{' '}
              <code>isVerified: true</code> for your NGO account.
            </p>
          </div>
        </div>
      )}

      {(feedback.text || gpsError) && (
        <div
          className={`mt-5 rounded-xl border p-3.5 text-xs font-semibold ${
            feedback.type === 'success' && !gpsError
              ? 'border-emerald-200 bg-emerald-50 text-eco-emerald'
              : 'border-red-200 bg-red-50 text-red-700'
          }`}
        >
          {gpsError || feedback.text}
        </div>
      )}

      <div className="mt-5">
        <NgoOriginBar
          ngoCoords={ngoCoords}
          userProfile={userProfile}
          locatingGps={locatingGps}
          savingLocation={savingLocation}
          onFetchNgoLocation={handleCalculateAllDistances}
          onRequestDeviceGps={requestGpsSnapshot}
          onSelectCustomLocation={setCustomNgoLocation}
          distanceSummaryText={distanceSummaryText}
        />
      </div>

      {/* Active Claimed Pickups Strip (Live GPS Broadcast & Google Maps) */}
      {myAccepted.length > 0 && viewMode === 'list' && (
        <div className="mt-6 rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-eco-emerald">
                My Active Accepted Pickups ({myAccepted.length})
              </p>
              <p className="text-xs text-slate-600">
                Broadcast live arrival GPS to the donor or launch turn-by-turn directions.
              </p>
            </div>
          </div>

          <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
            {myAccepted.map((d) => {
              const coords = getDonationCoords(d);
              const isSharing = activeLiveDonationId === d.donationId;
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
                <div
                  key={d.donationId}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-emerald-200/80 bg-white p-3.5 shadow-sm"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-bold text-slate-900">
                        {d.deviceName}
                      </p>
                      <StatusBadge status={d.status} />
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      Donor: <span className="font-semibold text-slate-700">{d.donorName}</span>
                      {distText ? ` • ${distText} from NGO` : ''}
                      {coords?.isEstimated ? ' (Est. from address)' : ''}
                    </p>
                    <p className="mt-1 flex items-start gap-1 text-xs text-slate-600">
                      <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-eco-emerald" />
                      <span>
                        {d.pickupLocation?.formattedAddress || d.pickupAddress}
                      </span>
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={!isVerified}
                      onClick={() => toggleLiveShare(d)}
                      className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition ${
                        isSharing
                          ? 'bg-sky-600 text-white hover:bg-sky-700'
                          : 'border border-sky-200 bg-sky-50 text-sky-800 hover:bg-sky-100'
                      }`}
                    >
                      <Radio className={`h-3.5 w-3.5 ${isSharing ? 'animate-pulse' : ''}`} />
                      {isSharing
                        ? 'Stop Sharing Live Location'
                        : 'Share Live Location'}
                    </button>

                    <button
                      type="button"
                      disabled={!isVerified || busyId === d.donationId}
                      onClick={() => handleMarkPickedUp(d.donationId)}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-bold text-white transition hover:bg-indigo-700 disabled:opacity-50"
                    >
                      {busyId === d.donationId ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      )}
                      Mark Picked Up
                    </button>

                    {coords && (
                      <a
                        href={getGoogleMapsDirectionsUrl(
                          coords.lat,
                          coords.lng,
                          ngoCoords
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 transition hover:border-eco-mint hover:text-eco-emerald"
                      >
                        <Navigation className="h-3.5 w-3.5" />
                        Google Maps
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {viewMode === 'radar' ? (
        <div className="mt-6">
          <NgoPickupRadarMap
            ngoCoords={ngoCoords}
            onRequestNgoGps={requestGpsSnapshot}
            locatingNgo={locatingGps}
            activeLiveDonationId={activeLiveDonationId}
            onToggleLiveShare={toggleLiveShare}
            onClaimPickup={handleClaim}
            onMarkPickedUp={handleMarkPickedUp}
            claimingId={claimingId}
            busyId={busyId}
            getDonationCoords={getDonationCoords}
          />
        </div>
      ) : loading ? (
        <p className="mt-8 text-sm text-slate-500">Loading pending pickups...</p>
      ) : pending.length === 0 ? (
        <div className="mt-10 rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
          <Truck className="mx-auto h-10 w-10 text-slate-400" />
          <h3 className="mt-3 text-base font-bold text-slate-900">
            No pending pickups right now
          </h3>
          <p className="mt-1 text-sm text-slate-500">
            New donor submissions appear here in real time.
          </p>
        </div>
      ) : (
        <div className="mt-6 space-y-4">
          <motion.div layout className="grid grid-cols-1 gap-5 md:grid-cols-2">
            <AnimatePresence>
              {pending.map((d) => {
                const coords = getDonationCoords(d);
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
                  <motion.div
                    key={d.donationId}
                    layout
                    initial={{ opacity: 0, scale: 0.98 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.96 }}
                  >
                    <SpotlightCard className="flex h-full flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                      <div>
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-start gap-3.5">
                            {d.imageUrl ? (
                              <div className="shrink-0">
                                <div className="relative">
                                  <img
                                    src={d.imageUrl}
                                    alt={d.deviceName}
                                    className="h-16 w-16 rounded-xl border border-slate-200 object-cover"
                                  />
                                  {Array.isArray(d.imageUrls) &&
                                    d.imageUrls.length > 1 && (
                                      <span className="absolute bottom-1 right-1 rounded bg-slate-900/80 px-1 py-0.5 text-[9px] font-bold text-white">
                                        {d.imageUrls.length} photos
                                      </span>
                                    )}
                                </div>
                                {Array.isArray(d.imageUrls) &&
                                  d.imageUrls.length > 1 && (
                                    <div className="mt-1 flex gap-1">
                                      {d.imageUrls.slice(1, 4).map((url, idx) => (
                                        <img
                                          key={idx}
                                          src={url}
                                          alt={`${d.deviceName} ${idx + 2}`}
                                          className="h-5 w-5 rounded border border-slate-200 object-cover"
                                        />
                                      ))}
                                    </div>
                                  )}
                              </div>
                            ) : (
                              <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-400">
                                <Package className="h-7 w-7" />
                              </div>
                            )}
                            <div>
                              <h3 className="text-base font-bold text-slate-900">
                                {d.deviceName}
                              </h3>
                              <p className="mt-0.5 text-xs font-medium text-slate-500">
                                {d.category} • {d.condition}
                              </p>
                              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                                {d.aiVerification?.verified && (
                                  <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-eco-emerald">
                                    AI Real-Photo Verified (
                                    {d.aiVerification.authenticityScore}%)
                                  </span>
                                )}
                                {distText && (
                                  <span className="inline-flex items-center gap-1 rounded bg-sky-50 px-1.5 py-0.5 text-[10px] font-bold text-sky-700">
                                    {distText} from NGO
                                    {coords?.isEstimated ? ' (est.)' : ''}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                          <StatusBadge status={d.status} />
                        </div>

                        <p className="mt-3 text-sm text-slate-700">
                          {d.description}
                        </p>

                        <div className="mt-4 space-y-1.5 rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
                          <p className="flex items-center gap-1.5">
                            <User className="h-3.5 w-3.5 text-slate-400" />
                            Donor:{' '}
                            <span className="font-semibold">{d.donorName}</span>{' '}
                            • {formatTimestamp(d.createdAt)}
                          </p>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="flex items-start gap-1.5">
                              <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                              <span>{d.pickupAddress}</span>
                            </p>
                            {!coords ? (
                              <span className="rounded bg-slate-200/70 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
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

                      <div className="mt-5 flex flex-col gap-2 sm:flex-row">
                        <Magnetic className="flex-1" disabled={!isVerified}>
                          <button
                            onClick={() => handleClaim(d.donationId)}
                            disabled={!isVerified || claimingId === d.donationId}
                            className="flex w-full items-center justify-center gap-2 rounded-xl bg-eco-emerald py-2.5 text-sm font-bold text-white transition hover:bg-emerald-900 disabled:cursor-not-allowed disabled:bg-slate-300"
                          >
                            {claimingId === d.donationId ? (
                              <>
                                <Loader2 className="h-4 w-4 animate-spin" />
                                Claiming Pickup...
                              </>
                            ) : (
                              <>
                                <Truck className="h-4 w-4" />
                                {isVerified
                                  ? 'Claim Pickup Request'
                                  : 'Verification Required'}
                              </>
                            )}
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
                            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-bold text-slate-700 transition hover:border-eco-mint hover:text-eco-emerald"
                          >
                            <Navigation className="h-3.5 w-3.5" />
                            Maps
                          </a>
                        )}
                      </div>
                    </SpotlightCard>
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </motion.div>
        </div>
      )}
    </div>
  );
}

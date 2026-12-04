import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Loader2,
  MapPin,
  Navigation,
  Package,
  Radio,
  Truck,
  User,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  claimDonation,
  subscribeNgoDonations,
  subscribePendingDonations,
  updateDonationStatus,
} from '../../firebase/firestoreHelpers';
import {
  useNgoLiveTracking,
  useResolvedPickupLocations,
} from '../../hooks/useNgoLiveTracking';
import {
  calculateDistanceKm,
  DEFAULT_MAP_CENTER,
  DEFAULT_MAP_ZOOM,
  formatDistanceLabel,
  getGoogleMapsDirectionsUrl,
  isValidPickupLocation,
} from '../../utils/locationService';
import StatusBadge from '../common/StatusBadge';

function RadarBoundsController({ useMapHook, points, ngoPoint, fitTrigger }) {
  const map = useMapHook();
  const hasFittedRef = useRef(false);

  useEffect(() => {
    const allPts = [...points, ...(ngoPoint ? [ngoPoint] : [])];
    if (allPts.length === 0) return;

    if (!hasFittedRef.current || fitTrigger > 0) {
      hasFittedRef.current = true;
      if (allPts.length === 1) {
        map.setView(allPts[0], 14);
      } else {
        map.fitBounds(allPts, { padding: [45, 45], maxZoom: 15 });
      }
    }
  }, [map, points, ngoPoint, fitTrigger]);

  return null;
}

export default function NgoPickupRadarMap({
  ngoCoords = null,
  activeLiveDonationId = null,
  onToggleLiveShare,
  onClaimPickup,
  onMarkPickedUp,
  claimingId: externalClaimingId = null,
  busyId: externalBusyId = null,
  getDonationCoords: externalGetCoords = null,
}) {
  const { firebaseUser, userProfile, isVerified, refreshProfile } = useAuth();
  const [mapLibs, setMapLibs] = useState(null);
  const [pendingList, setPendingList] = useState([]);
  const [claimedList, setClaimedList] = useState([]);
  const [internalClaimingId, setInternalClaimingId] = useState(null);
  const [internalBusyId, setInternalBusyId] = useState(null);
  const [fitTrigger, setFitTrigger] = useState(0);

  const fallbackTracking = useNgoLiveTracking({ userProfile, refreshProfile });

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    let active = true;
    Promise.all([
      import('react-leaflet'),
      import('../../utils/leafletSetup'),
    ]).then(([rl, setup]) => {
      if (active) setMapLibs({ rl, setup });
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const unsubPending = subscribePendingDonations((list) => {
      setPendingList(list);
    });
    const unsubMine = firebaseUser?.uid
      ? subscribeNgoDonations(firebaseUser.uid, (list) => {
          setClaimedList(list.filter((d) => d.status === 'accepted'));
        })
      : () => {};

    return () => {
      unsubPending();
      unsubMine();
    };
  }, [firebaseUser?.uid]);

  const effectiveNgoCoords = ngoCoords || fallbackTracking.ngoCoords;
  const activeClaimingId = externalClaimingId ?? internalClaimingId;
  const activeBusyId = externalBusyId ?? internalBusyId;

  // Merge pending + accepted donations safely without duplicates
  const radarDonations = useMemo(() => {
    const map = new Map();
    for (const d of pendingList) map.set(d.donationId, d);
    for (const d of claimedList) map.set(d.donationId, d);
    return Array.from(map.values());
  }, [pendingList, claimedList]);

  const { getDonationCoords: internalGetCoords } =
    useResolvedPickupLocations(radarDonations);
  const resolveDonationCoords = externalGetCoords || internalGetCoords;

  const handleClaim = async (donationId) => {
    if (onClaimPickup) {
      await onClaimPickup(donationId);
      return;
    }
    if (!isVerified) return;
    setInternalClaimingId(donationId);
    try {
      await claimDonation(donationId, userProfile);
    } finally {
      setInternalClaimingId(null);
    }
  };

  const handlePickedUp = async (donationId) => {
    if (onMarkPickedUp) {
      await onMarkPickedUp(donationId);
      return;
    }
    if (!isVerified) return;
    setInternalBusyId(donationId);
    try {
      await updateDonationStatus(donationId, 'picked_up');
    } finally {
      setInternalBusyId(null);
    }
  };

  const pendingIcon = useMemo(
    () => (mapLibs ? mapLibs.setup.createPendingPickupIcon() : null),
    [mapLibs]
  );
  const claimedIcon = useMemo(
    () => (mapLibs ? mapLibs.setup.createClaimedPickupIcon() : null),
    [mapLibs]
  );
  const ngoIcon = useMemo(
    () => (mapLibs ? mapLibs.setup.createNgoLiveIcon() : null),
    [mapLibs]
  );

  const mappedItems = useMemo(
    () =>
      radarDonations
        .map((d) => ({ donation: d, coords: resolveDonationCoords(d) }))
        .filter((entry) => isValidPickupLocation(entry.coords)),
    [radarDonations, resolveDonationCoords]
  );

  const unresolvedCount = radarDonations.length - mappedItems.length;

  const pinPoints = useMemo(
    () =>
      mappedItems.map((entry) => [
        Number(entry.coords.lat),
        Number(entry.coords.lng),
      ]),
    [mappedItems]
  );

  const ngoPoint = isValidPickupLocation(effectiveNgoCoords)
    ? [Number(effectiveNgoCoords.lat), Number(effectiveNgoCoords.lng)]
    : null;

  const activeRouteEntry = useMemo(
    () =>
      mappedItems.find(
        (entry) => entry.donation.donationId === activeLiveDonationId
      ) || null,
    [mappedItems, activeLiveDonationId]
  );

  const pendingPinnedCount = mappedItems.filter(
    (entry) => entry.donation.status === 'pending'
  ).length;
  const acceptedPinnedCount = mappedItems.filter(
    (entry) => entry.donation.status === 'accepted'
  ).length;

  return (
    <div className="space-y-3">
      {/* Radar Legend & Fit Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 font-bold text-amber-800 ring-1 ring-amber-200">
            <span className="h-2 w-2 rounded-full bg-amber-500" />
            Pending ({pendingPinnedCount})
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 font-bold text-eco-emerald ring-1 ring-emerald-200">
            <span className="h-2 w-2 rounded-full bg-eco-mint" />
            My Accepted ({acceptedPinnedCount})
          </span>
          {ngoPoint && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-50 px-2.5 py-1 font-bold text-sky-800 ring-1 ring-sky-200">
              <span className="h-2 w-2 rounded-full bg-sky-500" />
              NGO Origin
            </span>
          )}
          {unresolvedCount > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-600">
              {unresolvedCount} pending address lookup
            </span>
          )}
        </div>

        {mappedItems.length > 0 && (
          <button
            type="button"
            onClick={() => setFitTrigger((n) => n + 1)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 transition hover:bg-slate-100"
          >
            <MapPin className="h-3.5 w-3.5 text-eco-emerald" />
            Fit All Pins
          </button>
        )}
      </div>

      {/* Radar Map Canvas */}
      <div className="relative h-[470px] w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 shadow-sm">
        {mapLibs ? (
          (() => {
            const { MapContainer, TileLayer, Marker, Popup, Polyline, useMap } =
              mapLibs.rl;
            return (
              <MapContainer
                center={[DEFAULT_MAP_CENTER.lat, DEFAULT_MAP_CENTER.lng]}
                zoom={DEFAULT_MAP_ZOOM}
                scrollWheelZoom
                className="h-full w-full"
              >
                <TileLayer
                  attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                  url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                />
                <RadarBoundsController
                  useMapHook={useMap}
                  points={pinPoints}
                  ngoPoint={ngoPoint}
                  fitTrigger={fitTrigger}
                />

                {ngoPoint && ngoIcon && (
                  <Marker position={ngoPoint} icon={ngoIcon}>
                    <Popup>
                      <div className="text-xs">
                        <p className="font-bold text-slate-900">
                          {userProfile?.name || 'NGO Location'}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-600">
                          {effectiveNgoCoords?.label || 'Active NGO origin'}
                        </p>
                      </div>
                    </Popup>
                  </Marker>
                )}

                {ngoPoint && activeRouteEntry && (
                  <Polyline
                    positions={[
                      ngoPoint,
                      [
                        Number(activeRouteEntry.coords.lat),
                        Number(activeRouteEntry.coords.lng),
                      ],
                    ]}
                    pathOptions={{
                      color: '#065F46',
                      weight: 3.5,
                      dashArray: '8 8',
                      opacity: 0.85,
                    }}
                  />
                )}

                {mappedItems.map(({ donation: d, coords }) => {
                  const lat = Number(coords.lat);
                  const lng = Number(coords.lng);
                  const isClaimed = d.status === 'accepted';
                  const icon = isClaimed ? claimedIcon : pendingIcon;
                  if (!icon) return null;

                  const distKm = ngoPoint
                    ? calculateDistanceKm(ngoPoint[0], ngoPoint[1], lat, lng)
                    : null;
                  const distText = formatDistanceLabel(distKm);
                  const isLiveSharing = activeLiveDonationId === d.donationId;

                  return (
                    <Marker key={d.donationId} position={[lat, lng]} icon={icon}>
                      <Popup maxWidth={290} minWidth={240}>
                        <div className="space-y-2.5 text-xs">
                          <div className="flex items-start gap-2.5">
                            {d.imageUrl ? (
                              <img
                                src={d.imageUrl}
                                alt={d.deviceName}
                                className="h-12 w-12 shrink-0 rounded-lg border border-slate-200 object-cover"
                              />
                            ) : (
                              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-400">
                                <Package className="h-5 w-5" />
                              </div>
                            )}
                            <div className="min-w-0 flex-1">
                              <p className="font-bold text-slate-900">
                                {d.deviceName}
                              </p>
                              <p className="text-[11px] text-slate-500">
                                {d.category} • {d.condition}
                              </p>
                              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                                <StatusBadge status={d.status} />
                                {distText && (
                                  <span className="rounded-md bg-sky-50 px-1.5 py-0.5 text-[10px] font-bold text-sky-700">
                                    {distText} from NGO
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="space-y-1 rounded-lg bg-slate-50 p-2 text-[11px] text-slate-600">
                            <p className="flex items-center gap-1">
                              <User className="h-3 w-3 shrink-0 text-slate-400" />
                              <span className="font-semibold text-slate-800">
                                {d.donorName}
                              </span>
                            </p>
                            <p className="flex items-start gap-1">
                              <MapPin className="mt-0.5 h-3 w-3 shrink-0 text-slate-400" />
                              <span>
                                {coords.formattedAddress || d.pickupAddress}
                              </span>
                            </p>
                            {coords.isEstimated && (
                              <p className="text-[10px] font-medium text-amber-700">
                                Coordinates resolved from pickup address
                              </p>
                            )}
                          </div>

                          <div className="flex flex-col gap-1.5">
                            {!isClaimed ? (
                              <button
                                type="button"
                                disabled={
                                  !isVerified || activeClaimingId === d.donationId
                                }
                                onClick={() => handleClaim(d.donationId)}
                                className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-eco-emerald py-2 text-[11px] font-bold text-white transition hover:bg-emerald-900 disabled:cursor-not-allowed disabled:bg-slate-300"
                              >
                                {activeClaimingId === d.donationId ? (
                                  <>
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                    Claiming...
                                  </>
                                ) : (
                                  <>
                                    <Truck className="h-3.5 w-3.5" />
                                    {isVerified
                                      ? 'Claim Pickup'
                                      : 'Verification Required'}
                                  </>
                                )}
                              </button>
                            ) : (
                              <>
                                {onToggleLiveShare && (
                                  <button
                                    type="button"
                                    disabled={!isVerified}
                                    onClick={() => onToggleLiveShare(d)}
                                    className={`flex w-full items-center justify-center gap-1.5 rounded-lg py-2 text-[11px] font-bold transition ${
                                      isLiveSharing
                                        ? 'bg-sky-600 text-white hover:bg-sky-700'
                                        : 'border border-sky-200 bg-sky-50 text-sky-800 hover:bg-sky-100'
                                    }`}
                                  >
                                    <Radio
                                      className={`h-3.5 w-3.5 ${
                                        isLiveSharing ? 'animate-pulse' : ''
                                      }`}
                                    />
                                    {isLiveSharing
                                      ? 'Stop Sharing Live Location'
                                      : 'Share Live Location'}
                                  </button>
                                )}

                                <button
                                  type="button"
                                  disabled={
                                    !isVerified || activeBusyId === d.donationId
                                  }
                                  onClick={() => handlePickedUp(d.donationId)}
                                  className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-indigo-600 py-2 text-[11px] font-bold text-white transition hover:bg-indigo-700 disabled:opacity-50"
                                >
                                  {activeBusyId === d.donationId ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  ) : (
                                    <CheckCircle2 className="h-3.5 w-3.5" />
                                  )}
                                  Mark Picked Up
                                </button>
                              </>
                            )}

                            <a
                              href={getGoogleMapsDirectionsUrl(
                                lat,
                                lng,
                                effectiveNgoCoords
                              )}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white py-2 text-[11px] font-bold text-slate-700 transition hover:border-eco-mint hover:text-eco-emerald"
                            >
                              <Navigation className="h-3 w-3" />
                              Navigate (Google Maps)
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          </div>
                        </div>
                      </Popup>
                    </Marker>
                  );
                })}
              </MapContainer>
            );
          })()
        ) : (
          <div className="flex h-full items-center justify-center text-xs text-slate-500">
            Loading NGO pickup radar map...
          </div>
        )}

        {mapLibs && mappedItems.length === 0 && (
          <div className="pointer-events-none absolute inset-x-4 top-4 z-[25] flex justify-center">
            <div className="liquid-glass rounded-full px-4 py-1.5 text-xs font-semibold text-slate-700 shadow-sm">
              No active pickups on radar yet — pending &amp; claimed pins appear live
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

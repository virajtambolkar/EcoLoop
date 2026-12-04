import { useEffect, useMemo, useState } from 'react';
import {
  MapPin,
  Navigation,
  Radio,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import {
  formatTimestamp,
  subscribeDonationById,
} from '../../firebase/firestoreHelpers';
import {
  calculateDistanceKm,
  formatDistanceLabel,
  getGoogleMapsDirectionsUrl,
  isValidPickupLocation,
} from '../../utils/locationService';
import StatusBadge from '../common/StatusBadge';

function FitBoundsController({ useMapHook, donorPos, ngoPos }) {
  const map = useMapHook();

  useEffect(() => {
    if (!donorPos) return;
    if (ngoPos) {
      map.fitBounds([donorPos, ngoPos], {
        padding: [48, 48],
        maxZoom: 15,
      });
    } else {
      map.setView(donorPos, 15);
    }
  }, [map, donorPos?.[0], donorPos?.[1], ngoPos?.[0], ngoPos?.[1]]);

  return null;
}

export default function LivePickupLocatorMap({
  donationId,
  initialDonation = null,
  compact = false,
}) {
  const [mapLibs, setMapLibs] = useState(null);
  const [liveDonation, setLiveDonation] = useState(initialDonation);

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
    if (initialDonation && !liveDonation) {
      setLiveDonation(initialDonation);
    }
  }, [initialDonation, liveDonation]);

  useEffect(() => {
    if (!donationId) return () => {};
    const unsub = subscribeDonationById(donationId, (docData) => {
      if (docData) setLiveDonation(docData);
    });
    return () => unsub();
  }, [donationId]);

  const donorIcon = useMemo(() => {
    if (!mapLibs) return null;
    const isActive =
      liveDonation?.status === 'pending' || liveDonation?.status === 'accepted';
    return mapLibs.setup.createDonorPickupIcon({ pulse: isActive });
  }, [mapLibs, liveDonation?.status]);

  const ngoIcon = useMemo(() => {
    if (!mapLibs) return null;
    return mapLibs.setup.createNgoLiveIcon();
  }, [mapLibs]);

  if (!liveDonation) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-500">
        Syncing live pickup locator...
      </div>
    );
  }

  const hasPickupCoords = isValidPickupLocation(liveDonation.pickupLocation);
  const hasNgoCoords = isValidPickupLocation(liveDonation.ngoLiveLocation);

  if (!hasPickupCoords) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
        <div className="flex items-start gap-2.5">
          <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
          <div>
            <span className="inline-flex items-center rounded-md bg-slate-200/80 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-slate-700">
              Text address only
            </span>
            <p className="mt-1 font-medium text-slate-700">
              {liveDonation.pickupAddress}
            </p>
          </div>
        </div>
        <StatusBadge status={liveDonation.status} />
      </div>
    );
  }

  const donorPos = [
    Number(liveDonation.pickupLocation.lat),
    Number(liveDonation.pickupLocation.lng),
  ];
  const ngoPos = hasNgoCoords
    ? [
        Number(liveDonation.ngoLiveLocation.lat),
        Number(liveDonation.ngoLiveLocation.lng),
      ]
    : null;

  const distanceKm = ngoPos
    ? calculateDistanceKm(donorPos[0], donorPos[1], ngoPos[0], ngoPos[1])
    : null;
  const distanceText = formatDistanceLabel(distanceKm);

  const statusPillLabel =
    liveDonation.status === 'pending'
      ? 'Pending NGO Claim'
      : liveDonation.status === 'accepted'
      ? `Accepted by ${liveDonation.assignedNgoName || 'Verified NGO'}`
      : liveDonation.status === 'picked_up'
      ? 'Picked Up by NGO'
      : liveDonation.status === 'refurbished'
      ? 'Refurbished'
      : 'Responsibly Recycled';

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      {/* Real-Time Status & Telemetry Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/90 px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100/80 px-2.5 py-1 text-[11px] font-bold text-eco-emerald">
            <span className="h-2 w-2 animate-pulse rounded-full bg-eco-mint" />
            {statusPillLabel}
          </span>
          {ngoPos && (
            <span className="inline-flex items-center gap-1 rounded-full bg-sky-100 px-2.5 py-1 text-[11px] font-bold text-sky-800">
              <Radio className="h-3 w-3 animate-pulse text-sky-600" />
              NGO En Route {distanceText ? `• ${distanceText} away` : ''}
            </span>
          )}
        </div>

        <a
          href={getGoogleMapsDirectionsUrl(donorPos[0], donorPos[1])}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 transition hover:border-eco-mint hover:text-eco-emerald"
        >
          <Navigation className="h-3 w-3" />
          Open in Google Maps
        </a>
      </div>

      {/* Live Map */}
      <div className={`relative w-full bg-slate-100 ${compact ? 'h-56' : 'h-72'}`}>
        {mapLibs ? (
          (() => {
            const { MapContainer, TileLayer, Marker, Popup, Polyline, useMap } =
              mapLibs.rl;
            return (
              <MapContainer
                center={donorPos}
                zoom={15}
                scrollWheelZoom={false}
                className="h-full w-full"
              >
                <TileLayer
                  attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                  url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                />
                <FitBoundsController
                  useMapHook={useMap}
                  donorPos={donorPos}
                  ngoPos={ngoPos}
                />

                {donorIcon && (
                  <Marker position={donorPos} icon={donorIcon}>
                    <Popup>
                      <div className="min-w-[180px] space-y-1 text-xs">
                        <p className="font-bold text-slate-900">
                          {liveDonation.deviceName}
                        </p>
                        <p className="text-[11px] text-slate-600">
                          {liveDonation.pickupLocation.formattedAddress ||
                            liveDonation.pickupAddress}
                        </p>
                        <div className="pt-1">
                          <StatusBadge status={liveDonation.status} />
                        </div>
                      </div>
                    </Popup>
                  </Marker>
                )}

                {ngoPos && ngoIcon && (
                  <>
                    <Marker position={ngoPos} icon={ngoIcon}>
                      <Popup>
                        <div className="min-w-[180px] space-y-1 text-xs">
                          <p className="flex items-center gap-1 font-bold text-slate-900">
                            <Truck className="h-3.5 w-3.5 text-sky-600" />
                            {liveDonation.assignedNgoName || 'Verified NGO Team'}
                          </p>
                          <p className="text-[11px] text-slate-600">
                            Live pickup vehicle location
                            {distanceText ? ` • ${distanceText} away` : ''}
                          </p>
                          {liveDonation.ngoLiveLocation?.updatedAt && (
                            <p className="text-[10px] text-slate-400">
                              Updated:{' '}
                              {formatTimestamp(
                                liveDonation.ngoLiveLocation.updatedAt
                              )}
                            </p>
                          )}
                        </div>
                      </Popup>
                    </Marker>
                    <Polyline
                      positions={[ngoPos, donorPos]}
                      pathOptions={{
                        color: '#065F46',
                        weight: 3.5,
                        dashArray: '8 8',
                        opacity: 0.85,
                      }}
                    />
                  </>
                )}
              </MapContainer>
            );
          })()
        ) : (
          <div className="flex h-full items-center justify-center text-xs text-slate-500">
            Loading live pickup locator...
          </div>
        )}
      </div>

      {/* Footer Address Summary */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-[11px] text-slate-600">
        <span className="flex items-center gap-1.5">
          <MapPin className="h-3.5 w-3.5 text-eco-emerald" />
          <span className="font-medium">
            {liveDonation.pickupLocation.formattedAddress ||
              liveDonation.pickupAddress}
          </span>
        </span>
        {liveDonation.assignedNgoName && (
          <span className="inline-flex items-center gap-1 font-semibold text-eco-emerald">
            <ShieldCheck className="h-3.5 w-3.5" />
            {liveDonation.assignedNgoName}
          </span>
        )}
      </div>
    </div>
  );
}

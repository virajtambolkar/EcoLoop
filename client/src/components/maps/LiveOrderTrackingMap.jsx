import { useEffect, useMemo, useState } from 'react';
import { MapPin, Navigation, Radio, Truck } from 'lucide-react';
import {
  formatTimestamp,
  subscribeOrderById,
} from '../../firebase/firestoreHelpers';
import {
  calculateDistanceKm,
  formatDistanceLabel,
  geocodeAddress,
  getGoogleMapsDirectionsUrl,
  isValidPickupLocation,
} from '../../utils/locationService';
import StatusBadge from '../common/StatusBadge';

function FitOrderBoundsController({ useMapHook, buyerPos, ngoPos }) {
  const map = useMapHook();

  useEffect(() => {
    if (!buyerPos) return;
    if (ngoPos) {
      map.fitBounds([buyerPos, ngoPos], {
        padding: [44, 44],
        maxZoom: 15,
      });
    } else {
      map.setView(buyerPos, 15);
    }
  }, [map, buyerPos?.[0], buyerPos?.[1], ngoPos?.[0], ngoPos?.[1]]);

  return null;
}

export default function LiveOrderTrackingMap({
  orderId,
  initialOrder = null,
  ngoOriginOverride = null,
  compact = false,
}) {
  const [mapLibs, setMapLibs] = useState(null);
  const [liveOrder, setLiveOrder] = useState(initialOrder);
  const [fallbackBuyerLoc, setFallbackBuyerLoc] = useState(null);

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
    if (initialOrder) setLiveOrder(initialOrder);
  }, [initialOrder]);

  useEffect(() => {
    if (!orderId) return () => {};
    const unsub = subscribeOrderById(orderId, (docData) => {
      if (docData) setLiveOrder(docData);
    });
    return () => unsub();
  }, [orderId]);

  useEffect(() => {
    let active = true;
    if (
      !liveOrder ||
      isValidPickupLocation(liveOrder.deliveryLocation) ||
      !liveOrder.deliveryAddress
    ) {
      return () => {};
    }
    geocodeAddress(liveOrder.deliveryAddress).then((resolved) => {
      if (active && resolved) setFallbackBuyerLoc(resolved);
    });
    return () => {
      active = false;
    };
  }, [liveOrder]);

  const buyerIcon = useMemo(() => {
    if (!mapLibs) return null;
    const isEnRoute = liveOrder?.status === 'out_for_delivery';
    return mapLibs.setup.createDonorPickupIcon({ pulse: isEnRoute });
  }, [mapLibs, liveOrder?.status]);

  const ngoIcon = useMemo(() => {
    if (!mapLibs) return null;
    return mapLibs.setup.createNgoLiveIcon();
  }, [mapLibs]);

  if (!liveOrder) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-500">
        Syncing live delivery tracking...
      </div>
    );
  }

  const buyerCoords = isValidPickupLocation(liveOrder.deliveryLocation)
    ? liveOrder.deliveryLocation
    : fallbackBuyerLoc;

  const liveCourierCoords = isValidPickupLocation(liveOrder.driverLiveLocation)
    ? { ...liveOrder.driverLiveLocation, isLive: true }
    : isValidPickupLocation(ngoOriginOverride)
    ? { ...ngoOriginOverride, isLive: false }
    : isValidPickupLocation(liveOrder.shippingDetails?.ngoLocation)
    ? { ...liveOrder.shippingDetails.ngoLocation, isLive: false }
    : null;

  if (!buyerCoords) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
        <div className="flex items-start gap-2">
          <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
          <div>
            <p className="font-bold text-slate-700">Delivery Address</p>
            <p className="mt-0.5 text-slate-600">{liveOrder.deliveryAddress}</p>
          </div>
        </div>
        <StatusBadge status={liveOrder.status} />
      </div>
    );
  }

  const buyerPos = [Number(buyerCoords.lat), Number(buyerCoords.lng)];
  const ngoPos = liveCourierCoords
    ? [Number(liveCourierCoords.lat), Number(liveCourierCoords.lng)]
    : null;

  const distanceKm = ngoPos
    ? calculateDistanceKm(buyerPos[0], buyerPos[1], ngoPos[0], ngoPos[1])
    : null;
  const distanceText = formatDistanceLabel(distanceKm);

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/90 px-4 py-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={liveOrder.status} />
          {liveCourierCoords?.isLive ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-sky-100 px-2.5 py-1 text-[11px] font-bold text-sky-800">
              <Radio className="h-3 w-3 animate-pulse text-sky-600" />
              Live NGO Drop-Off {distanceText ? `• ${distanceText} away` : ''}
            </span>
          ) : (
            distanceText && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-eco-emerald">
                <Truck className="h-3 w-3" />
                {distanceText} from NGO dispatch
              </span>
            )
          )}
        </div>

        <a
          href={getGoogleMapsDirectionsUrl(
            buyerPos[0],
            buyerPos[1],
            liveCourierCoords
          )}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 transition hover:border-eco-mint hover:text-eco-emerald"
        >
          <Navigation className="h-3 w-3" />
          Google Maps Route
        </a>
      </div>

      <div className={`relative w-full bg-slate-100 ${compact ? 'h-52' : 'h-64'}`}>
        {mapLibs ? (
          (() => {
            const { MapContainer, TileLayer, Marker, Popup, Polyline, useMap } =
              mapLibs.rl;
            return (
              <MapContainer
                center={buyerPos}
                zoom={14}
                scrollWheelZoom={false}
                className="h-full w-full"
              >
                <TileLayer
                  attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                  url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                />
                <FitOrderBoundsController
                  useMapHook={useMap}
                  buyerPos={buyerPos}
                  ngoPos={ngoPos}
                />

                {buyerIcon && (
                  <Marker position={buyerPos} icon={buyerIcon}>
                    <Popup>
                      <div className="min-w-[180px] space-y-1 text-xs">
                        <p className="font-bold text-slate-900">
                          Buyer Drop-Off Address
                        </p>
                        <p className="text-[11px] text-slate-600">
                          {liveOrder.deliveryAddress}
                        </p>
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
                            {liveOrder.ngoName || 'NGO Drop-Off Team'}
                          </p>
                          <p className="text-[11px] text-slate-600">
                            {liveCourierCoords?.isLive
                              ? `Live GPS updated ${formatTimestamp(
                                  liveOrder.driverLiveLocation?.updatedAt
                                )}`
                              : liveOrder.shippingDetails?.ngoAddress ||
                                'NGO Dispatch Center'}
                          </p>
                        </div>
                      </Popup>
                    </Marker>
                    <Polyline
                      positions={[ngoPos, buyerPos]}
                      pathOptions={{
                        color: '#0284c7',
                        weight: 3,
                        dashArray: '6 8',
                        opacity: 0.78,
                      }}
                    />
                  </>
                )}
              </MapContainer>
            );
          })()
        ) : (
          <div className="flex h-full items-center justify-center text-xs text-slate-500">
            Loading delivery map...
          </div>
        )}
      </div>
    </div>
  );
}

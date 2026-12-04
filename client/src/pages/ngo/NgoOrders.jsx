import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  ExternalLink,
  Loader2,
  MapPin,
  Navigation,
  PackageCheck,
  Phone,
  Radio,
  ShieldAlert,
  ShoppingBag,
  Truck,
  User,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useAuth } from '../../context/AuthContext';
import {
  acceptNgoOrder,
  dispatchNgoOrder,
  formatTimestamp,
  markOrderDelivered,
  subscribeNgoOrders,
  updateOrderLiveLocation,
} from '../../firebase/firestoreHelpers';
import {
  calculateDistanceKm,
  formatDistanceLabel,
  getGoogleMapsDirectionsUrl,
} from '../../utils/locationService';
import {
  useNgoLiveTracking,
  useResolvedOrderLocations,
} from '../../hooks/useNgoLiveTracking';
import NgoOriginBar from '../../components/maps/NgoOriginBar';
import LiveOrderTrackingMap from '../../components/maps/LiveOrderTrackingMap';
import StatusBadge from '../../components/common/StatusBadge';
import SpotlightCard from '../../components/motion/SpotlightCard';
import Magnetic from '../../components/motion/Magnetic';
import { GlassNavGroup, GlassNavItem } from '../../components/motion/GlassNavGroup';
import { useIsland } from '../../components/motion/IslandContext';

const ORDER_TABS = [
  { id: 'all', label: 'All Orders' },
  { id: 'placed', label: 'Awaiting Accept' },
  { id: 'accepted', label: 'Accepted' },
  { id: 'out_for_delivery', label: 'Out for Delivery' },
  { id: 'delivered', label: 'Delivered' },
];

const getOrderId = (o) => o?.orderId;
const getOrderTitle = (o) => o?.itemTitle || 'order';
const getOrderParty = (o) => o?.customerName || 'buyer';

export default function NgoOrders() {
  const { firebaseUser, userProfile, isVerified, refreshProfile } = useAuth();
  const { notify } = useIsland();

  const [orders, setOrders] = useState([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [feedback, setFeedback] = useState({ type: '', text: '' });
  const [notesByOrder, setNotesByOrder] = useState({});
  const [etaByOrder, setEtaByOrder] = useState({});
  const [openMapId, setOpenMapId] = useState(null);

  const {
    ngoCoords,
    locatingGps,
    savingLocation,
    activeLiveDonationId: activeLiveOrderId,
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
    syncLiveLocation: updateOrderLiveLocation,
    getTargetId: getOrderId,
    getTargetTitle: getOrderTitle,
    getTargetParty: getOrderParty,
    trackingLabel: 'delivery',
  });

  const { getOrderCoords, reResolveOrders } = useResolvedOrderLocations(orders);

  useEffect(() => {
    if (!firebaseUser?.uid) return () => {};
    const unsub = subscribeNgoOrders(
      firebaseUser.uid,
      (list) => {
        setOrders(list);
        setLoading(false);
      },
      () => setLoading(false)
    );
    return () => unsub();
  }, [firebaseUser?.uid]);

  const filteredOrders = useMemo(
    () =>
      orders.filter(
        (o) => statusFilter === 'all' || o.status === statusFilter
      ),
    [orders, statusFilter]
  );

  const handleCalculateDistances = async () => {
    await Promise.all([fetchNgoLocation(), reResolveOrders(orders)]);
  };

  const distanceSummaryText = useMemo(() => {
    const activeOrders = orders.filter((o) => o.status !== 'delivered');
    if (activeOrders.length === 0) return '';
    if (!ngoCoords) {
      return 'Click "Calculate Distances" or set your NGO dispatch address to measure buyer delivery distances.';
    }
    const kmList = activeOrders
      .map((o) => {
        const coords = getOrderCoords(o);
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
      return `Monitoring ${activeOrders.length} active delivery(ies) — resolving buyer drop-off addresses...`;
    }
    const totalKm = kmList.reduce((sum, km) => sum + km, 0);
    const avgKm = totalKm / kmList.length;
    return `Resolved ${kmList.length}/${activeOrders.length} active drop-off(s) • Combined radial distance: ${formatDistanceLabel(totalKm)} (avg ${formatDistanceLabel(avgKm)})`;
  }, [orders, getOrderCoords, ngoCoords]);

  const handleAccept = async (order) => {
    if (!isVerified) return;
    setBusyId(order.orderId);
    setFeedback({ type: '', text: '' });
    try {
      const origin = ngoCoords || (await fetchNgoLocation());
      await acceptNgoOrder(order.orderId, userProfile, {
        estimatedDelivery: etaByOrder[order.orderId] || '',
        dispatchNotes: notesByOrder[order.orderId] || '',
        ngoCoords: origin,
      });
      notify({
        title: 'Order accepted',
        subtitle: `Prepare "${order.itemTitle}" for delivery to ${order.deliveryAddress}.`,
        type: 'success',
      });
      setFeedback({
        type: 'success',
        text: `Accepted order for "${order.itemTitle}". Start delivery when ready to drop off.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err.message || 'Could not accept order.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleDispatch = async (order) => {
    if (!isVerified) return;
    setBusyId(order.orderId);
    setFeedback({ type: '', text: '' });
    try {
      const origin = ngoCoords || (await fetchNgoLocation());
      await dispatchNgoOrder(order.orderId, userProfile, {
        estimatedDelivery: etaByOrder[order.orderId] || '',
        dispatchNotes: notesByOrder[order.orderId] || '',
        ngoCoords: origin,
      });
      notify({
        title: 'Out for delivery',
        subtitle: `Buyer notified for "${order.itemTitle}". Share live GPS during transit!`,
        type: 'info',
      });
      setFeedback({
        type: 'success',
        text: `"${order.itemTitle}" is now Out for Delivery! Share Live GPS or launch Google Maps directions to buyer address.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err.message || 'Could not start delivery dispatch.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleDeliver = async (order) => {
    if (!isVerified) return;
    setBusyId(order.orderId);
    setFeedback({ type: '', text: '' });
    try {
      await stopLiveShare(order.orderId);
      await markOrderDelivered(order.orderId, userProfile, {
        deliveryNote: notesByOrder[order.orderId] || '',
      });
      notify({
        title: 'Order delivered',
        subtitle: `"${order.itemTitle}" dropped off at buyer location.`,
        type: 'success',
      });
      setFeedback({
        type: 'success',
        text: `Delivery completed for "${order.itemTitle}". Buyer tracking history updated.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err.message || 'Could not mark order delivered.',
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-6 lg:flex-row lg:items-end">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-eco-emerald">
            NGO Order Fulfillment &amp; Drop-Off Logistics
          </span>
          <h1 className="mt-1 text-2xl font-extrabold text-slate-900 sm:text-3xl">
            Buyer Orders &amp; Delivery Queue
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Accept incoming buyer orders, publish shipping updates, navigate to
            the buyer&apos;s delivery address, and confirm drop-off.
          </p>
        </div>

        <GlassNavGroup
          hoverLayoutId="ngo-orders-hover"
          activeLayoutId="ngo-orders-active"
          variant="light"
          className="flex flex-wrap gap-2"
        >
          {ORDER_TABS.map((t) => (
            <GlassNavItem
              key={t.id}
              id={t.id}
              isActive={statusFilter === t.id}
            >
              <button
                type="button"
                onClick={() => setStatusFilter(t.id)}
                className={`px-3 py-1.5 text-xs font-bold transition-colors ${
                  statusFilter === t.id
                    ? 'text-white'
                    : 'rounded-xl border border-slate-200/80 bg-white/70 text-slate-600 hover:text-slate-900'
                }`}
              >
                {t.label}
              </button>
            </GlassNavItem>
          ))}
        </GlassNavGroup>
      </div>

      {!isVerified && (
        <div className="mt-6 flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
          <span>
            <strong>Verification Required:</strong> Accepting buyer orders and
            completing drop-offs requires Admin approval (<code>isVerified: true</code>).
          </span>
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
          onFetchNgoLocation={handleCalculateDistances}
          onRequestDeviceGps={requestGpsSnapshot}
          onSelectCustomLocation={setCustomNgoLocation}
          distanceSummaryText={distanceSummaryText}
        />
      </div>

      {loading ? (
        <p className="mt-8 text-sm text-slate-500">Loading buyer orders...</p>
      ) : filteredOrders.length === 0 ? (
        <div className="mt-10 rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
          <ShoppingBag className="mx-auto h-10 w-10 text-slate-400" />
          <h3 className="mt-3 text-base font-bold text-slate-900">
            No buyer orders in this status
          </h3>
          <p className="mt-1 text-sm text-slate-500">
            When buyers purchase your refurbished listings on the Reuse
            Marketplace, their orders appear here for acceptance and drop-off.
          </p>
          <Link
            to="/marketplace?publish=1"
            className="mt-4 inline-flex items-center gap-1.5 text-sm font-bold text-eco-emerald hover:underline"
          >
            Add Devices to Marketplace
          </Link>
        </div>
      ) : (
        <motion.div layout className="mt-6 space-y-5">
          <AnimatePresence>
            {filteredOrders.map((order) => {
              const buyerCoords = getOrderCoords(order);
              const distText =
                buyerCoords && ngoCoords
                  ? formatDistanceLabel(
                      calculateDistanceKm(
                        ngoCoords.lat,
                        ngoCoords.lng,
                        buyerCoords.lat,
                        buyerCoords.lng
                      )
                    )
                  : '';
              const trackingCode =
                order.shippingDetails?.trackingCode ||
                `ECO-${String(order.orderId || '').slice(0, 6).toUpperCase()}`;
              const isSharing = activeLiveOrderId === order.orderId;
              const isMapOpen = openMapId === order.orderId;

              return (
                <motion.div
                  key={order.orderId}
                  layout
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                >
                  <SpotlightCard
                    lift={false}
                    className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm"
                  >
                    <div className="flex flex-col justify-between gap-4 md:flex-row md:items-start">
                      <div className="flex items-start gap-4">
                        {order.itemImageUrl ? (
                          <img
                            src={order.itemImageUrl}
                            alt={order.itemTitle}
                            className="h-16 w-16 shrink-0 rounded-xl border border-slate-200 object-cover"
                          />
                        ) : (
                          <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-400">
                            <ShoppingBag className="h-7 w-7" />
                          </div>
                        )}

                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-lg font-bold text-slate-900">
                              {order.itemTitle}
                            </h3>
                            <span className="rounded-lg bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-bold text-slate-700">
                              {trackingCode}
                            </span>
                            {distText && (
                              <span className="rounded-lg bg-sky-50 px-2 py-0.5 text-xs font-bold text-sky-700">
                                {distText} from NGO
                                {buyerCoords?.isEstimated ? ' (est.)' : ''}
                              </span>
                            )}
                          </div>

                          <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-slate-600">
                            <span className="inline-flex items-center gap-1">
                              <User className="h-3.5 w-3.5 text-slate-400" />
                              Buyer:{' '}
                              <strong className="text-slate-800">
                                {order.customerName || 'Registered Buyer'}
                              </strong>
                            </span>
                            {order.customerPhone && (
                              <span className="inline-flex items-center gap-1">
                                <Phone className="h-3.5 w-3.5 text-slate-400" />
                                {order.customerPhone}
                              </span>
                            )}
                            <span>Ordered: {formatTimestamp(order.createdAt)}</span>
                          </div>

                          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-600">
                            <span className="inline-flex items-start gap-1">
                              <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-eco-emerald" />
                              <span>
                                <strong>Drop-Off Address:</strong>{' '}
                                {order.deliveryAddress}
                              </span>
                            </span>
                            {!buyerCoords ? (
                              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">
                                Text address only
                              </span>
                            ) : buyerCoords.isEstimated ? (
                              <span className="rounded bg-amber-100/80 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                                Est. from address
                              </span>
                            ) : null}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-3 md:flex-col md:items-end">
                        <StatusBadge status={order.status} />
                        <p className="text-xl font-extrabold text-eco-emerald">
                          ₹{Number(order.amount || 0).toLocaleString('en-IN')}
                        </p>
                      </div>
                    </div>

                    {/* Shipping / Delivery Action Controls */}
                    {order.status !== 'delivered' ? (
                      <div className="mt-4 space-y-3 rounded-xl border border-slate-200 bg-slate-50/80 p-4">
                        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                          {order.status === 'placed' && (
                            <input
                              type="text"
                              value={etaByOrder[order.orderId] || ''}
                              onChange={(e) =>
                                setEtaByOrder((prev) => ({
                                  ...prev,
                                  [order.orderId]: e.target.value,
                                }))
                              }
                              placeholder="Estimated delivery (e.g., Today 5–7 PM or Tomorrow)"
                              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-eco-mint focus:outline-none"
                            />
                          )}
                          <input
                            type="text"
                            value={notesByOrder[order.orderId] || ''}
                            onChange={(e) =>
                              setNotesByOrder((prev) => ({
                                ...prev,
                                [order.orderId]: e.target.value,
                              }))
                            }
                            placeholder={
                              order.status === 'placed'
                                ? 'Optional acceptance / dispatch note for buyer...'
                                : order.status === 'accepted'
                                ? 'Dispatch note (e.g., Rider Rohit left workshop with device)...'
                                : 'Drop-off confirmation note (e.g., Handed over to buyer)...'
                            }
                            className={`rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-eco-mint focus:outline-none ${
                              order.status === 'placed' ? '' : 'sm:col-span-2'
                            }`}
                          />
                        </div>

                        <div className="flex flex-wrap items-center gap-2.5">
                          {order.status === 'placed' && (
                            <Magnetic maxOffset={5} disabled={!isVerified}>
                              <button
                                type="button"
                                disabled={!isVerified || busyId === order.orderId}
                                onClick={() => handleAccept(order)}
                                className="inline-flex items-center gap-1.5 rounded-xl bg-eco-emerald px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-900 disabled:opacity-50"
                              >
                                {busyId === order.orderId ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <PackageCheck className="h-3.5 w-3.5" />
                                )}
                                Accept Order
                              </button>
                            </Magnetic>
                          )}

                          {order.status === 'accepted' && (
                            <Magnetic maxOffset={5} disabled={!isVerified}>
                              <button
                                type="button"
                                disabled={!isVerified || busyId === order.orderId}
                                onClick={() => handleDispatch(order)}
                                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-50"
                              >
                                {busyId === order.orderId ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <Truck className="h-3.5 w-3.5" />
                                )}
                                Out for Delivery (Dispatch)
                              </button>
                            </Magnetic>
                          )}

                          {order.status === 'out_for_delivery' && (
                            <Magnetic maxOffset={5} disabled={!isVerified}>
                              <button
                                type="button"
                                disabled={!isVerified}
                                onClick={() => toggleLiveShare(order)}
                                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition disabled:opacity-50 ${
                                  isSharing
                                    ? 'bg-sky-600 text-white hover:bg-sky-700'
                                    : 'border border-sky-200 bg-sky-50 text-sky-800 hover:bg-sky-100'
                                }`}
                              >
                                <Radio
                                  className={`h-3.5 w-3.5 ${
                                    isSharing ? 'animate-pulse' : ''
                                  }`}
                                />
                                {isSharing
                                  ? 'Stop Live Drop-Off GPS'
                                  : 'Share Live Delivery GPS'}
                              </button>
                            </Magnetic>
                          )}

                          {(order.status === 'accepted' ||
                            order.status === 'out_for_delivery') && (
                            <Magnetic maxOffset={5} disabled={!isVerified}>
                              <button
                                type="button"
                                disabled={!isVerified || busyId === order.orderId}
                                onClick={() => handleDeliver(order)}
                                className="inline-flex items-center gap-1.5 rounded-xl bg-eco-emerald px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-900 disabled:opacity-50"
                              >
                                {busyId === order.orderId ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                )}
                                Confirm Dropped Off / Delivered
                              </button>
                            </Magnetic>
                          )}

                          {buyerCoords && (
                            <a
                              href={getGoogleMapsDirectionsUrl(
                                buyerCoords.lat,
                                buyerCoords.lng,
                                ngoCoords
                              )}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 transition hover:border-eco-mint hover:text-eco-emerald"
                            >
                              <Navigation className="h-3.5 w-3.5" />
                              Navigate to Buyer Address
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          )}

                          <button
                            type="button"
                            onClick={() =>
                              setOpenMapId(isMapOpen ? null : order.orderId)
                            }
                            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 transition hover:border-eco-mint hover:text-eco-emerald"
                          >
                            <MapPin className="h-3.5 w-3.5 text-eco-emerald" />
                            {isMapOpen ? 'Hide Route Map' : 'View Drop-Off Map'}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs text-eco-emerald">
                        <span className="inline-flex items-center gap-1.5 font-bold">
                          <CheckCircle2 className="h-4 w-4" />
                          Dropped off at buyer location
                          {order.deliveredAt
                            ? ` on ${formatTimestamp(order.deliveredAt)}`
                            : ''}
                        </span>
                        <span className="text-emerald-800">
                          {order.shippingDetails?.dispatchNotes}
                        </span>
                      </div>
                    )}

                    {isMapOpen && (
                      <div className="mt-4">
                        <LiveOrderTrackingMap
                          orderId={order.orderId}
                          initialOrder={order}
                          ngoOriginOverride={ngoCoords}
                          compact
                        />
                      </div>
                    )}
                  </SpotlightCard>
                </motion.div>
              );
            })}
          </AnimatePresence>
        </motion.div>
      )}
    </div>
  );
}

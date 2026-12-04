import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  MapPin,
  PackageCheck,
  ShieldCheck,
  ShoppingBag,
  Truck,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  formatTimestamp,
  subscribeCustomerOrders,
} from '../../firebase/firestoreHelpers';
import StatusBadge from '../../components/common/StatusBadge';
import LiveOrderTrackingMap from '../../components/maps/LiveOrderTrackingMap';
import SpotlightCard from '../../components/motion/SpotlightCard';
import Magnetic from '../../components/motion/Magnetic';
import { GlassNavGroup, GlassNavItem } from '../../components/motion/GlassNavGroup';

const ORDER_FILTERS = [
  { id: 'all', label: 'All Orders' },
  { id: 'placed', label: 'Order Placed' },
  { id: 'accepted', label: 'NGO Accepted' },
  { id: 'out_for_delivery', label: 'Out for Delivery' },
  { id: 'delivered', label: 'Delivered' },
];

const SHIPPING_STEPS = [
  { key: 'placed', label: 'Order Placed', Icon: ShoppingBag },
  { key: 'accepted', label: 'NGO Accepted', Icon: PackageCheck },
  { key: 'out_for_delivery', label: 'Out for Delivery', Icon: Truck },
  { key: 'delivered', label: 'Delivered', Icon: CheckCircle2 },
];

const STEP_INDEX = {
  placed: 0,
  accepted: 1,
  out_for_delivery: 2,
  delivered: 3,
};

function formatIsoTimestamp(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
}

export default function CustomerOrders() {
  const { firebaseUser } = useAuth();
  const [orders, setOrders] = useState([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [openMapId, setOpenMapId] = useState(null);

  useEffect(() => {
    if (!firebaseUser?.uid) return () => {};
    const unsub = subscribeCustomerOrders(
      firebaseUser.uid,
      (list) => {
        setOrders(list);
        setLoading(false);
        setOpenMapId((prev) => {
          if (prev) return prev;
          const active = list.find((o) => o.status !== 'delivered');
          return active ? active.orderId : list[0]?.orderId || null;
        });
      },
      () => setLoading(false)
    );
    return () => unsub();
  }, [firebaseUser?.uid]);

  const filteredOrders = orders.filter(
    (o) => statusFilter === 'all' || o.status === statusFilter
  );

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-6 sm:flex-row sm:items-center">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-eco-emerald">
            Buyer Orders &amp; Live Shipping Tracker
          </span>
          <h1 className="mt-1 text-2xl font-extrabold text-slate-900 sm:text-3xl">
            My Refurbished Orders
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Track NGO acceptance, courier dispatch notes, live delivery coordinates,
            and complete refurbishment provenance.
          </p>
        </div>

        <Magnetic>
          <Link
            to="/marketplace"
            className="inline-flex items-center gap-2 rounded-xl bg-eco-emerald px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-900"
          >
            Browse Marketplace
          </Link>
        </Magnetic>
      </div>

      {orders.length > 0 && (
        <GlassNavGroup
          hoverLayoutId="customer-orders-hover"
          activeLayoutId="customer-orders-active"
          variant="light"
          className="mt-6 flex flex-wrap gap-2"
        >
          {ORDER_FILTERS.map((f) => (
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
        <p className="mt-8 text-sm text-slate-500">Loading your orders...</p>
      ) : filteredOrders.length === 0 ? (
        <div className="mt-10 rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
          <ShoppingBag className="mx-auto h-10 w-10 text-slate-400" />
          <h3 className="mt-3 text-base font-bold text-slate-900">
            No orders match this view
          </h3>
          <p className="mt-1 text-sm text-slate-500">
            Explore NGO-certified laptops, smartphones, and monitors in the
            marketplace.
          </p>
          <Link
            to="/marketplace"
            className="mt-4 inline-flex items-center gap-1.5 text-sm font-bold text-eco-emerald hover:underline"
          >
            Go to Marketplace <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      ) : (
        <div className="mt-8 space-y-6">
          {filteredOrders.map((order) => {
            const currentStep = STEP_INDEX[order.status] ?? 0;
            const shipping = order.shippingDetails || {};
            const trackingCode =
              shipping.trackingCode ||
              `ECO-${String(order.orderId || '').slice(0, 6).toUpperCase()}`;
            const events = Array.isArray(order.trackingEvents)
              ? order.trackingEvents
              : [];
            const isMapOpen = openMapId === order.orderId;

            return (
              <SpotlightCard
                key={order.orderId}
                lift={false}
                className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
              >
                {/* Header Summary */}
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                  <div className="flex items-start gap-3.5">
                    {order.itemImageUrl && (
                      <img
                        src={order.itemImageUrl}
                        alt={order.itemTitle}
                        className="h-16 w-16 shrink-0 rounded-xl border border-slate-200 object-cover"
                      />
                    )}
                    <div>
                      <div className="flex flex-wrap items-center gap-2.5">
                        <h3 className="text-lg font-bold text-slate-900">
                          {order.itemTitle}
                        </h3>
                        <StatusBadge status={order.status} />
                      </div>
                      <p className="mt-1 text-xs text-slate-500">
                        Tracking ID:{' '}
                        <code className="rounded bg-slate-100 px-1.5 py-0.5 font-bold text-slate-700">
                          {trackingCode}
                        </code>{' '}
                        • Order ID: <code>{order.orderId}</code> • Placed{' '}
                        {formatTimestamp(order.createdAt)}
                      </p>
                      <p className="mt-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-slate-600">
                        <ShieldCheck className="h-3.5 w-3.5 text-eco-emerald" />
                        Fulfilled by {order.ngoName || 'Verified NGO'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-4 sm:flex-col sm:items-end">
                    <p className="text-xl font-extrabold text-eco-emerald">
                      ₹{Number(order.amount || 0).toLocaleString('en-IN')}
                    </p>
                    <Link
                      to={`/marketplace/${order.itemId}`}
                      className="inline-flex items-center gap-1 text-xs font-bold text-eco-emerald hover:underline"
                    >
                      View Refurbish Trail <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>

                {/* 4-Stage Shipping Progress Stepper */}
                <div className="mt-6 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  {SHIPPING_STEPS.map((st, idx) => {
                    const done = idx <= currentStep;
                    const active = idx === currentStep;
                    const StepIcon = st.Icon;
                    return (
                      <div
                        key={st.key}
                        className={`rounded-xl border p-3 transition ${
                          active
                            ? 'border-eco-emerald bg-emerald-50/70'
                            : done
                            ? 'border-emerald-200 bg-white'
                            : 'border-slate-200 bg-slate-50/60 opacity-65'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <span
                            className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${
                              done
                                ? 'bg-eco-emerald text-white'
                                : 'bg-slate-200 text-slate-500'
                            }`}
                          >
                            <StepIcon className="h-3.5 w-3.5" />
                          </span>
                          <span
                            className={`text-xs font-bold ${
                              done ? 'text-slate-900' : 'text-slate-500'
                            }`}
                          >
                            {st.label}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Shipping Details & Address Box */}
                <div className="mt-5 grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-slate-50/80 p-4 text-xs md:grid-cols-3">
                  <div>
                    <p className="font-bold uppercase tracking-wide text-slate-500">
                      Delivery Method &amp; ETA
                    </p>
                    <p className="mt-1 font-semibold text-slate-800">
                      {shipping.courierMethod || 'NGO Direct Drop-Off'}
                    </p>
                    <p className="mt-0.5 text-slate-600">
                      ETA:{' '}
                      <span className="font-semibold">
                        {shipping.estimatedDelivery ||
                          (order.status === 'placed'
                            ? 'Awaiting NGO acceptance'
                            : order.status === 'delivered'
                            ? 'Delivered'
                            : 'Scheduled')}
                      </span>
                    </p>
                  </div>

                  <div>
                    <p className="font-bold uppercase tracking-wide text-slate-500">
                      Buyer Drop-Off Address
                    </p>
                    <p className="mt-1 flex items-start gap-1 text-slate-700">
                      <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-eco-emerald" />
                      <span>{order.deliveryAddress}</span>
                    </p>
                    {shipping.ngoAddress && (
                      <p className="mt-1 text-[11px] text-slate-500">
                        Dispatched from: {shipping.ngoAddress}
                      </p>
                    )}
                  </div>

                  <div>
                    <p className="font-bold uppercase tracking-wide text-slate-500">
                      Latest NGO Shipping Update
                    </p>
                    <p className="mt-1 text-slate-700">
                      {shipping.dispatchNotes ||
                        (order.status === 'placed'
                          ? 'Waiting for the NGO to accept your order.'
                          : 'Order fulfillment in progress.')}
                    </p>
                    {order.deliveredAt && (
                      <p className="mt-1 font-semibold text-eco-emerald">
                        Delivered: {formatTimestamp(order.deliveredAt)}
                      </p>
                    )}
                  </div>
                </div>

                {/* Tracking Timeline Events */}
                {events.length > 0 && (
                  <div className="mt-4 rounded-xl border border-slate-200 bg-white p-3.5">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Order Tracking History
                    </p>
                    <div className="mt-2.5 space-y-2">
                      {[...events].reverse().map((ev, idx) => (
                        <div
                          key={`${ev.status}-${idx}`}
                          className="flex flex-wrap items-start justify-between gap-2 border-l-2 border-eco-mint pl-3 text-xs"
                        >
                          <div>
                            <p className="font-bold text-slate-800">{ev.title}</p>
                            {ev.detail && (
                              <p className="text-slate-600">{ev.detail}</p>
                            )}
                          </div>
                          <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                            <Clock className="h-3 w-3" />
                            {formatIsoTimestamp(ev.at)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Toggle & Live Delivery Map */}
                <div className="mt-4">
                  <button
                    type="button"
                    onClick={() =>
                      setOpenMapId(isMapOpen ? null : order.orderId)
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 transition hover:border-eco-mint hover:text-eco-emerald"
                  >
                    <MapPin className="h-3.5 w-3.5 text-eco-emerald" />
                    {isMapOpen
                      ? 'Hide Live Delivery Map'
                      : 'Track Drop-Off Location on Map'}
                  </button>

                  {isMapOpen && (
                    <div className="mt-3">
                      <LiveOrderTrackingMap
                        orderId={order.orderId}
                        initialOrder={order}
                        compact
                      />
                    </div>
                  )}
                </div>
              </SpotlightCard>
            );
          })}
        </div>
      )}
    </div>
  );
}

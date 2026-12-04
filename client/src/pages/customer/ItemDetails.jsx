import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  Cpu,
  Laptop,
  Loader2,
  MapPin,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Wrench,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  formatTimestamp,
  getMarketplaceItemById,
  getRefurbishLogsByDonation,
  placeOrder,
} from '../../firebase/firestoreHelpers';
import {
  geocodeAddress,
  isValidPickupLocation,
} from '../../utils/locationService';
import LocationPickerMap from '../../components/maps/LocationPickerMap';
import StatusBadge from '../../components/common/StatusBadge';
import SpotlightCard from '../../components/motion/SpotlightCard';
import Magnetic from '../../components/motion/Magnetic';
import { useIsland } from '../../components/motion/IslandContext';

export default function ItemDetails() {
  const { itemId } = useParams();
  const { firebaseUser, userProfile, role } = useAuth();
  const { notify } = useIsland();
  const navigate = useNavigate();

  const [item, setItem] = useState(null);
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [deliveryAddress, setDeliveryAddress] = useState(
    userProfile?.address || ''
  );
  const [deliveryLocation, setDeliveryLocation] = useState(() =>
    isValidPickupLocation(userProfile?.location) ? userProfile.location : null
  );
  const [ordering, setOrdering] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (userProfile?.address && !deliveryAddress) {
      setDeliveryAddress(userProfile.address);
    }
    if (!deliveryLocation && isValidPickupLocation(userProfile?.location)) {
      setDeliveryLocation(userProfile.location);
    }
  }, [userProfile?.address, userProfile?.location, deliveryAddress, deliveryLocation]);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const fetched = await getMarketplaceItemById(itemId);
        if (!active) return;
        setItem(fetched);
        if (fetched?.donationId) {
          const history = await getRefurbishLogsByDonation(fetched.donationId);
          if (active) setLogs(history);
        }
      } catch (err) {
        if (active) setError(err.message || 'Could not load item details.');
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [itemId]);

  const handleOrder = async (e) => {
    e.preventDefault();
    if (!firebaseUser) {
      navigate('/login?role=customer', {
        state: { from: { pathname: `/marketplace/${item.itemId}` } },
      });
      return;
    }
    if (role !== 'customer') {
      setError(
        'Only registered Buyer accounts can place orders on the Reuse Marketplace.'
      );
      return;
    }

    setError('');
    setOrdering(true);
    try {
      const trimmedAddress = deliveryAddress.trim();
      let finalLocation = isValidPickupLocation(deliveryLocation)
        ? deliveryLocation
        : null;
      if (!finalLocation && trimmedAddress) {
        try {
          finalLocation = await geocodeAddress(trimmedAddress);
        } catch {
          finalLocation = null;
        }
      }

      await placeOrder({
        item,
        buyerUser: userProfile,
        customerId: firebaseUser.uid,
        deliveryAddress: trimmedAddress,
        deliveryLocation: finalLocation,
      });
      notify({
        title: 'Order placed',
        subtitle: `${item.title} sent to ${item.ngoName || 'NGO'} for acceptance & delivery.`,
        type: 'success',
      });
      navigate('/customer/orders');
    } catch (err) {
      setError(err.message || 'Could not place order.');
    } finally {
      setOrdering(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-eco-emerald" />
      </div>
    );
  }

  if (!item) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center">
        <h2 className="text-xl font-bold text-slate-900">Device Not Found</h2>
        <Link
          to="/marketplace"
          className="mt-4 inline-flex items-center gap-1.5 text-sm font-bold text-eco-emerald hover:underline"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Marketplace
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
      <Link
        to="/marketplace"
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-eco-emerald"
      >
        <ArrowLeft className="h-4 w-4" /> Back to Marketplace
      </Link>

      <div className="mt-6 grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Left: Image & Refurbishment History */}
        <div className="space-y-6 lg:col-span-7">
          {(() => {
            const gallery =
              Array.isArray(item.imageUrls) && item.imageUrls.length > 0
                ? item.imageUrls
                : item.imageUrl
                ? [item.imageUrl]
                : [];
            const activeSrc = gallery[activeImageIdx] || gallery[0] || '';
            return (
              <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                <div className="aspect-[16/10] w-full bg-slate-100">
                  {activeSrc ? (
                    <img
                      src={activeSrc}
                      alt={item.title}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-slate-400">
                      <Laptop className="h-16 w-16" />
                    </div>
                  )}
                </div>
                {gallery.length > 1 && (
                  <div className="flex gap-2 overflow-x-auto border-t border-slate-100 bg-slate-50/70 p-3">
                    {gallery.map((url, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setActiveImageIdx(idx)}
                        className={`h-14 w-16 shrink-0 overflow-hidden rounded-lg border-2 transition ${
                          idx === activeImageIdx
                            ? 'border-eco-emerald ring-2 ring-emerald-200'
                            : 'border-slate-200 opacity-75 hover:opacity-100'
                        }`}
                      >
                        <img
                          src={url}
                          alt={`${item.title} thumbnail ${idx + 1}`}
                          className="h-full w-full object-cover"
                        />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })()}

          {/* Transparent NGO Refurbishment Trail */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex items-center gap-2">
              <Wrench className="h-5 w-5 text-eco-emerald" />
              <h2 className="text-lg font-bold text-slate-900">
                NGO Refurbishment &amp; Inspection History
              </h2>
            </div>

            <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4">
              <p className="text-xs font-bold uppercase tracking-wide text-eco-emerald">
                Verified Repair Summary
              </p>
              <p className="mt-1 text-sm leading-relaxed text-slate-800">
                {item.repairSummary}
              </p>
            </div>

            <div className="mt-5">
              <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                Chronological Technician Logs ({logs.length})
              </h3>
              {logs.length === 0 ? (
                <p className="mt-2 text-xs text-slate-500">
                  Summary verified directly by {item.ngoName} during listing.
                </p>
              ) : (
                <div className="mt-3 space-y-3">
                  {logs.map((log) => (
                    <div
                      key={log.logId}
                      className="rounded-xl border border-slate-200 bg-slate-50 p-3.5"
                    >
                      <div className="flex items-center justify-between text-xs text-slate-500">
                        <span className="font-semibold text-slate-700">
                          Parts Replaced: {log.partsReplaced || 'None / Tested OK'}
                        </span>
                        <span>{formatTimestamp(log.updatedAt)}</span>
                      </div>
                      <p className="mt-1.5 text-sm text-slate-700">
                        {log.repairNotes}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right: Specs & Checkout */}
        <div className="lg:col-span-5">
          <SpotlightCard
            lift={false}
            className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">
                {item.category}
              </span>
              <StatusBadge status={item.isSold ? 'sold' : 'available'} />
            </div>

            <h1 className="mt-4 text-2xl font-extrabold text-slate-900">
              {item.title}
            </h1>

            <div className="mt-2 flex items-center gap-2 text-xs font-semibold text-slate-600">
              <ShieldCheck className="h-4 w-4 text-eco-mint" />
              Refurbished &amp; Certified by {item.ngoName || 'Verified NGO'}
            </div>

            <p className="mt-5 text-3xl font-extrabold text-eco-emerald">
              ₹{Number(item.price || 0).toLocaleString('en-IN')}
            </p>

            <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-600">
                <Cpu className="h-4 w-4 text-eco-emerald" />
                Hardware Specifications
              </div>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-800">
                {item.specs}
              </p>
            </div>

            {error && (
              <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-700">
                {error}
              </div>
            )}

            {item.isSold ? (
              <div className="mt-6 space-y-3 rounded-xl border border-slate-200 bg-slate-100 p-4 text-center text-sm font-semibold text-slate-600">
                <p>This refurbished device has already been claimed by a buyer.</p>
                {role === 'ngo' && firebaseUser?.uid === item.ngoId && (
                  <Link
                    to="/ngo/orders"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-eco-emerald px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-900"
                  >
                    Manage Order &amp; Drop-Off
                  </Link>
                )}
              </div>
            ) : firebaseUser && role && role !== 'customer' ? (
              <div className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
                <p className="flex items-center gap-1.5 font-bold">
                  <ShieldAlert className="h-4 w-4 shrink-0 text-amber-600" />
                  Buyer-Only Checkout
                </p>
                <p className="mt-1 leading-relaxed">
                  You are signed in with the{' '}
                  <strong className="uppercase">{role}</strong> role. Only Buyer
                  accounts can place orders and track deliveries.
                </p>
                {role === 'ngo' && firebaseUser?.uid === item.ngoId && (
                  <Link
                    to="/ngo/orders"
                    className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-eco-emerald px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-900"
                  >
                    Go to NGO Orders &amp; Delivery
                  </Link>
                )}
              </div>
            ) : (
              <form onSubmit={handleOrder} className="mt-6 space-y-4">
                {role === 'customer' && (
                  <div>
                    <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-600">
                      <MapPin className="h-3.5 w-3.5 text-eco-emerald" />
                      Pin Your Drop-Off Location
                    </label>
                    <LocationPickerMap
                      value={deliveryLocation}
                      onChange={setDeliveryLocation}
                      onAddressResolved={(formatted) => {
                        if (formatted) setDeliveryAddress(formatted);
                      }}
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                    Delivery Address {role === 'customer' ? '*' : ''}
                  </label>
                  <textarea
                    rows={3}
                    required={role === 'customer'}
                    value={deliveryAddress}
                    onChange={(e) => setDeliveryAddress(e.target.value)}
                    placeholder="House/Flat, Street, Area, Landmark, City, PIN..."
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-eco-mint focus:bg-white focus:outline-none"
                  />
                </div>

                <Magnetic className="w-full">
                  <button
                    type="submit"
                    disabled={ordering}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-eco-emerald py-3.5 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-900 disabled:opacity-60"
                  >
                    {ordering ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Placing Order...
                      </>
                    ) : firebaseUser ? (
                      <>
                        <ShoppingBag className="h-4 w-4" />
                        Place Refurbished Order
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="h-4 w-4" />
                        Sign In as Buyer to Order
                      </>
                    )}
                  </button>
                </Magnetic>
              </form>
            )}
          </SpotlightCard>
        </div>
      </div>
    </div>
  );
}

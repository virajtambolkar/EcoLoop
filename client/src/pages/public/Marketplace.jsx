import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Search,
  ShieldCheck,
  ShieldAlert,
  Wrench,
  ArrowRight,
  Laptop,
  Filter,
  AlertCircle,
  Plus,
  Pencil,
  PauseCircle,
  PlayCircle,
  CheckCircle2,
  Loader2,
  Package,
  Truck,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useAuth } from '../../context/AuthContext';
import {
  subscribeMarketplaceItems,
  subscribeNgoDonations,
  subscribeNgoOrders,
  updateMarketplaceItem,
} from '../../firebase/firestoreHelpers';
import { isFirebaseConfigured } from '../../firebase/config';
import StatusBadge from '../../components/common/StatusBadge';
import SpotlightCard from '../../components/motion/SpotlightCard';
import Magnetic from '../../components/motion/Magnetic';
import { GlassNavGroup, GlassNavItem } from '../../components/motion/GlassNavGroup';
import { useIsland } from '../../components/motion/IslandContext';
import NgoMarketplacePublisher, {
  MARKETPLACE_CATEGORIES,
} from '../../components/marketplace/NgoMarketplacePublisher';

const CATEGORIES = ['All', ...MARKETPLACE_CATEGORIES];

export default function Marketplace() {
  const { firebaseUser, userProfile, role, isVerified } = useAuth();
  const { notify } = useIsland();
  const [searchParams, setSearchParams] = useSearchParams();

  const isNgo = role === 'ngo';
  const [showPublisher, setShowPublisher] = useState(
    () => searchParams.get('publish') === '1'
  );
  const [ngoDonations, setNgoDonations] = useState([]);
  const [ngoOrders, setNgoOrders] = useState([]);
  const [onlyMine, setOnlyMine] = useState(false);

  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [banner, setBanner] = useState('');
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [showSold, setShowSold] = useState(false);

  const [editingItemId, setEditingItemId] = useState(null);
  const [editForm, setEditForm] = useState({
    title: '',
    price: '',
    specs: '',
    repairSummary: '',
  });
  const [savingItemId, setSavingItemId] = useState(null);

  useEffect(() => {
    if (isNgo && isVerified && searchParams.get('publish') === '1') {
      setShowPublisher(true);
    }
  }, [isNgo, isVerified, searchParams]);

  useEffect(() => {
    if (!isFirebaseConfigured) {
      setLoading(false);
      return () => {};
    }

    const unsubscribe = subscribeMarketplaceItems(
      (data) => {
        setItems(data);
        setLoading(false);
      },
      (err) => {
        setError(err.message || 'Failed to load marketplace items.');
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!isFirebaseConfigured || !isNgo || !firebaseUser?.uid) {
      setNgoDonations([]);
      setNgoOrders([]);
      return () => {};
    }
    const unsubDon = subscribeNgoDonations(firebaseUser.uid, setNgoDonations);
    const unsubOrders = subscribeNgoOrders(firebaseUser.uid, setNgoOrders);
    return () => {
      unsubDon();
      unsubOrders();
    };
  }, [isNgo, firebaseUser?.uid]);

  const myListings = useMemo(() => {
    if (!isNgo || !firebaseUser?.uid) return [];
    return items.filter((i) => i.ngoId === firebaseUser.uid);
  }, [items, isNgo, firebaseUser?.uid]);

  const myListingsCount = myListings.length;

  const orderByItemId = useMemo(() => {
    const map = new Map();
    for (const o of ngoOrders) {
      if (o?.itemId && !map.has(o.itemId)) map.set(o.itemId, o);
    }
    return map;
  }, [ngoOrders]);

  const unacceptedOrdersCount = useMemo(
    () => ngoOrders.filter((o) => o.status === 'placed').length,
    [ngoOrders]
  );

  const toggleOnlyMine = () => {
    const next = !onlyMine;
    setOnlyMine(next);
    if (next) {
      setSelectedCategory('All');
      setSearch('');
      setShowSold(true);
    }
  };

  const unListedCollectedCount = useMemo(() => {
    if (!isNgo) return 0;
    const listedIds = new Set(
      items.map((i) => i.donationId).filter(Boolean)
    );
    return ngoDonations.filter(
      (d) =>
        !listedIds.has(d.donationId) &&
        ['accepted', 'picked_up', 'recycled', 'refurbished'].includes(d.status)
    ).length;
  }, [isNgo, ngoDonations, items]);

  const togglePublisher = (openState) => {
    const next = typeof openState === 'boolean' ? openState : !showPublisher;
    setShowPublisher(next);
    if (!next && searchParams.get('publish') === '1') {
      const copy = new URLSearchParams(searchParams);
      copy.delete('publish');
      setSearchParams(copy, { replace: true });
    }
  };

  const handleOpenEdit = (item) => {
    setEditingItemId(item.itemId);
    setEditForm({
      title: item.title || '',
      price: String(item.price || ''),
      specs: item.specs || '',
      repairSummary: item.repairSummary || '',
    });
  };

  const handleSaveEdit = async (e, itemId) => {
    e.preventDefault();
    setSavingItemId(itemId);
    setError('');
    try {
      await updateMarketplaceItem(itemId, userProfile, {
        title: editForm.title,
        price: Number(editForm.price),
        specs: editForm.specs,
        repairSummary: editForm.repairSummary,
      });
      setEditingItemId(null);
      notify({
        title: 'Listing updated',
        subtitle: `${editForm.title.trim()} saved cleanly.`,
        type: 'success',
      });
    } catch (err) {
      setError(err.message || 'Could not update listing.');
    } finally {
      setSavingItemId(null);
    }
  };

  const handleTogglePause = async (item) => {
    setSavingItemId(item.itemId);
    setError('');
    try {
      const nextPaused = !item.isPaused;
      await updateMarketplaceItem(item.itemId, userProfile, {
        isPaused: nextPaused,
      });
      notify({
        title: nextPaused ? 'Listing paused' : 'Listing live for buyers',
        subtitle: item.title,
        type: 'info',
      });
    } catch (err) {
      setError(err.message || 'Could not update listing visibility.');
    } finally {
      setSavingItemId(null);
    }
  };

  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      const isMine = Boolean(isNgo && firebaseUser?.uid && item.ngoId === firebaseUser.uid);
      if (item.isPaused && !isMine) return false;
      if (onlyMine && !isMine) return false;
      if (!onlyMine && !showSold && item.isSold) return false;
      if (
        selectedCategory !== 'All' &&
        String(item.category || '').toLowerCase() !==
          selectedCategory.toLowerCase()
      ) {
        return false;
      }
      if (search.trim()) {
        const q = search.toLowerCase();
        const matches =
          item.title?.toLowerCase().includes(q) ||
          item.specs?.toLowerCase().includes(q) ||
          item.repairSummary?.toLowerCase().includes(q) ||
          item.ngoName?.toLowerCase().includes(q);
        if (!matches) return false;
      }
      return true;
    });
  }, [items, search, selectedCategory, showSold, onlyMine, isNgo, firebaseUser?.uid]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-6 md:flex-row md:items-end">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-eco-emerald">
            <ShieldCheck className="h-3.5 w-3.5" />
            100% NGO-Audited Refurbished Tech
          </span>
          <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-slate-900">
            EcoLoop Reuse Marketplace
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {isNgo
              ? 'List your collected & refurbished devices for buyers, or browse all certified hardware.'
              : "Every listing displays the verified NGO's refurbishment summary and tested hardware trail."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {isNgo && isVerified && (
            <Magnetic maxOffset={5}>
              <button
                type="button"
                onClick={() => togglePublisher()}
                className="inline-flex items-center gap-2 rounded-xl bg-eco-emerald px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-900"
              >
                <Plus className="h-4 w-4" />
                {showPublisher
                  ? 'Close Add Product Form'
                  : unListedCollectedCount > 0
                  ? `Add Collected Device (${unListedCollectedCount})`
                  : 'Add Device to Marketplace'}
              </button>
            </Magnetic>
          )}

          {isNgo && (
            <>
              <button
                type="button"
                onClick={toggleOnlyMine}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold shadow-sm transition ${
                  onlyMine
                    ? 'border-eco-emerald bg-emerald-50 text-eco-emerald'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Package className="h-3.5 w-3.5" />
                My NGO Listings ({myListingsCount})
              </button>

              <Link
                to="/ngo/orders"
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-sm transition hover:border-eco-mint hover:text-eco-emerald"
              >
                <Truck className="h-3.5 w-3.5 text-eco-emerald" />
                Orders &amp; Delivery ({ngoOrders.length})
                {unacceptedOrdersCount > 0 && (
                  <span className="rounded-full bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
                    {unacceptedOrdersCount} new
                  </span>
                )}
              </Link>
            </>
          )}

          <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-sm">
            <input
              type="checkbox"
              checked={showSold}
              onChange={(e) => setShowSold(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-eco-emerald focus:ring-eco-mint"
            />
            Include sold devices
          </label>
        </div>
      </div>

      {/* NGO Verification Notice (if NGO not yet verified) */}
      {isNgo && !isVerified && (
        <div className="mt-6 flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
          <div>
            <p className="font-bold">NGO Verification Required to Publish Products</p>
            <p className="mt-0.5 text-xs">
              Once an EcoLoop Admin sets <code>isVerified: true</code> for your NGO
              account, you can add collected devices directly here for buyers to
              purchase.
            </p>
          </div>
        </div>
      )}

      {/* NGO Publisher Drawer */}
      <AnimatePresence>
        {isNgo && isVerified && showPublisher && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="mt-6"
          >
            <NgoMarketplacePublisher
              userProfile={userProfile}
              donations={ngoDonations}
              existingListings={items}
              onSuccess={(created) => {
                setBanner(
                  `"${created.title}" (₹${Number(created.price).toLocaleString(
                    'en-IN'
                  )}) is now live on the EcoLoop Reuse Marketplace for buyers!`
                );
                togglePublisher(false);
              }}
              onCancel={() => togglePublisher(false)}
            />
          </motion.div>
        )}
      </AnimatePresence>

      {banner && (
        <div className="mt-5 flex items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-eco-emerald">
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {banner}
          </span>
          <button
            type="button"
            onClick={() => setBanner('')}
            className="text-emerald-700 underline hover:text-emerald-950"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Filters Bar */}
      <div className="mt-6 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative max-w-md flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by device, specs, NGO, or repair summary..."
            className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-eco-mint focus:outline-none"
          />
        </div>

        <GlassNavGroup
          hoverLayoutId="marketplace-cat-hover"
          activeLayoutId="marketplace-cat-active"
          variant="light"
          className="flex flex-wrap items-center gap-2"
        >
          <Filter className="mr-1 h-4 w-4 text-slate-400" />
          {CATEGORIES.map((cat) => {
            const active = selectedCategory === cat;
            return (
              <GlassNavItem key={cat} id={cat} isActive={active}>
                <button
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-3 py-1.5 text-xs font-semibold transition-colors ${
                    active
                      ? 'text-white'
                      : 'rounded-xl border border-slate-200/80 bg-white/70 text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {cat}
                </button>
              </GlassNavItem>
            );
          })}
        </GlassNavGroup>
      </div>

      {/* My NGO Listings Active Banner */}
      {isNgo && onlyMine && (
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs">
          <div className="flex flex-wrap items-center gap-3 text-slate-700">
            <span className="font-bold text-eco-emerald">
              Showing Your NGO Listings ({myListingsCount})
            </span>
            <span>
              Available: {myListings.filter((i) => !i.isSold && !i.isPaused).length}
            </span>
            <span>Sold / Ordered: {myListings.filter((i) => i.isSold).length}</span>
            <span>Paused: {myListings.filter((i) => i.isPaused).length}</span>
          </div>
          <div className="flex items-center gap-3">
            <Link
              to="/ngo/orders"
              className="font-bold text-eco-emerald hover:underline"
            >
              Manage Orders &amp; Drop-Off &rarr;
            </Link>
            <button
              type="button"
              onClick={() => setOnlyMine(false)}
              className="font-semibold text-slate-500 underline hover:text-slate-800"
            >
              Show All Marketplace
            </button>
          </div>
        </div>
      )}

      {!isFirebaseConfigured && (
        <div className="mt-6 flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
          <div>
            <p className="font-semibold">Firebase is not configured yet</p>
            <p className="mt-0.5 text-xs text-amber-800">
              Add your <code className="rounded bg-amber-100 px-1">VITE_FIREBASE_*</code>{' '}
              keys to <code className="rounded bg-amber-100 px-1">client/.env</code>{' '}
              to load live refurbished listings from Firestore.
            </p>
          </div>
        </div>
      )}

      {error && (
        <div className="mt-6 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Grid */}
      {loading ? (
        <div className="mt-10 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-96 animate-pulse rounded-2xl border border-slate-200 bg-white p-5"
            >
              <div className="h-44 rounded-xl bg-slate-100" />
              <div className="mt-4 h-5 w-2/3 rounded bg-slate-100" />
              <div className="mt-2 h-4 w-full rounded bg-slate-100" />
              <div className="mt-6 h-16 rounded-xl bg-slate-100" />
            </div>
          ))}
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="mt-12 rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
          <Laptop className="mx-auto h-10 w-10 text-slate-400" />
          <h3 className="mt-3 text-base font-bold text-slate-900">
            No refurbished devices match your filters
          </h3>
          <p className="mt-1 text-sm text-slate-500">
            {isNgo && isVerified
              ? 'Click "Add Collected Device" above to publish tested or refurbished hardware for buyers.'
              : 'Try clearing your search or check back once verified NGOs publish newly refurbished units.'}
          </p>
          {isNgo && isVerified && !showPublisher && (
            <button
              type="button"
              onClick={() => togglePublisher(true)}
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-eco-emerald px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-emerald-900"
            >
              <Plus className="h-4 w-4" />
              Add First Product to Marketplace
            </button>
          )}
        </div>
      ) : (
        <div className="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {filteredItems.map((item) => {
            const isOwnerNgo = Boolean(
              isNgo &&
                isVerified &&
                firebaseUser?.uid &&
                item.ngoId === firebaseUser.uid
            );
            const isEditing = editingItemId === item.itemId;
            const photoCount = Array.isArray(item.imageUrls)
              ? item.imageUrls.length
              : item.imageUrl
              ? 1
              : 0;

            return (
              <SpotlightCard
                key={item.itemId}
                className="flex flex-col rounded-2xl border border-slate-200 bg-white shadow-sm"
              >
                {/* Image */}
                <div className="relative h-48 w-full bg-slate-100">
                  {item.imageUrl ? (
                    <img
                      src={item.imageUrl}
                      alt={item.title}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-slate-400">
                      <Laptop className="h-12 w-12" />
                    </div>
                  )}
                  <div className="absolute left-3 top-3 flex flex-wrap gap-1.5">
                    <span className="rounded-lg bg-slate-900/80 px-2.5 py-1 text-xs font-semibold text-white backdrop-blur">
                      {item.category}
                    </span>
                    {isOwnerNgo && (
                      <span className="rounded-lg bg-eco-emerald/90 px-2 py-1 text-[10px] font-bold text-white backdrop-blur">
                        Your Listing
                      </span>
                    )}
                    {item.isPaused && (
                      <span className="rounded-lg bg-amber-500/95 px-2 py-1 text-[10px] font-bold text-white">
                        Paused
                      </span>
                    )}
                  </div>
                  <div className="absolute right-3 top-3 flex items-center gap-1.5">
                    {photoCount > 1 && (
                      <span className="rounded-lg bg-slate-900/75 px-2 py-1 text-[10px] font-bold text-white backdrop-blur">
                        {photoCount} photos
                      </span>
                    )}
                    <StatusBadge status={item.isSold ? 'sold' : 'available'} />
                  </div>
                </div>

                {/* Body */}
                <div className="flex flex-1 flex-col p-5">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="line-clamp-1 text-base font-bold text-slate-900">
                      {item.title}
                    </h3>
                    <span className="shrink-0 text-lg font-extrabold text-eco-emerald">
                      ₹{Number(item.price || 0).toLocaleString('en-IN')}
                    </span>
                  </div>

                  <p className="mt-1 line-clamp-2 text-xs font-medium text-slate-500">
                    {item.specs}
                  </p>

                  {/* Transparent Refurbishment Trail Highlight */}
                  <div className="mt-4 rounded-xl border border-emerald-100 bg-emerald-50/60 p-3">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-eco-emerald">
                      <Wrench className="h-3.5 w-3.5" />
                      NGO Refurbishment Summary
                    </div>
                    <p className="mt-1 line-clamp-3 text-xs leading-relaxed text-slate-700">
                      {item.repairSummary || 'Inspected, cleaned, and stress-tested.'}
                    </p>
                  </div>

                  {/* Quick Edit Form for Owning NGO */}
                  {isEditing && isOwnerNgo && !item.isSold && (
                    <form
                      onSubmit={(e) => handleSaveEdit(e, item.itemId)}
                      className="mt-4 space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3"
                    >
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="text"
                          required
                          value={editForm.title}
                          onChange={(e) =>
                            setEditForm((p) => ({ ...p, title: e.target.value }))
                          }
                          placeholder="Title"
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs focus:border-eco-mint focus:outline-none"
                        />
                        <input
                          type="number"
                          min="1"
                          required
                          value={editForm.price}
                          onChange={(e) =>
                            setEditForm((p) => ({ ...p, price: e.target.value }))
                          }
                          placeholder="Price (₹)"
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs focus:border-eco-mint focus:outline-none"
                        />
                      </div>
                      <input
                        type="text"
                        required
                        value={editForm.specs}
                        onChange={(e) =>
                          setEditForm((p) => ({ ...p, specs: e.target.value }))
                        }
                        placeholder="Specs"
                        className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs focus:border-eco-mint focus:outline-none"
                      />
                      <textarea
                        rows={2}
                        required
                        value={editForm.repairSummary}
                        onChange={(e) =>
                          setEditForm((p) => ({
                            ...p,
                            repairSummary: e.target.value,
                          }))
                        }
                        placeholder="Repair summary"
                        className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs focus:border-eco-mint focus:outline-none"
                      />
                      <div className="flex gap-2">
                        <button
                          type="submit"
                          disabled={savingItemId === item.itemId}
                          className="inline-flex items-center gap-1 rounded-lg bg-eco-emerald px-3 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-900"
                        >
                          {savingItemId === item.itemId && (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          )}
                          Save Changes
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingItemId(null)}
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-600"
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  )}

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-500">
                    <span className="inline-flex items-center gap-1 font-medium text-slate-700">
                      <ShieldCheck className="h-3.5 w-3.5 text-eco-mint" />
                      {item.ngoName || 'Verified NGO'}
                    </span>

                    <div className="flex items-center gap-2">
                      {isOwnerNgo && !item.isSold && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              isEditing
                                ? setEditingItemId(null)
                                : handleOpenEdit(item)
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-bold text-slate-700 hover:border-eco-mint hover:text-eco-emerald"
                          >
                            <Pencil className="h-3 w-3" />
                            Edit
                          </button>
                          <button
                            type="button"
                            disabled={savingItemId === item.itemId}
                            onClick={() => handleTogglePause(item)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-bold text-slate-700 hover:border-amber-300 hover:text-amber-800"
                          >
                            {item.isPaused ? (
                              <>
                                <PlayCircle className="h-3 w-3 text-eco-emerald" />
                                Make Live
                              </>
                            ) : (
                              <>
                                <PauseCircle className="h-3 w-3 text-amber-600" />
                                Pause
                              </>
                            )}
                          </button>
                        </>
                      )}

                      {isOwnerNgo && item.isSold && orderByItemId.get(item.itemId) && (
                        <Link
                          to="/ngo/orders"
                          className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 text-[11px] font-bold text-sky-800 hover:bg-sky-100"
                        >
                          <Truck className="h-3 w-3" />
                          Order:{' '}
                          {orderByItemId.get(item.itemId).status === 'placed'
                            ? 'Accept & Deliver'
                            : orderByItemId
                                .get(item.itemId)
                                .status.replace(/_/g, ' ')}
                        </Link>
                      )}

                      <Magnetic maxOffset={5}>
                        <Link
                          to={`/marketplace/${item.itemId}`}
                          className="inline-flex items-center gap-1 font-bold text-eco-emerald hover:underline"
                        >
                          {isOwnerNgo ? 'View Listing' : 'Inspect Trail & Buy'}
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                      </Magnetic>
                    </div>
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

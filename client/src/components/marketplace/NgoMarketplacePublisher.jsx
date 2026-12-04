import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ImagePlus,
  Loader2,
  Package,
  Plus,
  ShoppingBag,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import {
  getRefurbishLogsByDonation,
  publishMarketplaceItem,
  uploadDeviceImages,
} from '../../firebase/firestoreHelpers';
import { GlassNavGroup, GlassNavItem } from '../motion/GlassNavGroup';
import { useIsland } from '../motion/IslandContext';

export const MARKETPLACE_CATEGORIES = [
  'Laptop',
  'Smartphone',
  'Tablet',
  'Monitor',
  'Desktop',
  'Peripherals',
  'Other',
];

const MAX_PHOTOS = 4;

function normalizeCategory(raw) {
  const found = MARKETPLACE_CATEGORIES.find(
    (c) => c.toLowerCase() === String(raw || '').trim().toLowerCase()
  );
  return found || 'Other';
}

function extractDonationImages(donation) {
  if (!donation) return [];
  if (Array.isArray(donation.imageUrls) && donation.imageUrls.length > 0) {
    return donation.imageUrls.filter((u) => typeof u === 'string' && u.length > 0);
  }
  return donation.imageUrl ? [donation.imageUrl] : [];
}

function buildDefaultSummary(donation, logs = []) {
  if (Array.isArray(logs) && logs.length > 0) {
    return logs
      .map(
        (l) =>
          `${l.repairNotes}${
            l.partsReplaced ? ` (Parts: ${l.partsReplaced})` : ''
          }`
      )
      .join(' • ');
  }
  const cond = donation?.condition ? ` (${donation.condition})` : '';
  return `Inspected, cleaned, and stress-tested by NGO technicians${cond}.`;
}

export default function NgoMarketplacePublisher({
  userProfile,
  donations = [],
  existingListings = [],
  presetDonation = null,
  onSuccess,
  onCancel,
}) {
  const { notify } = useIsland();

  const listedByDonationId = useMemo(() => {
    const map = new Map();
    for (const item of existingListings) {
      if (item?.donationId) {
        map.set(item.donationId, item);
      }
    }
    return map;
  }, [existingListings]);

  const unListedCollected = useMemo(
    () =>
      donations.filter(
        (d) =>
          !listedByDonationId.has(d.donationId) &&
          ['accepted', 'picked_up', 'recycled', 'refurbished'].includes(d.status)
      ),
    [donations, listedByDonationId]
  );

  const hasUserToggledModeRef = useRef(false);
  const [mode, setMode] = useState(() => {
    if (presetDonation) return 'from_donation';
    return unListedCollected.length > 0 ? 'from_donation' : 'direct';
  });

  const [selectedDonationId, setSelectedDonationId] = useState(
    () => presetDonation?.donationId || unListedCollected[0]?.donationId || ''
  );

  const selectedDonation = useMemo(() => {
    if (presetDonation) return presetDonation;
    if (mode !== 'from_donation' || !selectedDonationId) return null;
    return (
      donations.find((d) => d.donationId === selectedDonationId) || null
    );
  }, [presetDonation, mode, selectedDonationId, donations]);

  const [form, setForm] = useState({
    title: presetDonation?.deviceName || '',
    category: normalizeCategory(presetDonation?.category),
    price: '',
    specs: presetDonation?.description || '',
    repairSummary: presetDonation ? buildDefaultSummary(presetDonation) : '',
  });
  const [keptUrls, setKeptUrls] = useState(() =>
    extractDonationImages(presetDonation).slice(0, MAX_PHOTOS)
  );
  const [newPhotos, setNewPhotos] = useState([]);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // Auto-switch to collected donations once live snapshot loads if user hasn't picked a mode yet
  useEffect(() => {
    if (presetDonation || hasUserToggledModeRef.current) return;
    if (unListedCollected.length > 0 && mode === 'direct') {
      setMode('from_donation');
      setSelectedDonationId(unListedCollected[0].donationId);
    }
  }, [mode, presetDonation, unListedCollected]);

  // Auto-select first available collected device when switching to from_donation
  useEffect(() => {
    if (presetDonation) return;
    if (mode === 'from_donation' && !selectedDonationId && unListedCollected.length > 0) {
      setSelectedDonationId(unListedCollected[0].donationId);
    }
  }, [mode, presetDonation, selectedDonationId, unListedCollected]);

  // Populate form & load repair logs whenever the selected donation changes
  useEffect(() => {
    let active = true;
    const source = presetDonation || (mode === 'from_donation' ? selectedDonation : null);

    if (!source) {
      if (mode === 'direct') {
        setForm({
          title: '',
          category: 'Laptop',
          price: '',
          specs: '',
          repairSummary: '',
        });
        setKeptUrls([]);
      }
      return () => {};
    }

    setForm((prev) => ({
      ...prev,
      title: source.deviceName || '',
      category: normalizeCategory(source.category),
      specs: source.description || '',
      repairSummary: buildDefaultSummary(source),
    }));
    setKeptUrls(extractDonationImages(source).slice(0, MAX_PHOTOS));
    setError('');

    async function loadLogs() {
      setLoadingLogs(true);
      try {
        const logs = await getRefurbishLogsByDonation(source.donationId);
        if (!active) return;
        setForm((prev) => ({
          ...prev,
          repairSummary: buildDefaultSummary(source, logs),
        }));
      } catch {
        // Fallback summary already set above
      } finally {
        if (active) setLoadingLogs(false);
      }
    }

    loadLogs();
    return () => {
      active = false;
    };
  }, [presetDonation, selectedDonation, mode]);

  // Cleanup newly selected local preview URLs on unmount
  useEffect(() => {
    return () => {
      newPhotos.forEach((p) => {
        if (p.previewUrl) URL.revokeObjectURL(p.previewUrl);
      });
    };
  }, [newPhotos]);

  const handleModeChange = (nextMode) => {
    hasUserToggledModeRef.current = true;
    setMode(nextMode);
    setError('');
    if (nextMode === 'direct') {
      newPhotos.forEach((p) => {
        if (p.previewUrl) URL.revokeObjectURL(p.previewUrl);
      });
      setNewPhotos([]);
    }
  };

  const handlePickPhotos = (e) => {
    const picked = Array.from(e.target.files || []).filter((f) =>
      String(f.type || '').startsWith('image/')
    );
    e.target.value = '';
    if (picked.length === 0) return;

    const remainingSlots = MAX_PHOTOS - (keptUrls.length + newPhotos.length);
    if (remainingSlots <= 0) {
      setError(`Maximum ${MAX_PHOTOS} photos per marketplace listing.`);
      return;
    }

    const toAdd = picked.slice(0, remainingSlots).map((file, idx) => ({
      id: `${Date.now()}_${idx}_${file.name}`,
      file,
      previewUrl: URL.createObjectURL(file),
    }));
    setError('');
    setNewPhotos((prev) => [...prev, ...toAdd]);
  };

  const removeKeptUrl = (idx) => {
    setKeptUrls((prev) => prev.filter((_, i) => i !== idx));
  };

  const removeNewPhoto = (id) => {
    setNewPhotos((prev) => {
      const target = prev.find((p) => p.id === id);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((p) => p.id !== id);
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!userProfile?.isVerified) {
      setError('Your NGO must be verified by an Admin before listing items.');
      return;
    }

    const numericPrice = Number(form.price);
    if (!Number.isFinite(numericPrice) || numericPrice <= 0) {
      setError('Please enter a valid resale price greater than ₹0.');
      return;
    }

    if (mode === 'from_donation' && !presetDonation && !selectedDonation) {
      setError('Please select a collected donation or switch to Direct / Walk-in Device.');
      return;
    }

    setSubmitting(true);
    try {
      const uploadedUrls =
        newPhotos.length > 0
          ? await uploadDeviceImages(
              newPhotos.map((p) => p.file),
              'marketplace',
              userProfile.uid
            )
          : [];
      const mergedImages = [...keptUrls, ...uploadedUrls].slice(0, MAX_PHOTOS);

      const created = await publishMarketplaceItem({
        donationId:
          presetDonation?.donationId ||
          (mode === 'from_donation' ? selectedDonation?.donationId : null),
        ngoUser: userProfile,
        title: form.title.trim(),
        category: form.category,
        specs: form.specs.trim(),
        price: numericPrice,
        repairSummary: form.repairSummary.trim(),
        imageUrl: mergedImages[0] || '',
        imageUrls: mergedImages,
      });

      notify({
        title: 'Added to Reuse Marketplace',
        subtitle: `${created.title} (₹${numericPrice.toLocaleString('en-IN')}) is live for buyers.`,
        type: 'success',
      });

      newPhotos.forEach((p) => {
        if (p.previewUrl) URL.revokeObjectURL(p.previewUrl);
      });
      setNewPhotos([]);
      setForm((p) => ({ ...p, price: '' }));
      onSuccess?.(created, selectedDonation || presetDonation || null);
    } catch (err) {
      setError(err.message || 'Could not publish device to marketplace.');
    } finally {
      setSubmitting(false);
    }
  };

  const totalPhotosCount = keptUrls.length + newPhotos.length;

  return (
    <div className="rounded-2xl border border-emerald-200 bg-emerald-50/55 p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-eco-emerald">
            <Sparkles className="h-3.5 w-3.5" />
            {presetDonation
              ? 'Publish Collected Device to Marketplace'
              : 'NGO Reuse Marketplace Studio'}
          </span>
          <h3 className="mt-1 text-base font-extrabold text-slate-900">
            {presetDonation
              ? `List "${presetDonation.deviceName}" for Buyers`
              : 'Add Collected or Refurbished Device for Resale'}
          </h3>
        </div>

        <div className="flex items-center gap-2">
          {!presetDonation && (
            <GlassNavGroup
              hoverLayoutId="publisher-mode-hover"
              activeLayoutId="publisher-mode-active"
              variant="light"
              className="inline-flex rounded-xl border border-slate-200/80 bg-white/80 p-1"
            >
              <GlassNavItem id="from_donation" isActive={mode === 'from_donation'}>
                <button
                  type="button"
                  onClick={() => handleModeChange('from_donation')}
                  className={`px-3 py-1.5 text-xs font-bold transition-colors ${
                    mode === 'from_donation'
                      ? 'text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Collected Donations ({unListedCollected.length})
                </button>
              </GlassNavItem>
              <GlassNavItem id="direct" isActive={mode === 'direct'}>
                <button
                  type="button"
                  onClick={() => handleModeChange('direct')}
                  className={`px-3 py-1.5 text-xs font-bold transition-colors ${
                    mode === 'direct'
                      ? 'text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Direct / Walk-in Device
                </button>
              </GlassNavItem>
            </GlassNavGroup>
          )}

          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              aria-label="Close publish panel"
              className="rounded-xl border border-slate-200 bg-white p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Collected Donation Picker (when on Marketplace Studio) */}
      {!presetDonation && mode === 'from_donation' && (
        <div className="mt-4">
          <p className="text-xs font-bold text-slate-700">
            Select a Collected Device ({donations.length} assigned to your NGO)
          </p>
          {donations.length === 0 ? (
            <div className="mt-2 rounded-xl border border-dashed border-slate-300 bg-white p-4 text-xs text-slate-600">
              No collected donor pickups are assigned to your NGO yet. Pick up a
              donation from Pickup Requests or switch to{' '}
              <button
                type="button"
                onClick={() => handleModeChange('direct')}
                className="font-bold text-eco-emerald underline"
              >
                Direct / Walk-in Device
              </button>
              .
            </div>
          ) : (
            <div className="mt-2 grid max-h-48 grid-cols-1 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-3">
              {donations.map((d) => {
                const existingListing = listedByDonationId.get(d.donationId);
                const isSelected = selectedDonationId === d.donationId;
                const thumb = d.imageUrl || d.imageUrls?.[0] || '';
                return (
                  <button
                    key={d.donationId}
                    type="button"
                    disabled={Boolean(existingListing)}
                    onClick={() => setSelectedDonationId(d.donationId)}
                    className={`flex items-center gap-3 rounded-xl border p-2.5 text-left transition ${
                      existingListing
                        ? 'cursor-not-allowed border-slate-200 bg-slate-100/80 opacity-65'
                        : isSelected
                        ? 'border-eco-emerald bg-white ring-2 ring-emerald-200 shadow-sm'
                        : 'border-slate-200 bg-white hover:border-eco-mint'
                    }`}
                  >
                    {thumb ? (
                      <img
                        src={thumb}
                        alt={d.deviceName}
                        className="h-11 w-11 shrink-0 rounded-lg border border-slate-200 object-cover"
                      />
                    ) : (
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-400">
                        <Package className="h-5 w-5" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-bold text-slate-900">
                        {d.deviceName}
                      </p>
                      <p className="truncate text-[11px] text-slate-500">
                        {d.category} • Donor: {d.donorName}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-1">
                        {existingListing ? (
                          <span className="inline-flex items-center gap-1 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-eco-emerald">
                            <CheckCircle2 className="h-3 w-3" />
                            Listed (₹{Number(existingListing.price).toLocaleString('en-IN')})
                          </span>
                        ) : (
                          <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                            {d.status === 'recycled'
                              ? 'Recovered / Ready to List'
                              : d.status.replace('_', ' ')}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {error && (
        <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700">
          {error}
        </div>
      )}

      {/* Publish Details Form */}
      <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="sm:col-span-1">
            <label className="block text-[11px] font-semibold text-slate-700">
              Product Title *
            </label>
            <input
              type="text"
              required
              value={form.title}
              onChange={(e) =>
                setForm((p) => ({ ...p, title: e.target.value }))
              }
              placeholder="e.g., Samsung A20s (Screen Restored)"
              className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-eco-mint focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-700">
              Category *
            </label>
            <select
              value={form.category}
              onChange={(e) =>
                setForm((p) => ({ ...p, category: e.target.value }))
              }
              className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-eco-mint focus:outline-none"
            >
              {MARKETPLACE_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-700">
              Resale Price (₹ INR) *
            </label>
            <input
              type="number"
              min="1"
              step="1"
              required
              value={form.price}
              onChange={(e) =>
                setForm((p) => ({ ...p, price: e.target.value }))
              }
              placeholder="e.g., 4500"
              className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-eco-mint focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-slate-700">
            Hardware Specs &amp; Condition Details *
          </label>
          <input
            type="text"
            required
            value={form.specs}
            onChange={(e) =>
              setForm((p) => ({ ...p, specs: e.target.value }))
            }
            placeholder="e.g., 3GB RAM, 32GB Storage, New OLED display, 92% battery health"
            className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-eco-mint focus:outline-none"
          />
        </div>

        <div>
          <div className="flex items-center justify-between">
            <label className="block text-[11px] font-semibold text-slate-700">
              Transparent NGO Refurbishment Summary (Shown to Buyers) *
            </label>
            {loadingLogs && (
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-eco-emerald">
                <Loader2 className="h-3 w-3 animate-spin" />
                Loading repair logs...
              </span>
            )}
          </div>
          <textarea
            rows={2}
            required
            value={form.repairSummary}
            onChange={(e) =>
              setForm((p) => ({ ...p, repairSummary: e.target.value }))
            }
            placeholder="Describe repairs completed, parts replaced, diagnostics passed, and warranty..."
            className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-eco-mint focus:outline-none"
          />
        </div>

        {/* Product Photos (Carry-over from collected device + new post-repair uploads) */}
        <div>
          <div className="flex items-center justify-between">
            <label className="block text-[11px] font-semibold text-slate-700">
              Product Photos ({totalPhotosCount}/{MAX_PHOTOS})
            </label>
            {totalPhotosCount < MAX_PHOTOS && (
              <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-emerald-200 bg-white px-2.5 py-1 text-[11px] font-bold text-eco-emerald transition hover:bg-emerald-50">
                <ImagePlus className="h-3.5 w-3.5" />
                Upload Refurbished Photos
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={handlePickPhotos}
                  className="hidden"
                />
              </label>
            )}
          </div>

          {totalPhotosCount > 0 && (
            <div className="mt-2 flex flex-wrap gap-2.5">
              {keptUrls.map((url, idx) => (
                <div
                  key={`kept-${idx}`}
                  className="group relative h-16 w-16 overflow-hidden rounded-xl border border-slate-200 bg-white"
                >
                  <img
                    src={url}
                    alt={`Collected device photo ${idx + 1}`}
                    className="h-full w-full object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => removeKeptUrl(idx)}
                    aria-label="Remove photo"
                    className="absolute right-1 top-1 rounded-full bg-slate-900/80 p-0.5 text-white opacity-90 hover:bg-red-600"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ))}
              {newPhotos.map((p) => (
                <div
                  key={p.id}
                  className="group relative h-16 w-16 overflow-hidden rounded-xl border-2 border-eco-mint bg-white"
                >
                  <img
                    src={p.previewUrl}
                    alt="New listing preview"
                    className="h-full w-full object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => removeNewPhoto(p.id)}
                    aria-label="Remove new photo"
                    className="absolute right-1 top-1 rounded-full bg-slate-900/80 p-0.5 text-white opacity-90 hover:bg-red-600"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 rounded-xl bg-eco-emerald px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-900 disabled:opacity-60"
          >
            {submitting ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Publishing to Reuse Marketplace...
              </>
            ) : (
              <>
                <ShoppingBag className="h-3.5 w-3.5" />
                <Plus className="-ml-1 h-3 w-3" />
                Publish Product for Buyers
              </>
            )}
          </button>

          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-bold text-slate-600 transition hover:bg-slate-100"
            >
              Cancel
            </button>
          )}

          <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
            <Wrench className="h-3.5 w-3.5 text-eco-emerald" />
            Listed by {userProfile?.name || 'Verified NGO'}
          </span>
        </div>
      </form>
    </div>
  );
}

import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import {
  UploadCloud,
  Loader2,
  CheckCircle2,
  ShieldCheck,
  ShieldAlert,
  ScanSearch,
  Sparkles,
  Camera,
  Cpu,
  Plus,
  X,
  MapPin,
  ArrowRight,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  createDonation,
  uploadDeviceImages,
} from '../../firebase/firestoreHelpers';
import { verifyDonationImagesWithAI } from '../../utils/imageForensics';
import {
  geocodeAddress,
  isValidPickupLocation,
} from '../../utils/locationService';
import { useIsland } from '../../components/motion/IslandContext';
import Magnetic from '../../components/motion/Magnetic';
import LocationPickerMap from '../../components/maps/LocationPickerMap';
import LivePickupLocatorMap from '../../components/maps/LivePickupLocatorMap';

const MAX_PHOTOS = 5;

const CATEGORIES = [
  'Laptop',
  'Smartphone',
  'Tablet',
  'Monitor',
  'Desktop',
  'Peripherals',
  'Other',
];

const CONDITIONS = [
  'Working - Minor Wear',
  'Needs Repair / Battery Issue',
  'Broken Screen / Cosmetic Damage',
  'Parts Only / Non-Functional',
];

function RequiredMark() {
  return (
    <span className="ml-0.5 font-bold text-red-500" aria-hidden="true">
      *
    </span>
  );
}

function buildPhotoId(file) {
  return `${file.name}::${file.size}::${file.lastModified}`;
}

export default function DonateDevice() {
  const { firebaseUser, userProfile } = useAuth();
  const { notify } = useIsland();

  const [form, setForm] = useState({
    deviceName: '',
    category: 'Laptop',
    condition: CONDITIONS[0],
    description: '',
    pickupAddress: userProfile?.address || '',
  });
  const [pickupLocation, setPickupLocation] = useState(null);
  const [photos, setPhotos] = useState([]);
  const [scanState, setScanState] = useState({
    status: 'idle',
    signature: '',
    result: null,
    errorMessage: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [submitStatus, setSubmitStatus] = useState('Submitting Donation...');
  const [submittedDonation, setSubmittedDonation] = useState(null);
  const [error, setError] = useState('');

  const fileInputRef = useRef(null);
  const photosRef = useRef([]);
  photosRef.current = photos;

  useEffect(() => {
    if (userProfile?.address) {
      setForm((prev) =>
        prev.pickupAddress ? prev : { ...prev, pickupAddress: userProfile.address }
      );
    }
  }, [userProfile?.address]);

  useEffect(() => {
    return () => {
      photosRef.current.forEach((p) => URL.revokeObjectURL(p.previewUrl));
    };
  }, []);

  const currentSignature = useMemo(() => {
    const ids = photos.map((p) => p.id).join('|');
    return `${form.deviceName.trim().toLowerCase()}::${form.category}::${ids}`;
  }, [form.deviceName, form.category, photos]);

  const effectiveScanStatus =
    scanState.status === 'scanning'
      ? 'scanning'
      : scanState.signature === currentSignature
      ? scanState.status
      : 'idle';

  const activeScanResult =
    scanState.signature === currentSignature ? scanState.result : null;

  const isScanning = effectiveScanStatus === 'scanning';
  const isApproved =
    effectiveScanStatus === 'approved' && Boolean(activeScanResult?.approved);
  const isRejected = effectiveScanStatus === 'rejected';

  const handleChange = (e) => {
    setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }));
  };

  const handleFilesChange = (e) => {
    const incoming = Array.from(e.target.files || []);
    if (incoming.length === 0) return;

    const existingIds = new Set(photos.map((p) => p.id));
    const additions = [];
    let validationIssue = '';

    for (const file of incoming) {
      if (!file.type.startsWith('image/')) {
        validationIssue = `"${file.name}" is not a supported image (PNG, JPG, or WEBP).`;
        continue;
      }
      if (file.size > 10 * 1024 * 1024) {
        validationIssue = `"${file.name}" exceeds 10 MB. Please choose a smaller photo.`;
        continue;
      }
      const id = buildPhotoId(file);
      if (existingIds.has(id)) continue;
      if (photos.length + additions.length >= MAX_PHOTOS) {
        validationIssue = `You can attach up to ${MAX_PHOTOS} photos per donation.`;
        break;
      }
      existingIds.add(id);
      additions.push({
        id,
        file,
        previewUrl: URL.createObjectURL(file),
      });
    }

    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }

    if (additions.length > 0) {
      setPhotos((prev) => [...prev, ...additions]);
    }
    setError(validationIssue);
  };

  const handleRemovePhoto = (photoId) => {
    setPhotos((prev) => {
      const target = prev.find((p) => p.id === photoId);
      if (target) {
        URL.revokeObjectURL(target.previewUrl);
      }
      return prev.filter((p) => p.id !== photoId);
    });
    setError('');
  };

  const runHighEndAIScan = async () => {
    const cleanDeviceName = form.deviceName.trim();
    if (!cleanDeviceName) {
      setError('Enter the Device Name / Model (*) before scanning photos.');
      return null;
    }
    if (photos.length === 0) {
      setError('Upload at least one real device photo (*) before running AI verification.');
      return null;
    }
    if (!firebaseUser) {
      setError('Your donor session expired. Please sign in again.');
      return null;
    }

    const sigAtStart = currentSignature;
    setError('');
    setScanState({
      status: 'scanning',
      signature: sigAtStart,
      result: null,
      errorMessage: '',
    });

    try {
      const token = await firebaseUser.getIdToken();
      const result = await verifyDonationImagesWithAI({
        token,
        deviceName: cleanDeviceName,
        category: form.category,
        condition: form.condition,
        description: form.description.trim(),
        files: photos.map((p) => p.file),
      });

      const nextStatus = result.approved ? 'approved' : 'rejected';
      setScanState({
        status: nextStatus,
        signature: sigAtStart,
        result,
        errorMessage: '',
      });

      notify({
        title: result.approved ? 'Photos verified real' : 'Photo check failed',
        subtitle: result.approved
          ? `${result.detectedDevice || cleanDeviceName} (${result.authenticityScore}% real)`
          : result.rejectionReason || 'Only real photos matching your device can donate.',
        type: result.approved ? 'ai' : 'warning',
      });

      return { result, signature: sigAtStart };
    } catch (err) {
      const msg = err.message || 'AI image verification could not complete.';
      setScanState({
        status: 'error',
        signature: sigAtStart,
        result: null,
        errorMessage: msg,
      });
      setError(msg);
      return null;
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting || isScanning) return;

    const deviceName = form.deviceName.trim();
    const description = form.description.trim();
    const pickupAddress = form.pickupAddress.trim();

    if (!firebaseUser?.uid) {
      setError('Your donor session expired. Please log in again before submitting.');
      return;
    }
    if (!deviceName || !description || !pickupAddress) {
      setError('Please complete all required (*) fields before submitting.');
      return;
    }
    if (photos.length === 0) {
      setError('At least 1 real photo of your device (*) is required to donate.');
      return;
    }
    if (isRejected) {
      setError(
        activeScanResult?.rejectionReason ||
          'Donation blocked: replace flagged AI-generated or mismatched photos before donating.'
      );
      return;
    }

    setError('');
    setSubmitting(true);

    try {
      let verifiedPayload = isApproved ? activeScanResult : null;

      if (!verifiedPayload) {
        setSubmitStatus('Running high-end AI photo scan...');
        const scanOutput = await runHighEndAIScan();
        if (!scanOutput?.result?.approved) {
          if (scanOutput?.result && !scanOutput.result.approved) {
            setError(
              scanOutput.result.rejectionReason ||
                'Donation blocked: images failed real-photo or device-match verification.'
            );
          }
          return;
        }
        verifiedPayload = scanOutput.result;
      }

      setSubmitStatus(`Preparing ${photos.length} verified photo(s)...`);
      const imageUrls = await uploadDeviceImages(
        photos.map((p) => p.file),
        'donations',
        firebaseUser.uid
      );

      let finalLocation = isValidPickupLocation(pickupLocation)
        ? pickupLocation
        : null;
      if (!finalLocation && pickupAddress) {
        setSubmitStatus('Resolving pickup coordinates...');
        try {
          finalLocation = await geocodeAddress(pickupAddress);
        } catch {
          finalLocation = null;
        }
      }

      setSubmitStatus('Submitting Donation...');
      const created = await createDonation({
        donorId: firebaseUser.uid,
        donorName: userProfile?.name || 'EcoLoop Donor',
        deviceName,
        category: form.category,
        condition: form.condition,
        description,
        imageUrl: imageUrls[0] || '',
        imageUrls,
        pickupAddress,
        pickupLocation: finalLocation,
        aiVerification: {
          verified: true,
          authenticityScore: verifiedPayload.authenticityScore,
          matchScore: verifiedPayload.matchScore,
          detectedDevice: verifiedPayload.detectedDevice || deviceName,
          detectedCategory: verifiedPayload.detectedCategory || form.category,
          photoCount: imageUrls.length,
          model: verifiedPayload.model || 'gemini-vision',
          verifiedAt: verifiedPayload.verifiedAt || new Date().toISOString(),
        },
      });

      notify({
        title: 'Donation submitted',
        subtitle: `${deviceName} verified & queued for NGO pickup.`,
        type: 'success',
      });
      setSubmittedDonation(created);
    } catch (err) {
      console.error('[DonateDevice] Submit error:', err);
      setError(err.message || 'Failed to submit donation. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDonateAnother = () => {
    photos.forEach((p) => URL.revokeObjectURL(p.previewUrl));
    setPhotos([]);
    setScanState({ status: 'idle', signature: '', result: null, errorMessage: '' });
    setPickupLocation(null);
    setSubmittedDonation(null);
    setError('');
    setForm((prev) => ({
      ...prev,
      deviceName: '',
      description: '',
    }));
  };

  const perImageMap = useMemo(() => {
    const map = new Map();
    if (Array.isArray(activeScanResult?.perImage)) {
      activeScanResult.perImage.forEach((item) => {
        map.set(Number(item.index), item);
      });
    }
    return map;
  }, [activeScanResult]);

  if (submittedDonation) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <div className="rounded-2xl border border-emerald-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-5">
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-emerald-100 text-eco-emerald">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-eco-emerald">
                  Real-Time Pickup Locator Active
                </span>
                <h1 className="mt-0.5 text-2xl font-extrabold text-slate-900">
                  {submittedDonation.deviceName} Queued for Pickup
                </h1>
                <p className="mt-1 text-sm text-slate-600">
                  Keep this tracker open or check My Donations anytime—status and
                  live NGO arrival coordinates stream automatically.
                </p>
              </div>
            </div>
          </div>

          <div className="mt-6">
            <LivePickupLocatorMap
              donationId={submittedDonation.donationId}
              initialDonation={submittedDonation}
            />
          </div>

          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <Link
              to="/donor/donations"
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-eco-emerald px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-900"
            >
              View All My Donations
              <ArrowRight className="h-4 w-4" />
            </Link>
            <button
              type="button"
              onClick={handleDonateAnother}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-5 py-3 text-sm font-bold text-slate-700 transition hover:bg-slate-100"
            >
              <Plus className="h-4 w-4" />
              Donate Another Device
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-eco-emerald">
              Schedule E-Waste Pickup
            </span>
            <h1 className="mt-1 text-2xl font-extrabold text-slate-900">
              Donate an Electronic Device
            </h1>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-[11px] font-bold text-eco-emerald">
            <ScanSearch className="h-3.5 w-3.5" />
            AI Real-Photo Guard Active
          </span>
        </div>

        <p className="mt-1.5 text-sm text-slate-600">
          Provide device details and upload original camera photos. Our high-end
          AI forensic scanner verifies that photos are real (not AI-generated or
          stock renders) and match your declared hardware.
        </p>

        {error && (
          <div className="mt-5 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs font-medium text-red-700">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-5">
          <div>
            <label
              htmlFor="donate-device-name"
              className="block text-xs font-semibold uppercase tracking-wide text-slate-600"
            >
              Device Name / Model
              <RequiredMark />
            </label>
            <input
              id="donate-device-name"
              type="text"
              name="deviceName"
              required
              value={form.deviceName}
              onChange={handleChange}
              placeholder="e.g., Dell Latitude 5490 (i5 8th Gen)"
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-eco-mint focus:bg-white focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="donate-category"
                className="block text-xs font-semibold uppercase tracking-wide text-slate-600"
              >
                Category
                <RequiredMark />
              </label>
              <select
                id="donate-category"
                name="category"
                value={form.category}
                onChange={handleChange}
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-eco-mint focus:bg-white focus:outline-none"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="donate-condition"
                className="block text-xs font-semibold uppercase tracking-wide text-slate-600"
              >
                Condition
                <RequiredMark />
              </label>
              <select
                id="donate-condition"
                name="condition"
                value={form.condition}
                onChange={handleChange}
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-eco-mint focus:bg-white focus:outline-none"
              >
                {CONDITIONS.map((cond) => (
                  <option key={cond} value={cond}>
                    {cond}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="donate-description"
              className="block text-xs font-semibold uppercase tracking-wide text-slate-600"
            >
              Specs &amp; Issue Description
              <RequiredMark />
            </label>
            <textarea
              id="donate-description"
              name="description"
              rows={3}
              required
              value={form.description}
              onChange={handleChange}
              placeholder="Mention RAM/storage, charger availability, battery health, or specific faults..."
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-eco-mint focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="donate-pickup-address"
              className="block text-xs font-semibold uppercase tracking-wide text-slate-600"
            >
              Pickup Address &amp; Map Pin
              <RequiredMark />
            </label>
            <textarea
              id="donate-pickup-address"
              name="pickupAddress"
              rows={2}
              required
              value={form.pickupAddress}
              onChange={handleChange}
              placeholder="Full pickup address with landmark & contact timing (or pin on the map below)"
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-eco-mint focus:bg-white focus:outline-none"
            />
            <div className="mt-3">
              <LocationPickerMap
                value={pickupLocation}
                onChange={setPickupLocation}
                onAddressResolved={(resolvedAddress) => {
                  if (!resolvedAddress) return;
                  setForm((prev) => ({
                    ...prev,
                    pickupAddress: resolvedAddress,
                  }));
                }}
              />
            </div>
          </div>

          {/* Multi-Photo Upload + High-End AI Scanner */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="device-photo-input"
                className="block text-xs font-semibold uppercase tracking-wide text-slate-600"
              >
                Device Photos (1–{MAX_PHOTOS} Real Photos)
                <RequiredMark />
              </label>
              <span className="text-[11px] font-medium text-slate-500">
                {photos.length}/{MAX_PHOTOS} attached
              </span>
            </div>

            <div className="mt-1.5 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/80 p-4 transition hover:border-eco-mint">
              {photos.length === 0 ? (
                <label
                  htmlFor="device-photo-input"
                  className="flex cursor-pointer flex-col items-center justify-center py-6 text-center"
                >
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-100/80 text-eco-emerald">
                    <Camera className="h-6 w-6" />
                  </div>
                  <span className="mt-2.5 text-sm font-semibold text-slate-800">
                    Click to upload real photos of your device
                  </span>
                  <span className="mt-1 max-w-md text-xs text-slate-500">
                    Add 1 or more angles (front, label, ports). AI-generated,
                    rendered, or stock images are automatically rejected.
                  </span>
                  <span className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-1.5 text-xs font-bold text-eco-emerald shadow-sm ring-1 ring-slate-200">
                    <UploadCloud className="h-3.5 w-3.5" />
                    Select Photos (PNG, JPG, WEBP)
                  </span>
                </label>
              ) : (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    <AnimatePresence>
                      {photos.map((photo, idx) => {
                        const verdict = perImageMap.get(idx);
                        const passed =
                          verdict?.isRealPhoto && verdict?.matchesClaimedDevice;
                        const failed = verdict && !passed;

                        return (
                          <motion.div
                            key={photo.id}
                            layout
                            initial={{ opacity: 0, scale: 0.96 }}
                            animate={{ opacity: 1, scale: 1 }}
                            exit={{ opacity: 0, scale: 0.94 }}
                            className={`group relative overflow-hidden rounded-xl border bg-white shadow-sm ${
                              failed
                                ? 'border-red-400 ring-2 ring-red-200'
                                : passed
                                ? 'border-emerald-400 ring-2 ring-emerald-100'
                                : 'border-slate-200'
                            }`}
                          >
                            <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-900/5">
                              <img
                                src={photo.previewUrl}
                                alt={`Device photo ${idx + 1}`}
                                className="h-full w-full object-cover"
                              />

                              {/* High-End Laser Forensic Scanning Overlay */}
                              {isScanning && (
                                <div className="absolute inset-0 bg-slate-950/45 backdrop-blur-[1px]">
                                  <div
                                    className="absolute inset-0 opacity-30"
                                    style={{
                                      backgroundImage:
                                        'linear-gradient(to right, rgba(16,185,129,0.35) 1px, transparent 1px), linear-gradient(to bottom, rgba(16,185,129,0.35) 1px, transparent 1px)',
                                      backgroundSize: '18px 18px',
                                    }}
                                  />
                                  <motion.div
                                    initial={{ y: '-10%' }}
                                    animate={{ y: ['0%', '380%', '0%'] }}
                                    transition={{
                                      repeat: Infinity,
                                      duration: 1.9,
                                      ease: 'easeInOut',
                                    }}
                                    className="h-1 w-full bg-gradient-to-r from-transparent via-emerald-400 to-transparent shadow-[0_0_16px_4px_rgba(16,185,129,0.85)]"
                                  />
                                  <div className="absolute inset-x-0 bottom-2 flex justify-center">
                                    <span className="inline-flex items-center gap-1 rounded-full bg-slate-900/85 px-2.5 py-0.5 text-[10px] font-bold tracking-wider text-emerald-300 ring-1 ring-emerald-400/50">
                                      <Sparkles className="h-3 w-3 animate-pulse" />
                                      FORENSIC SCAN
                                    </span>
                                  </div>
                                </div>
                              )}

                              {/* Corner Cover & Remove Controls */}
                              <span className="absolute left-2 top-2 rounded-md bg-slate-900/75 px-1.5 py-0.5 text-[10px] font-bold text-white backdrop-blur-sm">
                                {idx === 0 ? 'Cover' : `#${idx + 1}`}
                              </span>

                              <button
                                type="button"
                                disabled={isScanning || submitting}
                                onClick={() => handleRemovePhoto(photo.id)}
                                title="Remove photo"
                                className="absolute right-2 top-2 inline-flex h-6 w-6 items-center justify-center rounded-full bg-slate-900/75 text-white transition hover:bg-red-600 disabled:opacity-40"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </div>

                            {/* Per-Photo Metadata & AI Verdict Footer */}
                            <div className="p-2.5">
                              <p className="truncate text-[11px] font-semibold text-slate-700">
                                {photo.file.name}
                              </p>
                              {verdict ? (
                                <div className="mt-1 space-y-1">
                                  <span
                                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                      passed
                                        ? 'bg-emerald-50 text-eco-emerald'
                                        : 'bg-red-50 text-red-700'
                                    }`}
                                  >
                                    {passed ? (
                                      <ShieldCheck className="h-3 w-3" />
                                    ) : (
                                      <ShieldAlert className="h-3 w-3" />
                                    )}
                                    {!verdict.isRealPhoto
                                      ? `${verdict.authenticityLabel.replace(/_/g, ' ')} (${verdict.authenticityConfidence}%)`
                                      : !verdict.matchesClaimedDevice
                                      ? 'DEVICE MISMATCH'
                                      : `REAL PHOTO • ${verdict.authenticityConfidence}%`}
                                  </span>
                                  <p
                                    className={`line-clamp-2 text-[10px] leading-snug ${
                                      passed ? 'text-slate-500' : 'text-red-600'
                                    }`}
                                  >
                                    {verdict.verdictReason}
                                  </p>
                                </div>
                              ) : (
                                <p className="mt-0.5 text-[10px] text-slate-400">
                                  {Math.max(1, Math.round(photo.file.size / 1024))} KB • Ready for AI scan
                                </p>
                              )}
                            </div>
                          </motion.div>
                        );
                      })}
                    </AnimatePresence>

                    {photos.length < MAX_PHOTOS && (
                      <label
                        htmlFor="device-photo-input"
                        className="flex min-h-[160px] cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white/80 p-4 text-center transition hover:border-eco-mint hover:bg-emerald-50/40"
                      >
                        <Plus className="h-6 w-6 text-eco-emerald" />
                        <span className="mt-1.5 text-xs font-bold text-slate-700">
                          Add More Photos
                        </span>
                        <span className="mt-0.5 text-[10px] text-slate-500">
                          Up to {MAX_PHOTOS - photos.length} more
                        </span>
                      </label>
                    )}
                  </div>

                  {/* High-End AI Verification Control & Forensic Summary */}
                  <div
                    className={`rounded-xl border p-4 ${
                      isApproved
                        ? 'border-emerald-200 bg-emerald-50/80'
                        : isRejected
                        ? 'border-red-200 bg-red-50/90'
                        : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                      <div className="flex items-start gap-2.5">
                        <div
                          className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                            isApproved
                              ? 'bg-emerald-600 text-white'
                              : isRejected
                              ? 'bg-red-600 text-white'
                              : 'bg-slate-900 text-emerald-400'
                          }`}
                        >
                          {isScanning ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : isApproved ? (
                            <ShieldCheck className="h-4 w-4" />
                          ) : isRejected ? (
                            <ShieldAlert className="h-4 w-4" />
                          ) : (
                            <Cpu className="h-4 w-4" />
                          )}
                        </div>
                        <div>
                          <p className="text-xs font-bold text-slate-900">
                            {isScanning
                              ? 'High-End AI Forensics Scanning...'
                              : isApproved
                              ? 'Verified Authentic Hardware Photo(s)'
                              : isRejected
                              ? 'Blocked: Failed Real-Photo or Device Check'
                              : 'AI Photo Authenticity Scan Required'}
                          </p>
                          <p className="mt-0.5 text-[11px] text-slate-600">
                            {isScanning
                              ? `Analyzing metadata headers, micro-textures, ports, and matching "${form.deviceName.trim() || form.category}"...`
                              : isApproved
                              ? `Detected: ${activeScanResult?.detectedDevice} • Real Photo Score ${activeScanResult?.authenticityScore}% • Match ${activeScanResult?.matchScore}%`
                              : isRejected
                              ? activeScanResult?.rejectionReason ||
                                activeScanResult?.summary ||
                                'Uploaded photo(s) did not pass authenticity or device-match verification.'
                              : 'Verify that uploaded photos are genuine camera shots matching your device before donating.'}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={runHighEndAIScan}
                        disabled={isScanning || submitting || !form.deviceName.trim()}
                        className={`inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold shadow-sm transition disabled:cursor-not-allowed disabled:opacity-50 ${
                          isApproved
                            ? 'border border-emerald-300 bg-white text-eco-emerald hover:bg-emerald-50'
                            : 'bg-slate-900 text-white hover:bg-slate-800'
                        }`}
                      >
                        <ScanSearch className="h-3.5 w-3.5 text-emerald-400" />
                        {isScanning
                          ? 'Scanning...'
                          : isApproved
                          ? 'Re-Scan Photos'
                          : 'Verify Photos with AI'}
                      </button>
                    </div>

                    {activeScanResult?.forensicHighlights?.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-1.5 border-t border-slate-200/70 pt-3">
                        {activeScanResult.forensicHighlights.map((note, i) => (
                          <span
                            key={i}
                            className="inline-flex items-center rounded-md bg-white/80 px-2 py-0.5 text-[10px] font-medium text-slate-700 ring-1 ring-slate-200/80"
                          >
                            {note}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              <input
                id="device-photo-input"
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                onChange={handleFilesChange}
                className="hidden"
              />
            </div>
          </div>

          <Magnetic
            className="w-full"
            disabled={submitting || isScanning || isRejected}
          >
            <button
              type="submit"
              disabled={submitting || isScanning || isRejected}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-eco-emerald py-3.5 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-900 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {submitStatus}
                </>
              ) : isScanning ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Scanning Photos with AI...
                </>
              ) : isRejected ? (
                <>
                  <ShieldAlert className="h-4 w-4" />
                  Blocked: Replace Flagged Photo(s) to Donate
                </>
              ) : isApproved ? (
                <>
                  <CheckCircle2 className="h-4 w-4" />
                  Submit Verified E-Waste Donation
                </>
              ) : (
                <>
                  <ScanSearch className="h-4 w-4" />
                  Scan Photos &amp; Submit Donation
                </>
              )}
            </button>
          </Magnetic>
        </form>
      </div>
    </div>
  );
}

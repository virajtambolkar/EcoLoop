import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  addDoc,
  updateDoc,
  query,
  where,
  onSnapshot,
  runTransaction,
  serverTimestamp,
} from 'firebase/firestore';
import {
  ref,
  uploadBytesResumable,
  getDownloadURL,
} from 'firebase/storage';
import axios from 'axios';
import { db, auth, storage, isFirebaseConfigured } from './config';

const API_BASE = import.meta.env?.VITE_API_BASE_URL || '';

const STORAGE_UPLOAD_TIMEOUT_MS = 3500;
const FIRESTORE_WRITE_TIMEOUT_MS = 15000;
const MAX_INLINE_IMAGE_BYTES = 280000;
let storageUploadUnavailable = false;

function withTimeout(promise, ms, message) {
  let timer = null;
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const err = new Error(message);
      err.code = 'operation-timeout';
      reject(err);
    }, ms);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

function assertFirebase() {
  if (!isFirebaseConfigured || !db) {
    throw new Error(
      'Firebase is not configured. Please add your VITE_FIREBASE_* keys to client/.env.'
    );
  }
}

export function toMillis(ts) {
  if (!ts) return 0;
  if (typeof ts.toMillis === 'function') return ts.toMillis();
  if (typeof ts.seconds === 'number') return ts.seconds * 1000;
  const parsed = new Date(ts).getTime();
  return Number.isNaN(parsed) ? 0 : parsed;
}

export function sortByDateDesc(items, field = 'createdAt') {
  return [...items].sort((a, b) => toMillis(b[field]) - toMillis(a[field]));
}

export function formatTimestamp(ts) {
  const ms = toMillis(ts);
  if (!ms) return 'Just now';
  return new Date(ms).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

// ==========================================
// 1. USERS COLLECTION
// ==========================================
export async function createUserProfile(uid, profileData) {
  assertFirebase();
  const userRef = doc(db, 'users', uid);
  const role = profileData.role || 'donor';
  const name = profileData.name?.trim() || 'EcoLoop User';
  const phone = profileData.phone?.trim() || '';
  const address = profileData.address?.trim() || '';
  const isVerified = role === 'ngo' ? false : true;
  const payload = {
    uid,
    name,
    email: profileData.email?.trim() || '',
    role,
    roles: role === 'admin' ? ['admin'] : [role],
    roleProfiles: {
      [role]: {
        name,
        phone,
        address,
        isVerified,
        registeredAt: new Date().toISOString(),
      },
    },
    phone,
    address,
    // NGOs start unverified until an Admin approves them
    isVerified,
    createdAt: serverTimestamp(),
  };
  await setDoc(userRef, payload);
  return payload;
}

export async function getUserProfile(uid) {
  assertFirebase();
  const snap = await getDoc(doc(db, 'users', uid));
  if (!snap.exists()) return null;
  return { uid: snap.id, ...snap.data() };
}

export async function updateUserLocation(uid, location, updateAddressText = false) {
  assertFirebase();
  if (!uid || !location) return;
  const payload = {
    location: {
      lat: Number(location.lat),
      lng: Number(location.lng),
      formattedAddress: String(location.formattedAddress || '').trim(),
      updatedAt: serverTimestamp(),
    },
    updatedAt: serverTimestamp(),
  };
  if (updateAddressText && location.formattedAddress) {
    payload.address = String(location.formattedAddress).trim();
  }
  await updateDoc(doc(db, 'users', uid), payload);
}

export async function getAllNgos() {
  assertFirebase();
  const q = query(collection(db, 'users'), where('role', '==', 'ngo'));
  const snap = await getDocs(q);
  return sortByDateDesc(
    snap.docs.map((d) => ({ uid: d.id, ...d.data() })),
    'createdAt'
  );
}

export async function setNgoVerification(ngoUid, isVerified) {
  assertFirebase();
  const userRef = doc(db, 'users', ngoUid);
  try {
    await updateDoc(userRef, {
      isVerified: Boolean(isVerified),
      verifiedAt: serverTimestamp(),
    });
  } catch (err) {
    if (err?.code === 'permission-denied' && auth?.currentUser) {
      const idToken = await auth.currentUser.getIdToken();
      await axios.patch(
        `${API_BASE}/api/admin/ngos/${ngoUid}/verify`,
        { isVerified: Boolean(isVerified) },
        { headers: { Authorization: `Bearer ${idToken}` } }
      );
      return;
    }
    throw err;
  }
}

export async function getAllUsers() {
  assertFirebase();
  const snap = await getDocs(collection(db, 'users'));
  return sortByDateDesc(
    snap.docs.map((d) => ({ uid: d.id, ...d.data() })),
    'createdAt'
  );
}

// ==========================================
// 2. DONATIONS COLLECTION & IMAGE UPLOAD
// ==========================================
function dataUrlToBlob(dataUrl) {
  const [header, base64 = ''] = String(dataUrl).split(',');
  const mimeMatch = header.match(/data:([^;]+);base64/);
  const mime = mimeMatch ? mimeMatch[1] : 'image/jpeg';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () =>
      reject(new Error('Could not read the selected image file.'));
    reader.readAsDataURL(file);
  });
}

/**
 * Resize and JPEG-compress a device photo in the browser so both Storage
 * uploads and Firestore inline-photo fallbacks remain compact and fast.
 */
async function compressDeviceImage(
  file,
  { maxDimension = 960, maxDataUrlBytes = MAX_INLINE_IMAGE_BYTES } = {}
) {
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    if (typeof FileReader !== 'undefined' && file.size <= maxDataUrlBytes) {
      const dataUrl = await readFileAsDataUrl(file);
      return { blob: file, dataUrl };
    }
    throw new Error('Image compression requires a browser environment.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () =>
        reject(
          new Error(
            'Unable to decode this image file. Please select a valid PNG, JPG, or WEBP photo.'
          )
        );
      el.src = objectUrl;
    });

    const naturalW = img.naturalWidth || img.width || 1;
    const naturalH = img.naturalHeight || img.height || 1;
    const scalePresets = [maxDimension, 720, 540];
    const qualityPresets = [0.8, 0.66, 0.52];

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context is unavailable for image compression.');
    }

    let bestDataUrl = '';
    for (const targetMax of scalePresets) {
      const scale = Math.min(1, targetMax / Math.max(naturalW, naturalH));
      const width = Math.max(1, Math.round(naturalW * scale));
      const height = Math.max(1, Math.round(naturalH * scale));
      canvas.width = width;
      canvas.height = height;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);

      for (const quality of qualityPresets) {
        bestDataUrl = canvas.toDataURL('image/jpeg', quality);
        if (bestDataUrl.length <= maxDataUrlBytes) {
          return { blob: dataUrlToBlob(bestDataUrl), dataUrl: bestDataUrl };
        }
      }
    }

    return { blob: dataUrlToBlob(bestDataUrl), dataUrl: bestDataUrl };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function uploadWithBoundedTimeout(storageRef, blob, timeoutMs) {
  return new Promise((resolve, reject) => {
    const task = uploadBytesResumable(storageRef, blob, {
      contentType: blob.type || 'image/jpeg',
    });

    let settled = false;
    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      fn(value);
    };

    const timer = setTimeout(() => {
      try {
        task.cancel();
      } catch {
        // Ignore cancellation errors on torn-down tasks
      }
      const timeoutErr = new Error('Firebase Storage upload timed out.');
      timeoutErr.code = 'storage/timeout';
      finish(reject, timeoutErr);
    }, timeoutMs);

    task.on(
      'state_changed',
      undefined,
      (err) => finish(reject, err),
      async () => {
        try {
          const url = await withTimeout(
            getDownloadURL(task.snapshot.ref),
            timeoutMs,
            'Timed out retrieving uploaded image URL.'
          );
          finish(resolve, url);
        } catch (err) {
          finish(reject, err);
        }
      }
    );
  });
}

export async function uploadDeviceImage(
  file,
  folder = 'donations',
  ownerId = 'anon',
  compressionOptions = {}
) {
  assertFirebase();
  const { blob, dataUrl } = await compressDeviceImage(file, compressionOptions);

  if (storage && !storageUploadUnavailable) {
    const safeBase = (file.name || 'device')
      .replace(/\.[^/.]+$/, '')
      .replace(/[^a-zA-Z0-9._-]/g, '_');
    const storageRef = ref(
      storage,
      `${folder}/${ownerId}/${Date.now()}_${safeBase}.jpg`
    );

    try {
      return await uploadWithBoundedTimeout(
        storageRef,
        blob,
        STORAGE_UPLOAD_TIMEOUT_MS
      );
    } catch (err) {
      // If bucket isn't provisioned (404), CORS fails, or upload times out,
      // skip Storage retries for the rest of this session and use the compressed photo cleanly.
      storageUploadUnavailable = true;
      console.warn(
        '[EcoLoop Storage] Using compressed photo fallback because Storage upload failed:',
        err?.code || err?.message
      );
    }
  }

  if (!dataUrl || dataUrl.length > 650000) {
    throw new Error(
      'Image could not be uploaded and compressed image exceeds Firestore limits. Try a smaller photo or fewer images.'
    );
  }
  return dataUrl;
}

export async function uploadDeviceImages(
  files = [],
  folder = 'donations',
  ownerId = 'anon'
) {
  assertFirebase();
  const validFiles = Array.from(files || []).filter(Boolean);
  if (validFiles.length === 0) return [];

  const isMulti = validFiles.length > 1;
  const maxDimension = isMulti ? 760 : 960;
  const maxDataUrlBytes = isMulti
    ? Math.max(95000, Math.floor(660000 / (validFiles.length + 1)))
    : MAX_INLINE_IMAGE_BYTES;

  const uploadedUrls = [];
  for (const file of validFiles) {
    const url = await uploadDeviceImage(file, folder, ownerId, {
      maxDimension,
      maxDataUrlBytes,
    });
    uploadedUrls.push(url);
  }
  return uploadedUrls;
}

export async function createDonation({
  donorId,
  donorName,
  deviceName,
  category,
  condition,
  description,
  imageUrl = '',
  imageUrls = [],
  pickupAddress,
  pickupLocation = null,
  aiVerification = null,
}) {
  assertFirebase();
  if (!donorId) {
    throw new Error('Your donor session expired. Please sign in again.');
  }

  const normalizedUrls = Array.isArray(imageUrls)
    ? imageUrls.filter((u) => typeof u === 'string' && u.length > 0)
    : [];
  const primaryImageUrl = normalizedUrls[0] || imageUrl || '';
  const allImageUrls =
    normalizedUrls.length > 0
      ? normalizedUrls
      : primaryImageUrl
      ? [primaryImageUrl]
      : [];

  const totalInlineBytes =
    primaryImageUrl.length +
    allImageUrls.reduce((sum, url) => sum + String(url).length, 0);
  if (totalInlineBytes > 880000) {
    throw new Error(
      'Attached photos exceed the database storage limit. Please upload fewer or smaller images.'
    );
  }

  const hasCoords =
    pickupLocation &&
    typeof pickupLocation === 'object' &&
    Number.isFinite(Number(pickupLocation.lat)) &&
    Number.isFinite(Number(pickupLocation.lng));
  const normalizedPickupLocation = hasCoords
    ? {
        lat: Number(pickupLocation.lat),
        lng: Number(pickupLocation.lng),
        formattedAddress: String(
          pickupLocation.formattedAddress || pickupAddress || ''
        ).trim(),
      }
    : null;

  const docRef = doc(collection(db, 'donations'));
  const payload = {
    donationId: docRef.id,
    donorId,
    donorName,
    deviceName,
    category,
    condition,
    description,
    imageUrl: primaryImageUrl,
    imageUrls: allImageUrls,
    pickupAddress,
    pickupLocation: normalizedPickupLocation,
    ngoLiveLocation: null,
    aiVerification: aiVerification || null,
    assignedNgoId: null,
    status: 'pending',
    createdAt: serverTimestamp(),
  };

  try {
    await withTimeout(
      setDoc(docRef, payload),
      FIRESTORE_WRITE_TIMEOUT_MS,
      'Saving your donation timed out. Please check your internet connection and try again.'
    );
  } catch (err) {
    if (err?.code === 'permission-denied') {
      throw new Error(
        'Permission denied while saving donation. Ensure your account is signed in with the Donor role.'
      );
    }
    throw err;
  }

  return payload;
}

export function subscribeDonorDonations(donorId, callback, onError) {
  if (!isFirebaseConfigured || !db || !donorId) {
    callback([]);
    return () => {};
  }
  const q = query(collection(db, 'donations'), where('donorId', '==', donorId));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => ({ donationId: d.id, ...d.data() }));
      callback(sortByDateDesc(list, 'createdAt'));
    },
    (err) => onError?.(err)
  );
}

export function subscribePendingDonations(callback, onError) {
  if (!isFirebaseConfigured || !db) {
    callback([]);
    return () => {};
  }
  const q = query(collection(db, 'donations'), where('status', '==', 'pending'));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => ({ donationId: d.id, ...d.data() }));
      callback(sortByDateDesc(list, 'createdAt'));
    },
    (err) => onError?.(err)
  );
}

export function subscribeNgoDonations(ngoId, callback, onError) {
  if (!isFirebaseConfigured || !db || !ngoId) {
    callback([]);
    return () => {};
  }
  const q = query(collection(db, 'donations'), where('assignedNgoId', '==', ngoId));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => ({ donationId: d.id, ...d.data() }));
      callback(sortByDateDesc(list, 'createdAt'));
    },
    (err) => onError?.(err)
  );
}

export async function getAllDonations() {
  assertFirebase();
  const snap = await getDocs(collection(db, 'donations'));
  return sortByDateDesc(
    snap.docs.map((d) => ({ donationId: d.id, ...d.data() })),
    'createdAt'
  );
}

export async function claimDonation(donationId, ngoUser) {
  assertFirebase();
  if (!ngoUser || ngoUser.role !== 'ngo' || !ngoUser.isVerified) {
    throw new Error('Only admin-verified NGOs can claim pickup requests.');
  }

  const donationRef = doc(db, 'donations', donationId);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(donationRef);
    if (!snap.exists()) {
      throw new Error('Donation record not found.');
    }
    const data = snap.data();
    if (data.status !== 'pending') {
      throw new Error('This donation has already been claimed by an NGO.');
    }
    tx.update(donationRef, {
      status: 'accepted',
      assignedNgoId: ngoUser.uid,
      assignedNgoName: ngoUser.name || 'Verified NGO',
      acceptedAt: serverTimestamp(),
    });
  });
}

export function subscribeDonationById(donationId, callback, onError) {
  if (!isFirebaseConfigured || !db || !donationId) {
    callback(null);
    return () => {};
  }
  const docRef = doc(db, 'donations', donationId);
  return onSnapshot(
    docRef,
    (snap) => {
      if (!snap.exists()) {
        callback(null);
        return;
      }
      callback({ donationId: snap.id, ...snap.data() });
    },
    (err) => onError?.(err)
  );
}

export async function updateNgoLiveLocation(donationId, coordsOrNull) {
  assertFirebase();
  const donationRef = doc(db, 'donations', donationId);
  const hasCoords =
    coordsOrNull &&
    Number.isFinite(Number(coordsOrNull.lat)) &&
    Number.isFinite(Number(coordsOrNull.lng));

  await updateDoc(donationRef, {
    ngoLiveLocation: hasCoords
      ? {
          lat: Number(coordsOrNull.lat),
          lng: Number(coordsOrNull.lng),
          updatedAt: serverTimestamp(),
        }
      : null,
    updatedAt: serverTimestamp(),
  });
}

export async function updateDonationStatus(donationId, status) {
  assertFirebase();
  const donationRef = doc(db, 'donations', donationId);
  const updatePayload = {
    status,
    updatedAt: serverTimestamp(),
  };
  if (status === 'picked_up' || status === 'refurbished' || status === 'recycled') {
    updatePayload.ngoLiveLocation = null;
  }
  await updateDoc(donationRef, updatePayload);
}

// ==========================================
// 3. REFURBISH LOGS COLLECTION
// ==========================================
export async function addRefurbishLog({
  donationId,
  ngoId,
  repairNotes,
  partsReplaced,
}) {
  assertFirebase();
  const logRef = doc(collection(db, 'refurbish_logs'));
  const payload = {
    logId: logRef.id,
    donationId,
    ngoId,
    repairNotes,
    partsReplaced,
    updatedAt: serverTimestamp(),
  };
  await setDoc(logRef, payload);
  return payload;
}

export async function getRefurbishLogsByDonation(donationId) {
  assertFirebase();
  const q = query(
    collection(db, 'refurbish_logs'),
    where('donationId', '==', donationId)
  );
  const snap = await getDocs(q);
  return sortByDateDesc(
    snap.docs.map((d) => ({ logId: d.id, ...d.data() })),
    'updatedAt'
  );
}

export async function getAllRefurbishLogs() {
  assertFirebase();
  const snap = await getDocs(collection(db, 'refurbish_logs'));
  return sortByDateDesc(
    snap.docs.map((d) => ({ logId: d.id, ...d.data() })),
    'updatedAt'
  );
}

// ==========================================
// 4. MARKETPLACE ITEMS COLLECTION
// ==========================================
export async function publishMarketplaceItem({
  donationId = null,
  ngoUser,
  title,
  category,
  specs,
  price,
  repairSummary,
  imageUrl = '',
  imageUrls = [],
}) {
  assertFirebase();
  if (!ngoUser || ngoUser.role !== 'ngo' || !ngoUser.isVerified) {
    throw new Error('Only admin-verified NGOs can publish marketplace items.');
  }

  const numericPrice = Number(price);
  if (!Number.isFinite(numericPrice) || numericPrice <= 0) {
    throw new Error('Please enter a valid resale price greater than ₹0.');
  }

  const normalizedDonationId =
    typeof donationId === 'string' && donationId.trim()
      ? donationId.trim()
      : null;

  const itemRef = doc(collection(db, 'marketplace_items'));
  const normalizedUrls = Array.isArray(imageUrls)
    ? imageUrls.filter((u) => typeof u === 'string' && u.length > 0)
    : [];
  const primaryImage = normalizedUrls[0] || imageUrl || '';
  const allImages =
    normalizedUrls.length > 0
      ? normalizedUrls
      : primaryImage
      ? [primaryImage]
      : [];

  const totalInlineBytes =
    primaryImage.length +
    allImages.reduce((sum, url) => sum + String(url).length, 0);
  if (totalInlineBytes > 880000) {
    throw new Error(
      'Attached photos exceed the database storage limit. Please keep fewer or smaller photos.'
    );
  }

  const payload = {
    itemId: itemRef.id,
    donationId: normalizedDonationId,
    source: normalizedDonationId ? 'donation' : 'ngo_direct',
    ngoId: ngoUser.uid,
    ngoName: ngoUser.name || 'Verified NGO',
    title: String(title || '').trim(),
    category: String(category || 'Other').trim(),
    specs: String(specs || '').trim(),
    price: numericPrice,
    repairSummary: String(repairSummary || '').trim(),
    imageUrl: primaryImage,
    imageUrls: allImages,
    isSold: false,
    isPaused: false,
    createdAt: serverTimestamp(),
  };

  if (normalizedDonationId) {
    const donationRef = doc(db, 'donations', normalizedDonationId);
    await withTimeout(
      runTransaction(db, async (tx) => {
        const donSnap = await tx.get(donationRef);
        if (!donSnap.exists()) {
          throw new Error('Selected collected donation record no longer exists.');
        }
        tx.set(itemRef, payload);
        tx.update(donationRef, {
          status: 'refurbished',
          listedItemId: itemRef.id,
          updatedAt: serverTimestamp(),
        });
      }),
      FIRESTORE_WRITE_TIMEOUT_MS,
      'Publishing device to marketplace timed out. Please try again.'
    );
  } else {
    await withTimeout(
      setDoc(itemRef, payload),
      FIRESTORE_WRITE_TIMEOUT_MS,
      'Publishing device to marketplace timed out. Please try again.'
    );
  }

  return payload;
}

export async function updateMarketplaceItem(itemId, ngoUser, updates = {}) {
  assertFirebase();
  if (!ngoUser || ngoUser.role !== 'ngo' || !ngoUser.isVerified) {
    throw new Error('Only admin-verified NGOs can update marketplace items.');
  }
  if (!itemId) {
    throw new Error('Missing marketplace item ID.');
  }

  const sanitized = { updatedAt: serverTimestamp() };
  if (typeof updates.title === 'string') sanitized.title = updates.title.trim();
  if (typeof updates.category === 'string') {
    sanitized.category = updates.category.trim();
  }
  if (typeof updates.specs === 'string') sanitized.specs = updates.specs.trim();
  if (typeof updates.repairSummary === 'string') {
    sanitized.repairSummary = updates.repairSummary.trim();
  }
  if (updates.price !== undefined) {
    const numericPrice = Number(updates.price);
    if (!Number.isFinite(numericPrice) || numericPrice <= 0) {
      throw new Error('Resale price must be greater than ₹0.');
    }
    sanitized.price = numericPrice;
  }
  if (typeof updates.isPaused === 'boolean') {
    sanitized.isPaused = updates.isPaused;
  }

  await withTimeout(
    updateDoc(doc(db, 'marketplace_items', itemId), sanitized),
    FIRESTORE_WRITE_TIMEOUT_MS,
    'Updating listing timed out. Please try again.'
  );
}

export function subscribeNgoMarketplaceItems(ngoId, callback, onError) {
  if (!isFirebaseConfigured || !db || !ngoId) {
    callback([]);
    return () => {};
  }
  const q = query(collection(db, 'marketplace_items'), where('ngoId', '==', ngoId));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => ({ itemId: d.id, ...d.data() }));
      callback(sortByDateDesc(list, 'createdAt'));
    },
    (err) => onError?.(err)
  );
}

export async function getMarketplaceItems() {
  if (!isFirebaseConfigured || !db) return [];
  const snap = await getDocs(collection(db, 'marketplace_items'));
  return sortByDateDesc(
    snap.docs.map((d) => ({ itemId: d.id, ...d.data() })),
    'createdAt'
  );
}

export function subscribeMarketplaceItems(callback, onError) {
  if (!isFirebaseConfigured || !db) {
    callback([]);
    return () => {};
  }
  return onSnapshot(
    collection(db, 'marketplace_items'),
    (snap) => {
      const list = snap.docs.map((d) => ({ itemId: d.id, ...d.data() }));
      callback(sortByDateDesc(list, 'createdAt'));
    },
    (err) => onError?.(err)
  );
}

export async function getMarketplaceItemById(itemId) {
  assertFirebase();
  const snap = await getDoc(doc(db, 'marketplace_items', itemId));
  if (!snap.exists()) return null;
  return { itemId: snap.id, ...snap.data() };
}

// ==========================================
// 5. ORDERS COLLECTION
// ==========================================
function normalizeGeoLocation(locationObj, fallbackAddress = '') {
  if (
    !locationObj ||
    typeof locationObj !== 'object' ||
    locationObj.lat === null ||
    locationObj.lat === undefined ||
    locationObj.lat === '' ||
    locationObj.lng === null ||
    locationObj.lng === undefined ||
    locationObj.lng === ''
  ) {
    return null;
  }
  const lat = Number(locationObj.lat);
  const lng = Number(locationObj.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return {
    lat,
    lng,
    formattedAddress: String(
      locationObj.formattedAddress || locationObj.label || fallbackAddress || ''
    ).trim(),
  };
}

function buildTrackingEvent(status, title, detail = '') {
  return {
    status,
    title,
    detail: String(detail || '').trim(),
    at: new Date().toISOString(),
  };
}

export async function placeOrder({
  item,
  buyerUser = null,
  customerId,
  deliveryAddress,
  deliveryLocation = null,
}) {
  assertFirebase();
  if (!item?.itemId) {
    throw new Error('Invalid marketplace item.');
  }
  if (buyerUser && buyerUser.role !== 'customer') {
    throw new Error(
      'Only registered Buyer accounts can place orders on the EcoLoop Reuse Marketplace.'
    );
  }
  if (!customerId) {
    throw new Error('Please sign in as a Buyer to place an order.');
  }
  const trimmedAddr = String(deliveryAddress || '').trim();
  if (!trimmedAddr) {
    throw new Error('Please provide a complete delivery address.');
  }

  const itemRef = doc(db, 'marketplace_items', item.itemId);
  const orderRef = doc(collection(db, 'orders'));
  const normalizedDeliveryLocation = normalizeGeoLocation(
    deliveryLocation,
    trimmedAddr
  );
  const trackingCode = `ECO-${orderRef.id.slice(0, 6).toUpperCase()}`;

  const orderPayload = {
    orderId: orderRef.id,
    itemId: item.itemId,
    itemTitle: item.title,
    itemCategory: item.category || 'Other',
    itemImageUrl: item.imageUrl || item.imageUrls?.[0] || '',
    customerId,
    customerName: buyerUser?.name || 'EcoLoop Buyer',
    customerPhone: buyerUser?.phone || '',
    ngoId: item.ngoId,
    ngoName: item.ngoName || 'Verified NGO',
    amount: Number(item.price),
    deliveryAddress: trimmedAddr,
    deliveryLocation: normalizedDeliveryLocation,
    status: 'placed',
    shippingDetails: {
      trackingCode,
      courierMethod: 'NGO Direct Drop-Off',
      estimatedDelivery: 'Awaiting NGO confirmation',
      dispatchNotes: 'Order placed. Waiting for NGO to accept and schedule drop-off.',
      ngoAddress: '',
      ngoLocation: null,
    },
    driverLiveLocation: null,
    trackingEvents: [
      buildTrackingEvent(
        'placed',
        'Order Placed',
        `Delivery scheduled to ${trimmedAddr}`
      ),
    ],
    acceptedAt: null,
    dispatchedAt: null,
    deliveredAt: null,
    createdAt: serverTimestamp(),
  };

  await withTimeout(
    runTransaction(db, async (tx) => {
      const itemSnap = await tx.get(itemRef);
      if (!itemSnap.exists()) {
        throw new Error('Marketplace item no longer exists.');
      }
      if (itemSnap.data().isSold) {
        throw new Error('Sorry, this refurbished device has already been sold.');
      }
      tx.update(itemRef, { isSold: true, soldAt: serverTimestamp() });
      tx.set(orderRef, orderPayload);
    }),
    FIRESTORE_WRITE_TIMEOUT_MS,
    'Placing your order timed out. Please try again.'
  );

  return orderPayload;
}

export function subscribeCustomerOrders(customerId, callback, onError) {
  if (!isFirebaseConfigured || !db || !customerId) {
    callback([]);
    return () => {};
  }
  const q = query(collection(db, 'orders'), where('customerId', '==', customerId));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => ({ orderId: d.id, ...d.data() }));
      callback(sortByDateDesc(list, 'createdAt'));
    },
    (err) => onError?.(err)
  );
}

export function subscribeNgoOrders(ngoId, callback, onError) {
  if (!isFirebaseConfigured || !db || !ngoId) {
    callback([]);
    return () => {};
  }
  const q = query(collection(db, 'orders'), where('ngoId', '==', ngoId));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => ({ orderId: d.id, ...d.data() }));
      callback(sortByDateDesc(list, 'createdAt'));
    },
    (err) => onError?.(err)
  );
}

export function subscribeOrderById(orderId, callback, onError) {
  if (!isFirebaseConfigured || !db || !orderId) {
    callback(null);
    return () => {};
  }
  return onSnapshot(
    doc(db, 'orders', orderId),
    (snap) => {
      if (!snap.exists()) {
        callback(null);
        return;
      }
      callback({ orderId: snap.id, ...snap.data() });
    },
    (err) => onError?.(err)
  );
}

function assertVerifiedNgoForOrder(ngoUser) {
  assertFirebase();
  if (!ngoUser || ngoUser.role !== 'ngo' || !ngoUser.isVerified) {
    throw new Error('Only admin-verified NGOs can manage order fulfillment.');
  }
}

export async function acceptNgoOrder(
  orderId,
  ngoUser,
  { estimatedDelivery = '', dispatchNotes = '', ngoCoords = null } = {}
) {
  assertVerifiedNgoForOrder(ngoUser);
  const orderRef = doc(db, 'orders', orderId);
  const resolvedEta =
    String(estimatedDelivery || '').trim() || 'Within 24–48 hours';
  const resolvedNotes =
    String(dispatchNotes || '').trim() ||
    'Order accepted by NGO. Preparing refurbished unit for drop-off.';
  const ngoLoc = normalizeGeoLocation(ngoCoords, ngoUser.address);

  await withTimeout(
    runTransaction(db, async (tx) => {
      const snap = await tx.get(orderRef);
      if (!snap.exists()) throw new Error('Order record not found.');
      const data = snap.data();
      if (data.ngoId && data.ngoId !== ngoUser.uid) {
        throw new Error('This order belongs to another NGO.');
      }
      if (data.status !== 'placed') {
        throw new Error('Only newly placed orders can be accepted.');
      }

      const prevShipping = data.shippingDetails || {};
      const prevEvents = Array.isArray(data.trackingEvents)
        ? data.trackingEvents
        : [
            buildTrackingEvent(
              'placed',
              'Order Placed',
              `Delivery scheduled to ${data.deliveryAddress || 'buyer address'}`
            ),
          ];

      tx.update(orderRef, {
        status: 'accepted',
        acceptedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        shippingDetails: {
          trackingCode:
            prevShipping.trackingCode ||
            `ECO-${orderId.slice(0, 6).toUpperCase()}`,
          courierMethod: prevShipping.courierMethod || 'NGO Direct Drop-Off',
          estimatedDelivery: resolvedEta,
          dispatchNotes: resolvedNotes,
          ngoAddress:
            ngoCoords?.label || ngoUser.address || prevShipping.ngoAddress || '',
          ngoLocation: ngoLoc || prevShipping.ngoLocation || null,
        },
        trackingEvents: [
          ...prevEvents,
          buildTrackingEvent(
            'accepted',
            'Order Accepted by NGO',
            `${ngoUser.name || 'NGO Partner'} accepted the order (${resolvedEta}).`
          ),
        ],
      });
    }),
    FIRESTORE_WRITE_TIMEOUT_MS,
    'Accepting order timed out. Please try again.'
  );
}

export async function dispatchNgoOrder(
  orderId,
  ngoUser,
  { estimatedDelivery = '', dispatchNotes = '', ngoCoords = null } = {}
) {
  assertVerifiedNgoForOrder(ngoUser);
  const orderRef = doc(db, 'orders', orderId);
  const resolvedNotes =
    String(dispatchNotes || '').trim() ||
    'NGO delivery partner is on the way to the buyer location.';
  const ngoLoc = normalizeGeoLocation(ngoCoords, ngoUser.address);

  await withTimeout(
    runTransaction(db, async (tx) => {
      const snap = await tx.get(orderRef);
      if (!snap.exists()) throw new Error('Order record not found.');
      const data = snap.data();
      if (data.ngoId && data.ngoId !== ngoUser.uid) {
        throw new Error('This order belongs to another NGO.');
      }
      if (data.status !== 'accepted') {
        throw new Error('Please accept the order before dispatching it for delivery.');
      }

      const prevShipping = data.shippingDetails || {};
      const prevEvents = Array.isArray(data.trackingEvents)
        ? data.trackingEvents
        : [];
      const resolvedEta =
        String(estimatedDelivery || '').trim() ||
        prevShipping.estimatedDelivery ||
        'Arriving today';

      tx.update(orderRef, {
        status: 'out_for_delivery',
        dispatchedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        shippingDetails: {
          ...prevShipping,
          trackingCode:
            prevShipping.trackingCode ||
            `ECO-${orderId.slice(0, 6).toUpperCase()}`,
          courierMethod: prevShipping.courierMethod || 'NGO Direct Drop-Off',
          estimatedDelivery: resolvedEta,
          dispatchNotes: resolvedNotes,
          ngoAddress:
            ngoCoords?.label || ngoUser.address || prevShipping.ngoAddress || '',
          ngoLocation: ngoLoc || prevShipping.ngoLocation || null,
        },
        trackingEvents: [
          ...prevEvents,
          buildTrackingEvent(
            'out_for_delivery',
            'Out for Delivery',
            resolvedNotes
          ),
        ],
      });
    }),
    FIRESTORE_WRITE_TIMEOUT_MS,
    'Dispatching order timed out. Please try again.'
  );
}

export async function updateOrderLiveLocation(orderId, coordsOrNull) {
  assertFirebase();
  const orderRef = doc(db, 'orders', orderId);
  const normalized = normalizeGeoLocation(coordsOrNull);

  await updateDoc(orderRef, {
    driverLiveLocation: normalized
      ? {
          lat: normalized.lat,
          lng: normalized.lng,
          updatedAt: serverTimestamp(),
        }
      : null,
    updatedAt: serverTimestamp(),
  });
}

export async function markOrderDelivered(
  orderId,
  actorUser,
  { deliveryNote = '' } = {}
) {
  assertFirebase();
  const isAdmin = actorUser?.role === 'admin';
  const isNgo = actorUser?.role === 'ngo' && actorUser?.isVerified;
  if (!isAdmin && !isNgo) {
    throw new Error('Only an authorized NGO or Admin can complete order delivery.');
  }

  const orderRef = doc(db, 'orders', orderId);
  const note =
    String(deliveryNote || '').trim() ||
    'Device dropped off at buyer delivery address.';

  await withTimeout(
    runTransaction(db, async (tx) => {
      const snap = await tx.get(orderRef);
      if (!snap.exists()) throw new Error('Order record not found.');
      const data = snap.data();
      if (isNgo && data.ngoId && data.ngoId !== actorUser.uid) {
        throw new Error('This order belongs to another NGO.');
      }
      if (
        isNgo &&
        data.status !== 'accepted' &&
        data.status !== 'out_for_delivery'
      ) {
        throw new Error('Accept the order first before marking it delivered.');
      }

      const prevShipping = data.shippingDetails || {};
      const prevEvents = Array.isArray(data.trackingEvents)
        ? data.trackingEvents
        : [];

      tx.update(orderRef, {
        status: 'delivered',
        driverLiveLocation: null,
        deliveredAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        shippingDetails: {
          ...prevShipping,
          dispatchNotes: note,
        },
        trackingEvents: [
          ...prevEvents,
          buildTrackingEvent('delivered', 'Delivered to Buyer', note),
        ],
      });
    }),
    FIRESTORE_WRITE_TIMEOUT_MS,
    'Completing delivery timed out. Please try again.'
  );
}

export async function getAllOrders() {
  assertFirebase();
  try {
    const snap = await getDocs(collection(db, 'orders'));
    return sortByDateDesc(
      snap.docs.map((d) => ({ orderId: d.id, ...d.data() })),
      'createdAt'
    );
  } catch (err) {
    if (err?.code === 'permission-denied' && auth?.currentUser) {
      const idToken = await auth.currentUser.getIdToken();
      const res = await axios.get(`${API_BASE}/api/admin/orders`, {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      return Array.isArray(res.data?.orders) ? res.data.orders : [];
    }
    throw err;
  }
}

export async function updateOrderStatus(orderId, status) {
  assertFirebase();
  try {
    await updateDoc(doc(db, 'orders', orderId), {
      status,
      ...(status === 'delivered'
        ? { driverLiveLocation: null, deliveredAt: serverTimestamp() }
        : {}),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    if (err?.code === 'permission-denied' && auth?.currentUser) {
      const idToken = await auth.currentUser.getIdToken();
      await axios.patch(
        `${API_BASE}/api/admin/orders/${orderId}/status`,
        { status },
        { headers: { Authorization: `Bearer ${idToken}` } }
      );
      return;
    }
    throw err;
  }
}

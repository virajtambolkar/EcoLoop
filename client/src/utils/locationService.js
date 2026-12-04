export const DEFAULT_MAP_CENTER = {
  lat: 18.5204,
  lng: 73.8567,
};

export const DEFAULT_MAP_ZOOM = 12;

function toFiniteCoord(val) {
  if (val === null || val === undefined || val === '') return null;
  const num = Number(val);
  return Number.isFinite(num) ? num : null;
}

export function isValidPickupLocation(loc) {
  if (!loc || typeof loc !== 'object') return false;
  const lat = toFiniteCoord(loc.lat);
  const lng = toFiniteCoord(loc.lng);
  return (
    lat !== null &&
    lng !== null &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

export function formatCoords(lat, lng) {
  return `${Number(lat).toFixed(5)}, ${Number(lng).toFixed(5)}`;
}

function buildCompactNominatimAddress(data, lat, lng) {
  const addr = data?.address || {};
  const streetPart = [addr.house_number, addr.road || addr.pedestrian || addr.residential]
    .filter(Boolean)
    .join(' ');
  const areaPart =
    addr.neighbourhood ||
    addr.suburb ||
    addr.quarter ||
    addr.city_district ||
    addr.locality;
  const cityPart =
    addr.city || addr.town || addr.village || addr.municipality || addr.state_district;
  const stateZip = [addr.state, addr.postcode].filter(Boolean).join(' ');

  const joined = [streetPart, areaPart, cityPart, stateZip]
    .filter(Boolean)
    .join(', ');
  if (joined) return joined;
  if (data?.display_name) return data.display_name;
  return `Pinned Location (${formatCoords(lat, lng)})`;
}

function buildNominatimHeaders() {
  const headers = { Accept: 'application/json', 'Accept-Language': 'en' };
  if (typeof window === 'undefined') {
    headers['User-Agent'] = 'EcoLoop/1.0 (https://ecoloop.app)';
  }
  return headers;
}

/**
 * Reverse geocode coordinates via free OpenStreetMap Nominatim API.
 * Gracefully falls back to formatted coordinates on rate limit or network failures.
 */
export async function reverseGeocode(lat, lng, { signal } = {}) {
  const numLat = toFiniteCoord(lat);
  const numLng = toFiniteCoord(lng);
  if (numLat === null || numLng === null) {
    return '';
  }

  const fallback = `Pinned Location (${formatCoords(numLat, numLng)})`;

  try {
    const controller = signal ? null : new AbortController();
    const timer = controller
      ? setTimeout(() => controller.abort(), 6500)
      : null;

    const url = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${encodeURIComponent(
      numLat
    )}&lon=${encodeURIComponent(numLng)}&addressdetails=1`;

    const res = await fetch(url, {
      headers: buildNominatimHeaders(),
      signal: signal || controller.signal,
    }).finally(() => {
      if (timer) clearTimeout(timer);
    });

    if (!res.ok) {
      return fallback;
    }
    const data = await res.json();
    return buildCompactNominatimAddress(data, numLat, numLng);
  } catch {
    return fallback;
  }
}

/**
 * Search addresses / landmarks via OpenStreetMap Nominatim API.
 * Returns up to 5 clean suggestions cleanly handling errors or aborted typing.
 */
export async function searchAddress(query, { signal } = {}) {
  const trimmed = String(query || '').trim();
  if (trimmed.length < 2) return [];

  try {
    const controller = signal ? null : new AbortController();
    const timer = controller
      ? setTimeout(() => controller.abort(), 6500)
      : null;

    const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(
      trimmed
    )}&limit=5&addressdetails=1`;

    const res = await fetch(url, {
      headers: buildNominatimHeaders(),
      signal: signal || controller.signal,
    }).finally(() => {
      if (timer) clearTimeout(timer);
    });

    if (!res.ok) return [];
    const results = await res.json();
    if (!Array.isArray(results)) return [];

    return results
      .map((item) => {
        const lat = toFiniteCoord(item.lat);
        const lng = toFiniteCoord(item.lon);
        if (lat === null || lng === null) return null;
        return {
          id: String(item.place_id || `${lat},${lng}`),
          displayName: item.display_name || formatCoords(lat, lng),
          shortLabel: buildCompactNominatimAddress(item, lat, lng),
          lat,
          lng,
        };
      })
      .filter(Boolean);
  } catch {
    return [];
  }
}

const geocodeCache = new Map();

function buildGeocodeCandidateQueries(rawAddress) {
  const base = String(rawAddress || '').trim();
  if (!base) return [];
  const candidates = [base];
  const noHyphen = base.replace(/\s*-\s*/g, ' ').replace(/\s+/g, ' ').trim();
  if (noHyphen !== base) candidates.push(noHyphen);
  const noPin = noHyphen.replace(/\b\d{6}\b/g, '').replace(/\s+/g, ' ').trim();
  if (noPin.length >= 3 && !candidates.includes(noPin)) candidates.push(noPin);
  const parts = noPin
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length > 2) {
    const tail = parts.slice(-2).join(', ');
    if (!candidates.includes(tail)) candidates.push(tail);
  }
  return candidates;
}

/**
 * Forward-geocode a free-text street/city address into { lat, lng, formattedAddress }
 * with normalized punctuation fallbacks and in-memory caching.
 */
export async function geocodeAddress(addressText, { signal } = {}) {
  const clean = String(addressText || '').trim();
  if (clean.length < 2) return null;

  const cacheKey = clean.toLowerCase();
  if (geocodeCache.has(cacheKey)) {
    return geocodeCache.get(cacheKey);
  }

  const candidates = buildGeocodeCandidateQueries(clean);
  for (const query of candidates) {
    if (signal?.aborted) return null;
    const matches = await searchAddress(query, { signal });
    if (matches.length > 0) {
      const top = matches[0];
      const resolved = {
        lat: top.lat,
        lng: top.lng,
        formattedAddress: top.shortLabel || clean,
        displayName: top.displayName || clean,
      };
      geocodeCache.set(cacheKey, resolved);
      return resolved;
    }
  }

  return null;
}

/**
 * Calculate great-circle Haversine distance in kilometers between two coordinates.
 */
export function calculateDistanceKm(lat1, lng1, lat2, lng2) {
  const aLat = toFiniteCoord(lat1);
  const aLng = toFiniteCoord(lng1);
  const bLat = toFiniteCoord(lat2);
  const bLng = toFiniteCoord(lng2);

  if (aLat === null || aLng === null || bLat === null || bLng === null) {
    return null;
  }

  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(bLat - aLat);
  const dLng = toRad(bLng - aLng);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Number((R * c).toFixed(2));
}

export function formatDistanceLabel(km) {
  if (km === null || km === undefined || Number.isNaN(Number(km))) return '';
  const num = Number(km);
  if (num < 1) {
    return `${Math.max(10, Math.round(num * 1000))} m`;
  }
  return `${num.toFixed(1)} km`;
}

/**
 * Build one-click turn-by-turn Google Maps navigation link.
 */
export function getGoogleMapsDirectionsUrl(lat, lng, origin = null) {
  const dest = encodeURIComponent(`${Number(lat)},${Number(lng)}`);
  if (isValidPickupLocation(origin)) {
    const orig = encodeURIComponent(
      `${Number(origin.lat)},${Number(origin.lng)}`
    );
    return `https://www.google.com/maps/dir/?api=1&origin=${orig}&destination=${dest}`;
  }
  return `https://www.google.com/maps/dir/?api=1&destination=${dest}`;
}

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  updateNgoLiveLocation,
  updateUserLocation,
} from '../firebase/firestoreHelpers';
import {
  formatCoords,
  geocodeAddress,
  isValidPickupLocation,
  reverseGeocode,
} from '../utils/locationService';

/**
 * Shared cached-Nominatim coordinate resolver for records with either structured
 * geo coordinates or legacy free-text street addresses.
 */
export function useResolvedLocations(
  records = [],
  {
    getId = (r) => r?.donationId || r?.orderId || r?.id,
    getLocation = (r) => r?.pickupLocation,
    getAddress = (r) => r?.pickupAddress,
  } = {}
) {
  const [geocodedMap, setGeocodedMap] = useState({});
  const attemptedRef = useRef(new Set());

  const resolveList = useCallback(
    async (list, forceRetry = false) => {
      const items = Array.isArray(list) ? list : [];
      for (const item of items) {
        const recordId = getId(item);
        if (!recordId) continue;
        if (isValidPickupLocation(getLocation(item))) continue;
        const addr = String(getAddress(item) || '').trim();
        if (!addr) continue;
        if (!forceRetry && attemptedRef.current.has(recordId)) continue;

        attemptedRef.current.add(recordId);
        const resolved = await geocodeAddress(addr);
        if (resolved && isValidPickupLocation(resolved)) {
          setGeocodedMap((prev) => ({
            ...prev,
            [recordId]: {
              lat: resolved.lat,
              lng: resolved.lng,
              formattedAddress: resolved.formattedAddress || addr,
              isEstimated: true,
            },
          }));
        }
      }
    },
    [getAddress, getId, getLocation]
  );

  useEffect(() => {
    resolveList(records, false);
  }, [records, resolveList]);

  const getRecordCoords = useCallback(
    (record) => {
      if (!record) return null;
      const loc = getLocation(record);
      if (isValidPickupLocation(loc)) {
        return {
          lat: Number(loc.lat),
          lng: Number(loc.lng),
          formattedAddress:
            loc.formattedAddress || getAddress(record) || '',
          isEstimated: false,
        };
      }
      const recordId = getId(record);
      return (recordId && geocodedMap[recordId]) || null;
    },
    [geocodedMap, getAddress, getId, getLocation]
  );

  return {
    geocodedMap,
    getRecordCoords,
    reResolveRecords: (list) => resolveList(list || records, true),
  };
}

const getDonationId = (d) => d?.donationId;
const getDonationLocation = (d) => d?.pickupLocation;
const getDonationAddress = (d) => d?.pickupAddress;

/**
 * Automatically resolves coordinates for donations that only have text
 * `pickupAddress` (`pickupLocation: null`) using cached Nominatim geocoding.
 */
export function useResolvedPickupLocations(donations = []) {
  const { geocodedMap, getRecordCoords, reResolveRecords } =
    useResolvedLocations(donations, {
      getId: getDonationId,
      getLocation: getDonationLocation,
      getAddress: getDonationAddress,
    });

  return {
    geocodedMap,
    getDonationCoords: getRecordCoords,
    reResolveDonations: reResolveRecords,
  };
}

const getOrderId = (o) => o?.orderId;
const getOrderLocation = (o) => o?.deliveryLocation;
const getOrderAddress = (o) => o?.deliveryAddress;

/**
 * Automatically resolves coordinates for orders with text-only `deliveryAddress`.
 */
export function useResolvedOrderLocations(orders = []) {
  const { geocodedMap, getRecordCoords, reResolveRecords } =
    useResolvedLocations(orders, {
      getId: getOrderId,
      getLocation: getOrderLocation,
      getAddress: getOrderAddress,
    });

  return {
    geocodedMap,
    getOrderCoords: getRecordCoords,
    reResolveOrders: reResolveRecords,
  };
}

/**
 * Manages NGO origin location (saved profile coordinates -> registered NGO address
 * geocoding -> high-accuracy GPS fallback with desktop IP-accuracy guard) and
 * throttled Firestore live-location broadcasting (`watchPosition`).
 */
export function useNgoLiveTracking({
  userProfile = null,
  refreshProfile = null,
  onNotify = null,
  syncLiveLocation = updateNgoLiveLocation,
  getTargetId = (record) => record?.donationId,
  getTargetTitle = (record) => record?.deviceName || record?.itemTitle || 'device',
  getTargetParty = (record) => record?.donorName || record?.customerName || 'user',
  trackingLabel = 'pickup',
} = {}) {
  const [ngoCoords, setNgoCoords] = useState(null);
  const [locatingGps, setLocatingGps] = useState(false);
  const [savingLocation, setSavingLocation] = useState(false);
  const [activeLiveDonationId, setActiveLiveDonationId] = useState(null);
  const [gpsError, setGpsError] = useState('');

  const watchIdRef = useRef(null);
  const activeIdRef = useRef(null);
  const lastSyncMsRef = useRef(0);
  const autoResolvedAddressRef = useRef('');

  const clearWatcherOnly = useCallback(() => {
    if (
      watchIdRef.current !== null &&
      typeof navigator !== 'undefined' &&
      navigator.geolocation
    ) {
      navigator.geolocation.clearWatch(watchIdRef.current);
    }
    watchIdRef.current = null;
  }, []);

  // Automatically hydrate NGO coordinates from saved workshop pin or registered NGO address
  const resolveNgoFromProfile = useCallback(async () => {
    if (isValidPickupLocation(userProfile?.location)) {
      const resolved = {
        lat: Number(userProfile.location.lat),
        lng: Number(userProfile.location.lng),
        label:
          userProfile.location.formattedAddress ||
          userProfile.address ||
          userProfile.name ||
          'NGO Location',
        source: 'saved',
      };
      setNgoCoords(resolved);
      return resolved;
    }

    const addr = String(userProfile?.address || '').trim();
    if (addr) {
      setLocatingGps(true);
      try {
        const geocoded = await geocodeAddress(addr);
        if (geocoded) {
          const resolved = {
            lat: geocoded.lat,
            lng: geocoded.lng,
            label: geocoded.formattedAddress || addr,
            source: 'profile_address',
          };
          setNgoCoords(resolved);
          return resolved;
        }
      } finally {
        setLocatingGps(false);
      }
    }

    return null;
  }, [userProfile?.location, userProfile?.address, userProfile?.name]);

  useEffect(() => {
    const profileKey = isValidPickupLocation(userProfile?.location)
      ? `saved:${userProfile.location.lat},${userProfile.location.lng}`
      : `addr:${userProfile?.address || ''}`;

    if (!userProfile || autoResolvedAddressRef.current === profileKey) return;
    autoResolvedAddressRef.current = profileKey;
    resolveNgoFromProfile();
  }, [userProfile, resolveNgoFromProfile]);

  const stopLiveShare = useCallback(
    async (targetIdOverride = null) => {
      const targetId = targetIdOverride || activeIdRef.current;
      clearWatcherOnly();
      activeIdRef.current = null;
      setActiveLiveDonationId(null);

      if (targetId) {
        try {
          await syncLiveLocation(targetId, null);
        } catch {
          // Best-effort clear on stop/cleanup
        }
      }
    },
    [clearWatcherOnly, syncLiveLocation]
  );

  useEffect(() => {
    return () => {
      clearWatcherOnly();
    };
  }, [clearWatcherOnly]);

  const setCustomNgoLocation = useCallback(
    async (locationObj, persistToProfile = true) => {
      if (!isValidPickupLocation(locationObj)) return null;
      setGpsError('');
      const next = {
        lat: Number(locationObj.lat),
        lng: Number(locationObj.lng),
        label:
          locationObj.formattedAddress ||
          locationObj.label ||
          formatCoords(locationObj.lat, locationObj.lng),
        source: persistToProfile ? 'saved' : 'custom',
      };
      setNgoCoords(next);

      if (persistToProfile && userProfile?.uid) {
        setSavingLocation(true);
        try {
          await updateUserLocation(userProfile.uid, {
            lat: next.lat,
            lng: next.lng,
            formattedAddress: next.label,
          });
          await refreshProfile?.();
          onNotify?.({
            title: 'NGO location saved',
            subtitle: next.label,
            type: 'success',
          });
        } catch (err) {
          console.warn('[useNgoLiveTracking] Save location failed:', err.message);
        } finally {
          setSavingLocation(false);
        }
      }
      return next;
    },
    [onNotify, refreshProfile, userProfile?.uid]
  );

  const fetchNgoLocation = useCallback(async () => {
    setGpsError('');
    const fromProfile = await resolveNgoFromProfile();
    if (fromProfile) return fromProfile;
    setGpsError(
      'No registered NGO address could be resolved. Search your workshop location or allow device GPS.'
    );
    return null;
  }, [resolveNgoFromProfile]);

  const requestGpsSnapshot = useCallback(
    async ({ allowCoarseFallback = false } = {}) => {
      setGpsError('');
      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        setGpsError('Geolocation is not supported by your browser. Using NGO address instead.');
        await resolveNgoFromProfile();
        return;
      }

      setLocatingGps(true);
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          const lat = pos.coords.latitude;
          const lng = pos.coords.longitude;
          const accuracy = Math.round(pos.coords.accuracy || 0);
          const detectedLabel = await reverseGeocode(lat, lng);
          setLocatingGps(false);

          // Desktop browsers without GPS hardware often use coarse ISP IP geolocation (5-500km error)
          if (!allowCoarseFallback && accuracy > 3000) {
            const profileFallback = await resolveNgoFromProfile();
            const kmAcc = (accuracy / 1000).toFixed(1);
            if (profileFallback) {
              setGpsError(
                `Browser returned a low-accuracy IP estimate (±${kmAcc} km near "${detectedLabel}"). Using your registered NGO address "${profileFallback.label}" instead — search a street below if you want to refine it.`
              );
              return;
            }
            setGpsError(
              `Warning: Browser GPS accuracy is ±${kmAcc} km (desktop IP estimate near "${detectedLabel}"). Search your exact NGO workshop address below for accurate distances.`
            );
          }

          setNgoCoords({
            lat,
            lng,
            label: detectedLabel || formatCoords(lat, lng),
            source: 'gps',
            accuracyMeters: accuracy,
            isCoarseIpEstimate: accuracy > 3000,
          });
        },
        async (err) => {
          setLocatingGps(false);
          const profileFallback = await resolveNgoFromProfile();
          setGpsError(
            err.code === 1
              ? profileFallback
                ? `Browser GPS permission denied — using your NGO profile location ("${profileFallback.label}").`
                : 'GPS permission denied. Allow location access or enter your NGO workshop address.'
              : profileFallback
              ? `Could not fetch device GPS — using your NGO profile location ("${profileFallback.label}").`
              : 'Unable to fetch GPS location right now.'
          );
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 }
      );
    },
    [resolveNgoFromProfile]
  );

  const toggleLiveShare = useCallback(
    async (record) => {
      const targetId = getTargetId(record);
      if (!targetId) return;
      setGpsError('');

      const itemLabel = getTargetTitle(record);
      const partyLabel = getTargetParty(record);

      if (activeIdRef.current === targetId) {
        await stopLiveShare(targetId);
        onNotify?.({
          title: 'Live location stopped',
          subtitle: `Stopped broadcasting GPS for ${itemLabel}.`,
          type: 'info',
        });
        return;
      }

      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        setGpsError('Geolocation is not supported by your browser.');
        return;
      }

      if (activeIdRef.current) {
        await stopLiveShare(activeIdRef.current);
      }

      activeIdRef.current = targetId;
      setActiveLiveDonationId(targetId);
      lastSyncMsRef.current = 0;

      onNotify?.({
        title: `Live ${trackingLabel} GPS started`,
        subtitle: `Broadcasting real-time arrival location to ${partyLabel}.`,
        type: 'info',
      });

      watchIdRef.current = navigator.geolocation.watchPosition(
        async (pos) => {
          const lat = pos.coords.latitude;
          const lng = pos.coords.longitude;
          setNgoCoords((prev) => ({
            lat,
            lng,
            label: prev?.source === 'gps' ? prev.label : formatCoords(lat, lng),
            source: 'gps',
            accuracyMeters: Math.round(pos.coords.accuracy || 0),
          }));

          const now = Date.now();
          if (now - lastSyncMsRef.current < 4500) return;
          lastSyncMsRef.current = now;

          if (activeIdRef.current === targetId) {
            try {
              await syncLiveLocation(targetId, { lat, lng });
            } catch (err) {
              console.warn('[useNgoLiveTracking] Live location sync error:', err.message);
            }
          }
        },
        (err) => {
          setGpsError(
            err.code === 1
              ? `Location permission denied. Live ${trackingLabel} tracking requires GPS access.`
              : 'Live GPS signal interrupted.'
          );
          stopLiveShare(targetId);
        },
        {
          enableHighAccuracy: true,
          maximumAge: 5000,
          timeout: 15000,
        }
      );
    },
    [
      getTargetId,
      getTargetParty,
      getTargetTitle,
      onNotify,
      stopLiveShare,
      syncLiveLocation,
      trackingLabel,
    ]
  );

  return {
    ngoCoords,
    locatingGps,
    savingLocation,
    activeLiveDonationId,
    gpsError,
    fetchNgoLocation,
    requestGpsSnapshot,
    setCustomNgoLocation,
    toggleLiveShare,
    stopLiveShare,
  };
}

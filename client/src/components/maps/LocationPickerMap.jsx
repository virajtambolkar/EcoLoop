import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Crosshair,
  Loader2,
  MapPin,
  Search,
  AlertCircle,
  X,
} from 'lucide-react';
import {
  DEFAULT_MAP_CENTER,
  DEFAULT_MAP_ZOOM,
  formatCoords,
  isValidPickupLocation,
  reverseGeocode,
  searchAddress,
} from '../../utils/locationService';

function MapViewSync({ useMapHook, target, zoom = 16 }) {
  const map = useMapHook();
  const prevRef = useRef('');

  useEffect(() => {
    if (!target || !isValidPickupLocation(target)) return;
    const key = `${Number(target.lat).toFixed(5)},${Number(target.lng).toFixed(5)}:${zoom}`;
    if (prevRef.current === key) return;
    prevRef.current = key;
    map.flyTo([Number(target.lat), Number(target.lng)], zoom, {
      duration: 0.75,
    });
  }, [map, target, zoom]);

  return null;
}

function MapClickListener({ useMapEventsHook, onSelectPoint }) {
  useMapEventsHook({
    click(e) {
      onSelectPoint(e.latlng.lat, e.latlng.lng);
    },
  });
  return null;
}

export default function LocationPickerMap({
  value = null,
  onChange,
  onAddressResolved,
}) {
  const [mapLibs, setMapLibs] = useState(null);
  const [flyTarget, setFlyTarget] = useState(null);
  const [flyZoom, setFlyZoom] = useState(DEFAULT_MAP_ZOOM);

  const [searchQuery, setSearchQuery] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const [searching, setSearching] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);

  const [locating, setLocating] = useState(false);
  const [resolvingAddress, setResolvingAddress] = useState(false);
  const [geoError, setGeoError] = useState('');

  const geocodeSeqRef = useRef(0);
  const dropdownRef = useRef(null);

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
    const handleClickOutside = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setShowDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Debounced Nominatim address lookup
  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (trimmed.length < 2) {
      setSuggestions([]);
      setSearching(false);
      return () => {};
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setSearching(true);
      const results = await searchAddress(trimmed, { signal: controller.signal });
      if (!controller.signal.aborted) {
        setSuggestions(results);
        setShowDropdown(true);
        setSearching(false);
      }
    }, 420);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [searchQuery]);

  const pinIcon = useMemo(() => {
    if (!mapLibs) return null;
    return mapLibs.setup.createDonorPickupIcon({ pulse: true });
  }, [mapLibs]);

  const hasPinnedValue = isValidPickupLocation(value);
  const activeCoords = hasPinnedValue
    ? { lat: Number(value.lat), lng: Number(value.lng) }
    : DEFAULT_MAP_CENTER;

  const selectCoordinates = async (lat, lng, presetAddress = null, targetZoom = 16) => {
    const numLat = Number(lat);
    const numLng = Number(lng);
    if (!Number.isFinite(numLat) || !Number.isFinite(numLng)) return;

    setGeoError('');
    setFlyTarget({ lat: numLat, lng: numLng });
    setFlyZoom(targetZoom);

    if (presetAddress) {
      onChange?.({
        lat: numLat,
        lng: numLng,
        formattedAddress: presetAddress,
      });
      onAddressResolved?.(presetAddress);
      return;
    }

    // Optimistically save coords immediately while reverse geocoding resolves
    onChange?.({
      lat: numLat,
      lng: numLng,
      formattedAddress: value?.formattedAddress || '',
    });

    const seq = ++geocodeSeqRef.current;
    setResolvingAddress(true);
    const resolved = await reverseGeocode(numLat, numLng);
    if (seq !== geocodeSeqRef.current) return;
    setResolvingAddress(false);

    onChange?.({
      lat: numLat,
      lng: numLng,
      formattedAddress: resolved,
    });
    if (resolved) {
      onAddressResolved?.(resolved);
    }
  };

  const handleUseCurrentLocation = () => {
    setGeoError('');
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeoError('Geolocation is not supported by your browser.');
      return;
    }

    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        setLocating(false);
        await selectCoordinates(
          pos.coords.latitude,
          pos.coords.longitude,
          null,
          16
        );
      },
      (err) => {
        setLocating(false);
        if (err.code === 1) {
          setGeoError(
            'Location permission denied. Search an address or click on the map to place your pin.'
          );
        } else if (err.code === 3) {
          setGeoError(
            'GPS lookup timed out. Search your area or click directly on the map.'
          );
        } else {
          setGeoError(
            'Could not determine current location. Click the map or search an address instead.'
          );
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 }
    );
  };

  const handleSelectSuggestion = (item) => {
    setShowDropdown(false);
    setSearchQuery(item.shortLabel || item.displayName);
    selectCoordinates(
      item.lat,
      item.lng,
      item.shortLabel || item.displayName,
      16
    );
  };

  return (
    <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/80 p-3.5 sm:p-4">
      {/* Top Controls: Search Address + Current Location */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
        <div ref={dropdownRef} className="relative flex-1">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onFocus={() => {
                if (suggestions.length > 0) setShowDropdown(true);
              }}
              placeholder="Search street, landmark, or area (OpenStreetMap)..."
              className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-8 text-xs font-medium text-slate-900 shadow-sm focus:border-eco-mint focus:outline-none sm:text-sm"
            />
            {searching ? (
              <Loader2 className="absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 animate-spin text-eco-emerald" />
            ) : (
              searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setSuggestions([]);
                    setShowDropdown(false);
                  }}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )
            )}
          </div>

          {showDropdown && suggestions.length > 0 && (
            <ul className="liquid-glass absolute left-0 right-0 top-full z-[35] mt-1.5 max-h-56 overflow-y-auto rounded-xl border border-slate-200 bg-white/95 p-1 shadow-xl">
              {suggestions.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => handleSelectSuggestion(item)}
                    className="flex w-full items-start gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition hover:bg-emerald-50"
                  >
                    <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-eco-emerald" />
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-slate-800">
                        {item.shortLabel}
                      </p>
                      <p className="truncate text-[10px] text-slate-500">
                        {item.displayName}
                      </p>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <button
          type="button"
          onClick={handleUseCurrentLocation}
          disabled={locating}
          className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-eco-emerald px-3.5 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-900 disabled:opacity-60"
        >
          {locating ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Locating GPS...
            </>
          ) : (
            <>
              <Crosshair className="h-3.5 w-3.5" />
              Use My Current Location
            </>
          )}
        </button>
      </div>

      {geoError && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-medium text-amber-900">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
          <span>{geoError}</span>
        </div>
      )}

      {/* Map Viewport */}
      <div className="relative h-64 w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 sm:h-72">
        {mapLibs ? (
          (() => {
            const { MapContainer, TileLayer, Marker, useMap, useMapEvents } =
              mapLibs.rl;
            return (
              <MapContainer
                center={[activeCoords.lat, activeCoords.lng]}
                zoom={hasPinnedValue ? 15 : DEFAULT_MAP_ZOOM}
                scrollWheelZoom
                className="h-full w-full"
              >
                <TileLayer
                  attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                  url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                />
                <MapViewSync
                  useMapHook={useMap}
                  target={flyTarget}
                  zoom={flyZoom}
                />
                <MapClickListener
                  useMapEventsHook={useMapEvents}
                  onSelectPoint={(lat, lng) => selectCoordinates(lat, lng)}
                />
                {hasPinnedValue && pinIcon && (
                  <Marker
                    position={[activeCoords.lat, activeCoords.lng]}
                    icon={pinIcon}
                    draggable
                    eventHandlers={{
                      dragend(e) {
                        const pos = e.target.getLatLng();
                        selectCoordinates(pos.lat, pos.lng);
                      },
                    }}
                  />
                )}
              </MapContainer>
            );
          })()
        ) : (
          <div className="flex h-full items-center justify-center text-xs font-medium text-slate-500">
            Loading interactive OpenStreetMap picker...
          </div>
        )}

        {/* Frosted Overlay Status Bar */}
        <div className="pointer-events-none absolute inset-x-3 bottom-3 z-[25] flex flex-wrap items-center justify-between gap-2">
          <span className="liquid-glass inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold text-slate-800 shadow-sm">
            {resolvingAddress ? (
              <>
                <Loader2 className="h-3 w-3 animate-spin text-eco-emerald" />
                Resolving address...
              </>
            ) : hasPinnedValue ? (
              <>
                <MapPin className="h-3 w-3 text-eco-emerald" />
                Pinned: {formatCoords(activeCoords.lat, activeCoords.lng)}
              </>
            ) : (
              <>
                <MapPin className="h-3 w-3 text-amber-600" />
                Click map or use GPS to drop pickup pin
              </>
            )}
          </span>
        </div>
      </div>
    </div>
  );
}

import { useEffect, useRef, useState } from 'react';
import {
  Building2,
  Crosshair,
  Loader2,
  MapPin,
  Search,
  X,
} from 'lucide-react';
import { formatCoords, searchAddress } from '../../utils/locationService';

const SOURCE_LABELS = {
  saved: 'Saved Workshop Pin',
  profile_address: 'NGO Profile Address',
  gps: 'Live Device GPS',
  custom: 'Selected Location',
};

export default function NgoOriginBar({
  ngoCoords,
  userProfile,
  locatingGps = false,
  savingLocation = false,
  onFetchNgoLocation,
  onRequestDeviceGps,
  onSelectCustomLocation,
  distanceSummaryText = '',
}) {
  const [editing, setEditing] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const wrapperRef = useRef(null);

  useEffect(() => {
    const trimmed = query.trim();
    if (!editing || trimmed.length < 2) {
      setResults([]);
      setSearching(false);
      return () => {};
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setSearching(true);
      const matches = await searchAddress(trimmed, { signal: controller.signal });
      if (!controller.signal.aborted) {
        setResults(matches);
        setSearching(false);
      }
    }, 380);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, editing]);

  useEffect(() => {
    const onOutside = (e) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target)) {
        setResults([]);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

  const handlePickSuggestion = async (item) => {
    setResults([]);
    setQuery('');
    setEditing(false);
    await onSelectCustomLocation?.(
      {
        lat: item.lat,
        lng: item.lng,
        formattedAddress: item.shortLabel || item.displayName,
      },
      true
    );
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900">
              <Building2 className="h-4 w-4 text-eco-emerald" />
              NGO Location:
            </span>
            {ngoCoords ? (
              <>
                <span className="text-xs font-semibold text-eco-emerald">
                  {ngoCoords.label || userProfile?.address || 'Resolved Location'}
                </span>
                <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-eco-emerald ring-1 ring-emerald-200">
                  {SOURCE_LABELS[ngoCoords.source] || 'Resolved'}
                  {ngoCoords.accuracyMeters
                    ? ` (±${
                        ngoCoords.accuracyMeters >= 1000
                          ? `${(ngoCoords.accuracyMeters / 1000).toFixed(1)} km`
                          : `${ngoCoords.accuracyMeters} m`
                      })`
                    : ''}
                </span>
                <span className="font-mono text-[10px] text-slate-400">
                  {formatCoords(ngoCoords.lat, ngoCoords.lng)}
                </span>
              </>
            ) : (
              <span className="text-xs text-slate-500">
                {locatingGps
                  ? 'Fetching NGO location...'
                  : userProfile?.address
                  ? `Registered: ${userProfile.address}`
                  : 'Not set yet'}
              </span>
            )}
          </div>

          {distanceSummaryText && (
            <p className="text-xs font-medium text-slate-600">
              {distanceSummaryText}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onFetchNgoLocation}
            disabled={locatingGps || savingLocation}
            className="inline-flex items-center gap-1.5 rounded-xl bg-eco-emerald px-3 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-900 disabled:opacity-60"
          >
            {locatingGps ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <MapPin className="h-3.5 w-3.5" />
            )}
            Calculate Distances
          </button>

          <button
            type="button"
            onClick={() => onRequestDeviceGps?.()}
            disabled={locatingGps || savingLocation}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-100 disabled:opacity-60"
          >
            <Crosshair className="h-3.5 w-3.5 text-sky-600" />
            Use Device GPS
          </button>

          <button
            type="button"
            onClick={() => setEditing((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 transition hover:border-eco-mint hover:text-eco-emerald"
          >
            <Search className="h-3.5 w-3.5" />
            {editing ? 'Close' : 'Set NGO Address'}
          </button>
        </div>
      </div>

      {editing && (
        <div ref={wrapperRef} className="relative mt-3 border-t border-slate-100 pt-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search your exact NGO workshop street, area, or landmark (e.g., Kothrud, Pune)..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-8 text-xs font-medium text-slate-900 focus:border-eco-mint focus:bg-white focus:outline-none"
            />
            {searching ? (
              <Loader2 className="absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 animate-spin text-eco-emerald" />
            ) : (
              query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    setResults([]);
                  }}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )
            )}
          </div>

          {results.length > 0 && (
            <ul className="liquid-glass absolute left-0 right-0 top-full z-[35] mt-1 max-h-52 overflow-y-auto rounded-xl border border-slate-200 bg-white/95 p-1 shadow-xl">
              {results.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => handlePickSuggestion(item)}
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
      )}
    </div>
  );
}

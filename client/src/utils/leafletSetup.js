import L from 'leaflet';
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png';
import markerIcon from 'leaflet/dist/images/marker-icon.png';
import markerShadow from 'leaflet/dist/images/marker-shadow.png';

let defaultIconsConfigured = false;

export function ensureLeafletDefaults() {
  if (defaultIconsConfigured || typeof window === 'undefined') return;
  delete L.Icon.Default.prototype._getIconUrl;
  L.Icon.Default.mergeOptions({
    iconRetinaUrl: markerIcon2x,
    iconUrl: markerIcon,
    shadowUrl: markerShadow,
  });
  defaultIconsConfigured = true;
}

ensureLeafletDefaults();

function buildPinSvg({ fill, stroke = '#FFFFFF', innerDot = '#ECFDF5', badge = '' }) {
  return `
    <svg width="34" height="42" viewBox="0 0 34 42" fill="none" xmlns="http://www.w3.org/2000/svg" style="filter: drop-shadow(0 6px 10px rgba(15, 23, 42, 0.32));">
      <path d="M17 1.5C8.43959 1.5 1.5 8.43959 1.5 17C1.5 27.95 15.14 39.42 16.21 40.31C16.67 40.69 17.33 40.69 17.79 40.31C18.86 39.42 32.5 27.95 32.5 17C32.5 8.43959 25.5604 1.5 17 1.5Z" fill="${fill}" stroke="${stroke}" stroke-width="2.5"/>
      <circle cx="17" cy="16.5" r="6" fill="${innerDot}"/>
      ${badge}
    </svg>
  `;
}

/**
 * Emerald Donor Pickup Pin (with optional pulsing halo ring)
 */
export function createDonorPickupIcon({ pulse = true } = {}) {
  if (typeof window === 'undefined') return null;
  ensureLeafletDefaults();

  const haloHtml = pulse
    ? '<span class="eco-pin-halo" style="position:absolute;left:5px;top:4px;width:24px;height:24px;border-radius:9999px;background:rgba(16,185,129,0.48);"></span>'
    : '';

  return L.divIcon({
    className: 'eco-leaflet-div-icon',
    html: `
      <div style="position:relative;width:34px;height:42px;">
        ${haloHtml}
        <div style="position:relative;z-index:2;">
          ${buildPinSvg({ fill: '#065F46', innerDot: '#10B981' })}
        </div>
      </div>
    `,
    iconSize: [34, 42],
    iconAnchor: [17, 40],
    popupAnchor: [0, -36],
  });
}

/**
 * Amber Pending Pickup Pin for NGO Map Radar
 */
export function createPendingPickupIcon() {
  if (typeof window === 'undefined') return null;
  ensureLeafletDefaults();

  return L.divIcon({
    className: 'eco-leaflet-div-icon',
    html: `
      <div style="position:relative;width:34px;height:42px;">
        <span class="eco-pin-halo" style="position:absolute;left:5px;top:4px;width:24px;height:24px;border-radius:9999px;background:rgba(245,158,11,0.45);"></span>
        <div style="position:relative;z-index:2;">
          ${buildPinSvg({ fill: '#D97706', innerDot: '#FEF3C7' })}
        </div>
      </div>
    `,
    iconSize: [34, 42],
    iconAnchor: [17, 40],
    popupAnchor: [0, -36],
  });
}

/**
 * Emerald Claimed / Accepted Pickup Pin for NGO Map Radar
 */
export function createClaimedPickupIcon() {
  if (typeof window === 'undefined') return null;
  ensureLeafletDefaults();

  return L.divIcon({
    className: 'eco-leaflet-div-icon',
    html: `
      <div style="position:relative;width:34px;height:42px;">
        <div style="position:relative;z-index:2;">
          ${buildPinSvg({ fill: '#059669', innerDot: '#ECFDF5' })}
        </div>
      </div>
    `,
    iconSize: [34, 42],
    iconAnchor: [17, 40],
    popupAnchor: [0, -36],
  });
}

/**
 * Blue/Slate NGO Live Location Pin
 */
export function createNgoLiveIcon() {
  if (typeof window === 'undefined') return null;
  ensureLeafletDefaults();

  return L.divIcon({
    className: 'eco-leaflet-div-icon',
    html: `
      <div style="position:relative;width:36px;height:36px;display:flex;align-items:center;justify-content:center;">
        <span class="eco-pin-halo" style="position:absolute;inset:2px;border-radius:9999px;background:rgba(14,165,233,0.45);"></span>
        <span style="position:relative;z-index:2;display:flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:9999px;background:#0F172A;border:2.5px solid #38BDF8;box-shadow:0 4px 12px rgba(15,23,42,0.45);">
          <span style="width:10px;height:10px;border-radius:9999px;background:#38BDF8;"></span>
        </span>
      </div>
    `,
    iconSize: [36, 36],
    iconAnchor: [18, 18],
    popupAnchor: [0, -18],
  });
}

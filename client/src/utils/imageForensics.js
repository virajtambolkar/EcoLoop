import axios from 'axios';

const API_BASE = import.meta.env?.VITE_API_BASE_URL || '';

const AI_SIGNATURE_PATTERNS = [
  { label: 'Midjourney', regex: /\bmidjourney\b/i },
  { label: 'Stable Diffusion', regex: /stable[\s_-]?diffusion|sd[\s_-]?xl|sd-metadata/i },
  { label: 'AUTOMATIC1111', regex: /automatic1111/i },
  { label: 'ComfyUI', regex: /\bcomfyui\b/i },
  { label: 'ComfyUI Workflow', regex: /"class_type"\s*:\s*"KSampler"|"ckpt_name"/i },
  { label: 'SD Generation Parameters', regex: /Steps:\s*\d+,\s*Sampler:\s*[A-Za-z0-9_+ -]+,\s*CFG scale:/i },
  { label: 'InvokeAI', regex: /\binvokeai\b/i },
  { label: 'DALL-E', regex: /\bdall[\s·-]?e(?:\s*[23])?\b/i },
  { label: 'Adobe Firefly', regex: /\badobe\s+firefly\b|\bfirefly\b(?=.*adobe)/i },
  { label: 'Google Imagen / SynthID', regex: /\bsynthid\b|made\s+with\s+google\s+ai|\bimagen\b/i },
  { label: 'C2PA Algorithmic Media', regex: /trainedAlgorithmicMedia/i },
  { label: 'DreamStudio / Flux / NovelAI', regex: /\bdreamstudio\b|\bleonardo\.ai\b|\bnovelai\b/i },
];

const CAMERA_EXIF_PATTERNS = [
  { label: 'EXIF Header', regex: /Exif\x00\x00/ },
  { label: 'Apple iPhone', regex: /\bApple\b[\s\S]{0,60}\biPhone\b/i },
  { label: 'Samsung Camera', regex: /\bsamsung\b[\s\S]{0,80}(?:SM-|Galaxy)/i },
  { label: 'Google Pixel', regex: /\bGoogle\b[\s\S]{0,60}\bPixel\b/i },
  { label: 'Xiaomi / Redmi / POCO', regex: /\b(?:Xiaomi|Redmi|POCO)\b/i },
  { label: 'OnePlus / OPPO / Realme / Vivo', regex: /\b(?:OnePlus|OPPO|realme|vivo)\b/i },
  { label: 'DSLR / Mirrorless Camera', regex: /\b(?:Canon|Nikon|FUJIFILM|SONY|Panasonic)\b/i },
];

const SOFTWARE_TAG_PATTERNS = [
  { label: 'Adobe Photoshop', regex: /\bAdobe\s+Photoshop\b/i },
  { label: 'Canva', regex: /\bCanva\b/i },
  { label: 'GIMP', regex: /\bGIMP\b/ },
  { label: 'Stock Watermark Tag', regex: /\b(?:Shutterstock|Getty\s*Images|iStockphoto|Alamy)\b/i },
];

/**
 * Inspect raw binary image chunks (EXIF / XMP / PNG text chunks / C2PA assertions)
 * before browser canvas re-encoding strips metadata.
 */
export async function inspectImageMetadataSignals(file) {
  const aiMarkers = [];
  const cameraExif = [];
  const softwareTags = [];

  try {
    const slice = file.slice(0, 1024 * 1024);
    const buffer = await slice.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    let rawAscii = '';
    const chunkSize = 16384;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      rawAscii += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
    }

    for (const rule of AI_SIGNATURE_PATTERNS) {
      if (rule.regex.test(rawAscii)) aiMarkers.push(rule.label);
    }
    for (const rule of CAMERA_EXIF_PATTERNS) {
      if (rule.regex.test(rawAscii)) cameraExif.push(rule.label);
    }
    for (const rule of SOFTWARE_TAG_PATTERNS) {
      if (rule.regex.test(rawAscii)) softwareTags.push(rule.label);
    }
  } catch {
    // Non-fatal: continue with visual inspection even if header bytes cannot be read
  }

  return {
    aiMarkers: [...new Set(aiMarkers)],
    cameraExif: [...new Set(cameraExif)],
    softwareTags: [...new Set(softwareTags)],
    sizeKB: Math.max(1, Math.round((file.size || 0) / 1024)),
  };
}

/**
 * Prepare a crisp high-detail JPEG frame (up to 1400px, quality 0.90) for
 * high-end Gemini Vision forensic scanning along with raw metadata signals.
 */
export async function prepareHighResScanFrame(
  file,
  { maxDimension = 1400, quality = 0.9 } = {}
) {
  const metadata = await inspectImageMetadataSignals(file);

  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    throw new Error('High-end image scanning requires a browser canvas.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () =>
        reject(
          new Error(
            `Unable to decode "${file.name}". Please upload a valid PNG, JPG, or WEBP photo.`
          )
        );
      el.src = objectUrl;
    });

    const naturalW = img.naturalWidth || img.width || 1;
    const naturalH = img.naturalHeight || img.height || 1;
    const scale = Math.min(1, maxDimension / Math.max(naturalW, naturalH));
    const width = Math.max(1, Math.round(naturalW * scale));
    const height = Math.max(1, Math.round(naturalH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context is unavailable for image scanning.');
    }

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    let dataUrl = canvas.toDataURL('image/jpeg', quality);
    if (dataUrl.length > 1600000) {
      dataUrl = canvas.toDataURL('image/jpeg', 0.78);
    }

    return {
      name: file.name,
      dataUrl,
      clientSignals: {
        ...metadata,
        width: naturalW,
        height: naturalH,
      },
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Call backend Express Gemini Vision endpoint to scan all uploaded device
 * photos for authenticity (Real Camera Photo vs AI-Generated/Stock) and device match.
 */
export async function verifyDonationImagesWithAI({
  token,
  deviceName,
  category,
  condition,
  description,
  files,
}) {
  if (!token) {
    throw new Error('Please sign in again to run AI image verification.');
  }

  const preparedImages = await Promise.all(
    files.map((file) => prepareHighResScanFrame(file))
  );

  try {
    const { data } = await axios.post(
      `${API_BASE}/api/ai/verify-donation-images`,
      {
        deviceName,
        category,
        condition,
        description,
        images: preparedImages,
      },
      {
        headers: {
          Authorization: `Bearer ${token}`,
        },
        timeout: 45000,
      }
    );
    return data;
  } catch (err) {
    const serverMsg =
      err?.response?.data?.error ||
      err?.response?.data?.details ||
      err?.message ||
      'AI verification request failed.';
    const hint = err?.response?.data?.hint ? ` ${err.response.data.hint}` : '';
    throw new Error(`${serverMsg}${hint}`);
  }
}

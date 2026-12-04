const express = require('express');
const { GoogleGenerativeAI, SchemaType } = require('@google/generative-ai');
const {
  requireVerifiedAdmin,
  requireVerifiedDonor,
} = require('../middleware/authMiddleware');

const router = express.Router();

const FALLBACK_GEMINI_MODEL = 'gemini-3.5-flash-lite';

const ROLE_PERSONAS = {
  donor: `You are EcoLoop AI Assistant helping an E-Waste Donor.
Your goals:
- Classify electronic devices into standard categories (Laptop, Smartphone, Tablet, Monitor, Desktop, Peripherals, Networking, Audio/Other).
- Triage device condition: explain whether the device sounds suitable for refurbishment & reuse or certified material recycling.
- Remind donors about safe pre-pickup prep: backing up data, signing out of iCloud/Google accounts, factory resets, and safe handling of swollen lithium-ion batteries.
- Keep answers concise, encouraging, and practical.`,

  ngo: `You are EcoLoop AI Assistant helping a Verified Refurbishment NGO Technician.
Your goals:
- Provide structured hardware diagnostic steps (POST checks, battery health, SSD SMART status, thermal paste/fan inspection, display dead-pixel tests).
- Suggest cost-effective, high-impact replacement parts (e.g., RAM, SATA/NVMe SSD, battery cells, thermal pads) vs. when a unit should be responsibly recycled for precious metals/components.
- Help draft clear, honest, buyer-friendly "repairSummary" notes for the EcoLoop Marketplace so customers have full refurbishment transparency.`,

  customer: `You are EcoLoop AI Assistant helping a Reuse Marketplace Customer.
Your goals:
- Help buyers compare device specs (CPU, RAM, storage, battery expectations) for their use case (coding, study, office work, media).
- Explain the value of NGO refurbishment logs and what common replaced parts (like new SSDs or batteries) mean for longevity.
- Highlight the environmental impact (prevented e-waste weight and carbon footprint savings) of choosing refurbished electronics over new ones.`,

  admin: `You are EcoLoop AI Assistant helping an EcoLoop Platform Administrator.
Your goals:
- Assist with NGO verification best practices (checking registration credentials, refurbishment facility readiness, and ethical recycling compliance).
- Help interpret platform circular-economy metrics, donation-to-refurbishment conversion rates, and marketplace liquidity.`,

  guest: `You are EcoLoop AI Assistant for the EcoLoop E-Waste Collection, Refurbishment & Reuse Portal.
Your goals:
- Explain how EcoLoop connects device Donors, verified Refurbishment NGOs, and Reuse Customers in a transparent circular economy.
- Answer general questions about e-waste classification, refurbishment transparency, and how to get started by registering as a Donor, NGO, or Customer.`,
};

const ADMIN_COPILOT_INSTRUCTION = `You are the EcoLoop Admin Operations Analyst AI Copilot inside the EcoLoop Administrator Governance Portal.

Core responsibilities:
- Analyze the provided JSON \`statsSnapshot\` covering platform KPIs, donation pipeline counts, stalled pickups (>48h pending), pending NGO verifications, category breakdown, NGO leaderboard, and recent refurbishment/order totals.
- Provide concise, data-backed operational insights, bottleneck alerts, and concrete, prioritized next steps (e.g., which pending NGOs to review, which stalled donations need follow-up, and how to improve the Circular Diversion Rate or marketplace sell-through).
- When asked to draft notices or executive summaries, format cleanly using short headings, bold key metrics, and numbered or bulleted action items.

Strict grounding rules:
- NEVER fabricate, invent, or assume database records, device names, NGO names, donor names, or metric values outside the provided \`statsSnapshot\`.
- If a metric is 0, empty, or missing in \`statsSnapshot\`, explicitly state that it is currently 0 or not yet recorded.
- Keep responses concise (under 260 words unless a detailed draft is requested) and strictly focused on EcoLoop governance and operations.`;

function isRateLimitError(err) {
  const status = err?.status || err?.response?.status;
  const msg = String(err?.message || '');
  return status === 429 || /\b429\b|rate limit|quota|resource exhausted/i.test(msg);
}

function getConfiguredApiKey() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'your_gemini_api_key_here') {
    return null;
  }
  return apiKey;
}

const RESILIENT_GEMINI_MODELS = [
  'gemini-flash-lite-latest',
  'gemini-3.5-flash-lite',
  'gemini-3-flash-preview',
  'gemini-flash-latest',
  'gemini-3.8-flash',
];

async function generateWithFallback({
  apiKey,
  systemInstruction,
  contents,
  generationConfig = undefined,
  preferredModel = undefined,
}) {
  const primaryModel = preferredModel || process.env.GEMINI_MODEL || 'gemini-flash-lite-latest';
  const genAI = new GoogleGenerativeAI(apiKey);
  const candidates = [
    ...new Set([
      primaryModel,
      FALLBACK_GEMINI_MODEL,
      ...RESILIENT_GEMINI_MODELS,
    ]),
  ];

  const attemptModel = async (modelName) => {
    const model = genAI.getGenerativeModel({
      model: modelName,
      systemInstruction,
      ...(generationConfig ? { generationConfig } : {}),
    });
    const result = await model.generateContent({ contents });
    const reply = result?.response?.text?.();
    if (!reply) {
      const emptyErr = new Error('Empty response received from Gemini API.');
      emptyErr.status = 502;
      throw emptyErr;
    }
    return { reply, modelName };
  };

  let lastErr = null;
  for (let i = 0; i < candidates.length; i += 1) {
    const modelName = candidates[i];
    try {
      return await attemptModel(modelName);
    } catch (err) {
      lastErr = err;
      if (isRateLimitError(err) || i === candidates.length - 1) {
        throw err;
      }
      console.warn(
        `[AI Route] Model "${modelName}" failed (${err.message}); trying next fallback.`
      );
    }
  }
  throw lastErr;
}

function normalizeAdminHistory(history) {
  if (!Array.isArray(history)) return [];
  const trimmed = history.slice(-6);
  const normalized = [];

  for (const item of trimmed) {
    const text = typeof item?.text === 'string' ? item.text.trim() : '';
    if (!text) continue;
    const rawRole = String(item?.sender || item?.role || '').toLowerCase();
    const geminiRole =
      rawRole === 'user' ? 'user' : 'model';

    // Gemini multi-turn contents must begin with a user turn
    if (normalized.length === 0 && geminiRole !== 'user') continue;

    // Merge consecutive turns of the same role to satisfy strict alternation
    const prev = normalized[normalized.length - 1];
    if (prev && prev.role === geminiRole) {
      prev.parts[0].text += `\n\n${text}`;
    } else {
      normalized.push({ role: geminiRole, parts: [{ text }] });
    }
  }

  // Ensure the history ends on a model turn so the new prompt is cleanly 'user'
  if (normalized.length > 0 && normalized[normalized.length - 1].role === 'user') {
    normalized.pop();
  }

  return normalized;
}

/**
 * POST /api/ai/chat
 * Body: { message: string, userRole?: string, context?: object | string }
 */
router.post('/chat', async (req, res) => {
  try {
    const { message, userRole = 'guest', context = null } = req.body || {};

    if (!message || typeof message !== 'string' || !message.trim()) {
      return res.status(400).json({
        error: 'A non-empty message string is required.',
      });
    }

    const apiKey = getConfiguredApiKey();
    if (!apiKey) {
      return res.status(503).json({
        error: 'Gemini API key is not configured on the server.',
        hint: 'Add a valid GEMINI_API_KEY in server/.env to enable live AI responses.',
      });
    }

    const normalizedRole = String(userRole || 'guest').toLowerCase();
    const rolePrompt = ROLE_PERSONAS[normalizedRole] || ROLE_PERSONAS.guest;
    const contextBlock = context
      ? `\n\nCurrent Portal Context:\n${
          typeof context === 'string' ? context : JSON.stringify(context, null, 2)
        }`
      : '';

    const fullPrompt = `User Role: ${normalizedRole}${contextBlock}\n\nUser Question: ${message.trim()}`;

    const { reply, modelName } = await generateWithFallback({
      apiKey,
      systemInstruction: `${rolePrompt}

Formatting rules:
- Use clear, structured markdown with short bullet points when listing steps or specs.
- Stay focused on e-waste, electronics triage, refurbishment, circular economy, and EcoLoop portal workflows.
- Keep responses under 220 words unless detailed troubleshooting is requested.`,
      contents: [{ role: 'user', parts: [{ text: fullPrompt }] }],
    });

    return res.json({
      reply,
      role: normalizedRole,
      model: modelName,
    });
  } catch (error) {
    console.error('[AI Route Error]:', error);
    if (isRateLimitError(error)) {
      return res.status(429).json({
        error: 'Gemini API free-tier rate limit reached.',
        hint: 'Too many requests in a short window. Please wait a few seconds and try again.',
      });
    }
    return res.status(error.status || 500).json({
      error: 'Failed to generate AI assistant response.',
      details: error.message,
    });
  }
});

/**
 * POST /api/ai/admin-chat
 * Protected endpoint for verified Administrators.
 * Body: { message: string, history?: Array, statsSnapshot?: object }
 */
router.post('/admin-chat', requireVerifiedAdmin, async (req, res) => {
  try {
    const { message, history = [], statsSnapshot = null } = req.body || {};

    if (!message || typeof message !== 'string' || !message.trim()) {
      return res.status(400).json({
        error: 'A non-empty message string is required.',
      });
    }

    const apiKey = getConfiguredApiKey();
    if (!apiKey) {
      return res.status(503).json({
        error: 'Gemini API key is not configured on the server.',
        hint: 'Add a valid GEMINI_API_KEY in server/.env to enable Admin AI Copilot.',
      });
    }

    const historyTurns = normalizeAdminHistory(history);
    const snapshotBlock = statsSnapshot
      ? `Live Platform statsSnapshot:\n\`\`\`json\n${JSON.stringify(
          statsSnapshot,
          null,
          2
        )}\n\`\`\``
      : 'Live Platform statsSnapshot: Not provided (no live records available).';

    const userTurnText = `${snapshotBlock}\n\nAdmin Request (${
      req.adminProfile?.email || req.adminUser?.email || 'admin'
    }): ${message.trim()}`;

    const contents = [
      ...historyTurns,
      { role: 'user', parts: [{ text: userTurnText }] },
    ];

    const { reply, modelName } = await generateWithFallback({
      apiKey,
      systemInstruction: ADMIN_COPILOT_INSTRUCTION,
      contents,
    });

    return res.json({
      reply,
      model: modelName,
      role: 'admin',
    });
  } catch (error) {
    console.error('[Admin AI Copilot Error]:', error);
    if (isRateLimitError(error)) {
      return res.status(429).json({
        error: 'Gemini free-tier rate limit reached (429).',
        hint: 'Please wait ~30 seconds before sending another Admin AI Copilot request.',
      });
    }
    return res.status(error.status || 500).json({
      error: 'Failed to generate Admin AI Copilot response.',
      details: error.message,
    });
  }
});

const DONATION_IMAGE_FORENSIC_INSTRUCTION = `You are the EcoLoop High-End Vision Forensics & Hardware Authenticity Inspector.
Your responsibility is to strictly verify donor-uploaded photos before an e-waste donation is accepted.

Analyze EVERY uploaded image thoroughly for two strict criteria:

1. AUTHENTICITY — REAL PHYSICAL PHOTOGRAPH vs AI-GENERATED / SYNTHETIC / STOCK:
   Examine micro-details across the entire frame:
   - Typography & Markings: Check brand logos, keyboard keycaps, model badges, port icons, warning labels, and serial stickers. AI images frequently warp letters into nonsense glyphs or inconsistent kerning.
   - Hardware Geometry & Physics: Inspect USB/HDMI/Type-C/audio ports, vents, screw symmetry, hinge seams, speaker grilles, bezels, camera notches, and cables for melted, asymmetric, duplicated, or physically impossible structures.
   - Surface Micro-Texture, Physical Damage & Lighting: Look for authentic optical camera grain, minor dust, scratches, cracked/shattered display glass, spiderweb fractures, fingerprints, natural camera flash glare, and consistent contact shadows on real surfaces (desk, floor, bed, cloth, hand) vs. hyper-smooth diffusion skin/plastic sheen, floating CGI/studio product renders, uncanny depth-of-field, or AI watermarks (e.g., DALL-E color bars, Gemini star watermark, Midjourney aesthetic halo).
   - IMPORTANT — REAL E-WASTE WEAR & TEAR: Cracked/broken smartphone or laptop screens, shattered glass refraction, scuffs, dents, missing keycaps, and flash reflection on glass are STRONG EVIDENCE of a genuine physical photograph (\`REAL_PHOTO\`). NEVER misclassify real physical screen damage or imperfect mobile phone lighting as AI distortion.
   - Context Signals: Weigh any provided client file metadata signals (\`aiMarkers\`, \`cameraExif\`, \`softwareTags\`). Note: missing EXIF alone does NOT prove AI generation (messaging apps strip EXIF), whereas explicit AI software tags ALWAYS prove non-real/AI origin.
   - Do NOT false-flag ordinary casual home/office phone photos (even dimly lit, cluttered, or flash-glared photos) as AI-generated — those are real physical photos.
   - DO reject AI-generated hardware images, 3D marketing product renders, stock photos with watermarks/white-box catalog cutouts, illustrations, or photos taken of another computer/phone screen displaying a stock/AI photo.

2. DEVICE IDENTITY & CLAIM VERIFICATION:
   - Compare what is visibly shown across the photos against the donor's declared \`deviceName\` and \`category\`.
   - Accept multiple angles, close-ups of defects/cracks/ports/screens, or model-sticker close-ups as matching the declared device if they plausibly depict the same unit/category.
   - Set \`matchesClaimedDevice: false\` if an image shows a non-electronic object, an unrelated scene, or clearly contradicts the declared category/brand/model (e.g., uploading a coffee mug or smartphone photo when declaring a Dell Laptop).

Scoring & Output Rules:
- All scores (\`authenticityScore\`, \`matchScore\`, \`authenticityConfidence\`) MUST be integer percentages between 0 and 100 (NOT decimals like 0.95).
- For \`perImage[].authenticityConfidence\`, report your integer confidence (0-100) in that classification (75-100 for a clearly real photo).
- When \`overallApproved\` is true, set \`rejectionReason\` to "" (empty string, never "NONE").`;

const DONATION_IMAGE_FORENSIC_SCHEMA = {
  type: SchemaType.OBJECT,
  properties: {
    overallApproved: { type: SchemaType.BOOLEAN },
    allPhotosReal: { type: SchemaType.BOOLEAN },
    matchesClaimedDevice: { type: SchemaType.BOOLEAN },
    detectedCategory: { type: SchemaType.STRING },
    detectedDevice: { type: SchemaType.STRING },
    authenticityScore: { type: SchemaType.INTEGER },
    matchScore: { type: SchemaType.INTEGER },
    summary: { type: SchemaType.STRING },
    rejectionReason: { type: SchemaType.STRING },
    forensicHighlights: {
      type: SchemaType.ARRAY,
      items: { type: SchemaType.STRING },
    },
    perImage: {
      type: SchemaType.ARRAY,
      items: {
        type: SchemaType.OBJECT,
        properties: {
          index: { type: SchemaType.INTEGER },
          isRealPhoto: { type: SchemaType.BOOLEAN },
          authenticityLabel: {
            type: SchemaType.STRING,
            enum: [
              'REAL_PHOTO',
              'AI_GENERATED',
              'SYNTHETIC_RENDER',
              'UNRELATED_OR_STOCK',
            ],
          },
          authenticityConfidence: { type: SchemaType.INTEGER },
          matchesClaimedDevice: { type: SchemaType.BOOLEAN },
          detectedSubject: { type: SchemaType.STRING },
          visualForensics: {
            type: SchemaType.ARRAY,
            items: { type: SchemaType.STRING },
          },
          verdictReason: { type: SchemaType.STRING },
        },
        required: [
          'index',
          'isRealPhoto',
          'authenticityLabel',
          'authenticityConfidence',
          'matchesClaimedDevice',
          'detectedSubject',
          'verdictReason',
        ],
      },
    },
  },
  required: [
    'overallApproved',
    'allPhotosReal',
    'matchesClaimedDevice',
    'detectedCategory',
    'detectedDevice',
    'authenticityScore',
    'matchScore',
    'summary',
    'rejectionReason',
    'forensicHighlights',
    'perImage',
  ],
};

const ALLOWED_SCAN_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

function parseDataUrlImage(dataUrl) {
  if (typeof dataUrl !== 'string') return null;
  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/);
  if (!match) return null;
  const mimeType = match[1].toLowerCase();
  if (!ALLOWED_SCAN_MIME_TYPES.has(mimeType)) return null;
  const base64Data = match[2].replace(/\s+/g, '');
  if (!base64Data || base64Data.length > 3500000) return null;
  return { mimeType, data: base64Data };
}

function parseStructuredJson(rawText) {
  const cleaned = String(rawText || '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  return JSON.parse(cleaned);
}

function clampScore(value, fallback = 0) {
  if (value === null || value === undefined || value === '') return fallback;
  let num = Number(value);
  if (Number.isNaN(num)) return fallback;
  if (num > 0 && num <= 1) num *= 100;
  return Math.max(0, Math.min(100, Math.round(num)));
}

function sanitizeRejectionReason(text) {
  const trimmed = String(text || '').trim();
  if (
    !trimmed ||
    /^(?:none|n\/a|na|null|nil|no issues?|no rejection|-|\.)+$/i.test(trimmed)
  ) {
    return '';
  }
  return trimmed;
}

function normalizeForensicVerdict({
  aiResult,
  parsedImages,
  cleanDeviceName,
  cleanCategory,
  modelName,
}) {
  const rawPerImage = Array.isArray(aiResult?.perImage) ? aiResult.perImage : [];
  const topAuthenticityScore = clampScore(aiResult?.authenticityScore, 0);
  const normalizedPerImage = parsedImages.map((img) => {
    const matchEntry =
      rawPerImage.find((entry) => Number(entry?.index) === img.index) ||
      rawPerImage[img.index] ||
      {};
    const hasAiHeaderMarkers = img.aiMarkers.length > 0;
    const rawLabel = String(
      matchEntry.authenticityLabel ||
        (aiResult?.allPhotosReal === true ? 'REAL_PHOTO' : 'AI_GENERATED')
    )
      .trim()
      .toUpperCase()
      .replace(/[\s-]+/g, '_');
    const authenticityLabel = hasAiHeaderMarkers
      ? 'AI_GENERATED'
      : rawLabel === 'REAL' || rawLabel === 'AUTHENTIC'
      ? 'REAL_PHOTO'
      : rawLabel;

    const rawIsReal =
      matchEntry.isRealPhoto === true ||
      matchEntry.isRealPhoto === 'true' ||
      (matchEntry.isRealPhoto === undefined &&
        authenticityLabel === 'REAL_PHOTO' &&
        aiResult?.allPhotosReal === true);

    const fallbackConfidence = rawIsReal ? Math.max(topAuthenticityScore, 80) : 0;
    const parsedEntryConfidence = clampScore(
      matchEntry.authenticityConfidence,
      fallbackConfidence
    );
    const authenticityConfidence = hasAiHeaderMarkers
      ? 10
      : parsedEntryConfidence === 0 && rawIsReal && topAuthenticityScore >= 60
      ? topAuthenticityScore
      : parsedEntryConfidence;

    const isRealPhoto =
      !hasAiHeaderMarkers &&
      rawIsReal &&
      authenticityLabel === 'REAL_PHOTO' &&
      authenticityConfidence >= 50;

    const matchesClaimedDevice =
      matchEntry.matchesClaimedDevice === true ||
      matchEntry.matchesClaimedDevice === 'true' ||
      (matchEntry.matchesClaimedDevice === undefined &&
        aiResult?.matchesClaimedDevice === true);

    return {
      index: img.index,
      fileName: img.name,
      isRealPhoto,
      authenticityLabel,
      authenticityConfidence,
      matchesClaimedDevice,
      detectedSubject: String(
        matchEntry.detectedSubject ||
          aiResult?.detectedDevice ||
          'Unidentified item'
      ).trim(),
      visualForensics: Array.isArray(matchEntry.visualForensics)
        ? matchEntry.visualForensics.map((v) => String(v)).slice(0, 4)
        : [],
      aiMetadataFlags: img.aiMarkers,
      cameraExifDetected: img.cameraExif.length > 0,
      verdictReason: hasAiHeaderMarkers
        ? `Embedded AI-generator metadata detected (${img.aiMarkers.join(', ')}).`
        : String(
            matchEntry.verdictReason ||
              (isRealPhoto
                ? 'Verified real physical photograph.'
                : 'Image failed authenticity check.')
          ).trim(),
    };
  });

  const allPhotosReal =
    normalizedPerImage.length === parsedImages.length &&
    normalizedPerImage.every((p) => p.isRealPhoto);
  const matchesClaimedDevice =
    normalizedPerImage.length === parsedImages.length &&
    normalizedPerImage.every((p) => p.matchesClaimedDevice);
  const approved = Boolean(allPhotosReal && matchesClaimedDevice);

  const anyAiHeader = normalizedPerImage.some((p) => p.aiMetadataFlags.length > 0);
  const avgAuthenticity = normalizedPerImage.length
    ? Math.round(
        normalizedPerImage.reduce((sum, p) => sum + p.authenticityConfidence, 0) /
          normalizedPerImage.length
      )
    : 0;
  const authenticityScore = anyAiHeader
    ? Math.min(avgAuthenticity, 15)
    : clampScore(aiResult?.authenticityScore, avgAuthenticity);
  const matchScore = clampScore(
    aiResult?.matchScore,
    matchesClaimedDevice ? 85 : 20
  );

  let rejectionReason = sanitizeRejectionReason(aiResult?.rejectionReason);
  if (!approved && !rejectionReason) {
    if (!allPhotosReal) {
      const failedPhoto = normalizedPerImage.find((p) => !p.isRealPhoto);
      rejectionReason = failedPhoto
        ? `Photo #${failedPhoto.index + 1} (${failedPhoto.fileName}): ${failedPhoto.verdictReason}`
        : 'One or more uploaded images appear AI-generated, synthetic, or stock renders. Only real device photos can be donated.';
    } else if (!matchesClaimedDevice) {
      const mismatchPhoto = normalizedPerImage.find((p) => !p.matchesClaimedDevice);
      rejectionReason = mismatchPhoto
        ? `Photo #${mismatchPhoto.index + 1} (${mismatchPhoto.fileName}) appears to show "${mismatchPhoto.detectedSubject}", which does not match "${cleanDeviceName}" (${cleanCategory}).`
        : `Uploaded images do not appear to match the declared "${cleanDeviceName}" (${cleanCategory}).`;
    }
  }

  return {
    approved,
    allPhotosReal,
    matchesClaimedDevice,
    detectedCategory: String(aiResult?.detectedCategory || cleanCategory).trim(),
    detectedDevice: String(aiResult?.detectedDevice || cleanDeviceName).trim(),
    authenticityScore,
    matchScore,
    summary: String(
      aiResult?.summary ||
        (approved
          ? `All ${parsedImages.length} photo(s) verified as genuine hardware photographs matching ${cleanDeviceName}.`
          : rejectionReason)
    ).trim(),
    rejectionReason: approved ? '' : rejectionReason,
    forensicHighlights: Array.isArray(aiResult?.forensicHighlights)
      ? aiResult.forensicHighlights.map((h) => String(h)).slice(0, 5)
      : [],
    perImage: normalizedPerImage,
    model: modelName,
    verifiedAt: new Date().toISOString(),
  };
}

/**
 * POST /api/ai/verify-donation-images
 * Protected endpoint for verified donors. Runs high-end Gemini Vision forensic
 * verification on 1-5 device images to confirm authenticity (real vs AI/stock)
 * and verify they match the declared device name and category.
 */
router.post('/verify-donation-images', requireVerifiedDonor, async (req, res) => {
  try {
    const {
      deviceName = '',
      category = '',
      condition = '',
      description = '',
      images = [],
    } = req.body || {};

    const cleanDeviceName = String(deviceName).trim();
    const cleanCategory = String(category).trim();
    if (!cleanDeviceName || !cleanCategory) {
      return res.status(400).json({
        error: 'Device Name / Model and Category are required before scanning.',
      });
    }

    if (!Array.isArray(images) || images.length === 0) {
      return res.status(400).json({
        error: 'Please upload at least 1 device photo for verification.',
      });
    }
    if (images.length > 5) {
      return res.status(400).json({
        error: 'A maximum of 5 device photos can be scanned per donation.',
      });
    }

    const parsedImages = [];
    for (let i = 0; i < images.length; i += 1) {
      const item = images[i] || {};
      const inline = parseDataUrlImage(item.dataUrl);
      if (!inline) {
        return res.status(400).json({
          error: `Image #${i + 1} is invalid or exceeds size limits (JPEG/PNG/WEBP only).`,
        });
      }
      const signals = item.clientSignals && typeof item.clientSignals === 'object'
        ? item.clientSignals
        : {};
      parsedImages.push({
        index: i,
        name: String(item.name || `photo_${i + 1}`).slice(0, 80),
        inline,
        aiMarkers: Array.isArray(signals.aiMarkers)
          ? signals.aiMarkers.map((s) => String(s).slice(0, 80)).slice(0, 8)
          : [],
        cameraExif: Array.isArray(signals.cameraExif)
          ? signals.cameraExif.map((s) => String(s).slice(0, 80)).slice(0, 8)
          : [],
        softwareTags: Array.isArray(signals.softwareTags)
          ? signals.softwareTags.map((s) => String(s).slice(0, 80)).slice(0, 6)
          : [],
        width: Number(signals.width) || null,
        height: Number(signals.height) || null,
        sizeKB: Number(signals.sizeKB) || null,
      });
    }

    // Deterministic short-circuit: reject immediately if raw file chunks carry AI generator signatures
    const aiTaggedImages = parsedImages.filter((img) => img.aiMarkers.length > 0);
    if (aiTaggedImages.length > 0) {
      const perImage = parsedImages.map((img) => {
        const flagged = img.aiMarkers.length > 0;
        return {
          index: img.index,
          fileName: img.name,
          isRealPhoto: !flagged,
          authenticityLabel: flagged ? 'AI_GENERATED' : 'REAL_PHOTO',
          authenticityConfidence: flagged ? 5 : 85,
          matchesClaimedDevice: false,
          detectedSubject: flagged ? 'AI-generated asset metadata detected' : cleanCategory,
          visualForensics: flagged
            ? [`Metadata signature detected: ${img.aiMarkers.join(', ')}`]
            : ['Pending replacement of flagged image(s)'],
          aiMetadataFlags: img.aiMarkers,
          cameraExifDetected: img.cameraExif.length > 0,
          verdictReason: flagged
            ? `Embedded AI-generator metadata detected (${img.aiMarkers.join(', ')}).`
            : 'Re-scan after removing AI-generated image(s).',
        };
      });
      const firstFlagged = aiTaggedImages[0];
      const reason = `Photo #${firstFlagged.index + 1} (${firstFlagged.name}) contains embedded AI-generator metadata (${firstFlagged.aiMarkers.join(', ')}). Only genuine camera photographs can be donated.`;
      return res.json({
        approved: false,
        allPhotosReal: false,
        matchesClaimedDevice: false,
        detectedCategory: cleanCategory,
        detectedDevice: cleanDeviceName,
        authenticityScore: 5,
        matchScore: 0,
        summary: reason,
        rejectionReason: reason,
        forensicHighlights: [
          `Forensic header scan detected: ${firstFlagged.aiMarkers.join(', ')}`,
          'Upload unedited camera photos taken directly of your physical device.',
        ],
        perImage,
        model: 'binary-forensic-guard',
        verifiedAt: new Date().toISOString(),
      });
    }

    const apiKey = getConfiguredApiKey();
    if (!apiKey) {
      return res.status(503).json({
        error: 'Gemini API key is not configured on the server.',
        hint: 'Add a valid GEMINI_API_KEY in server/.env to enable AI image verification.',
      });
    }

    const metadataSummary = parsedImages.map((img) => ({
      imageIndex: img.index,
      fileName: img.name,
      dimensions: img.width && img.height ? `${img.width}x${img.height}` : 'unknown',
      originalSizeKB: img.sizeKB,
      cameraExifMarkers: img.cameraExif,
      aiGeneratorMetadataMarkers: img.aiMarkers,
      softwareTags: img.softwareTags,
    }));

    const analysisPrompt = [
      'Inspect the following donor submission and ALL attached photos strictly.',
      `Declared Device Name / Model: ${cleanDeviceName}`,
      `Declared Category: ${cleanCategory}`,
      condition ? `Declared Condition: ${String(condition).trim()}` : null,
      description ? `Donor Description: ${String(description).trim().slice(0, 400)}` : null,
      `Total Photos Attached: ${parsedImages.length}`,
      `Binary Metadata Forensics per Image:\n${JSON.stringify(metadataSummary, null, 2)}`,
      'Examine each image in order (index 0 through index ' +
        (parsedImages.length - 1) +
        ') and return the structured JSON verification verdict.',
    ]
      .filter(Boolean)
      .join('\n\n');

    const parts = [{ text: analysisPrompt }];
    parsedImages.forEach((img) => {
      parts.push({
        text: `--- Image index ${img.index} (${img.name}) ---`,
      });
      parts.push({ inlineData: img.inline });
    });

    const { reply, modelName } = await generateWithFallback({
      apiKey,
      preferredModel: process.env.GEMINI_VISION_MODEL || 'gemini-flash-lite-latest',
      systemInstruction: DONATION_IMAGE_FORENSIC_INSTRUCTION,
      generationConfig: {
        responseMimeType: 'application/json',
        responseSchema: DONATION_IMAGE_FORENSIC_SCHEMA,
        temperature: 0.1,
      },
      contents: [{ role: 'user', parts }],
    });

    let aiResult;
    try {
      aiResult = parseStructuredJson(reply);
    } catch (parseErr) {
      console.error('[AI Verify Parse Error]:', reply);
      return res.status(502).json({
        error: 'AI verification returned an unreadable response. Please retry scanning.',
        details: parseErr.message,
      });
    }

    return res.json(
      normalizeForensicVerdict({
        aiResult,
        parsedImages,
        cleanDeviceName,
        cleanCategory,
        modelName,
      })
    );
  } catch (error) {
    console.error('[AI Donation Image Verify Error]:', error);
    if (isRateLimitError(error)) {
      return res.status(429).json({
        error: 'Gemini API rate limit reached while scanning images (429).',
        hint: 'Please wait a few seconds and retry scanning.',
      });
    }
    const statusCode = error?.status || 500;
    return res.status(statusCode).json({
      error:
        statusCode === 503
          ? 'AI Vision scanners are temporarily busy (high demand).'
          : 'High-end AI image verification failed.',
      hint:
        statusCode === 503
          ? 'Please wait a few seconds and click Verify Photos again.'
          : undefined,
      details: error.message,
    });
  }
});

router.normalizeForensicVerdict = normalizeForensicVerdict;

module.exports = router;

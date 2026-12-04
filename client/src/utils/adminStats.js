import {
  getAllDonations,
  getAllOrders,
  getAllRefurbishLogs,
  getAllUsers,
  getMarketplaceItems,
  toMillis,
} from '../firebase/firestoreHelpers';

export const CATEGORY_WEIGHTS_KG = {
  Laptop: 2.5,
  Desktop: 8.0,
  Monitor: 5.0,
  Smartphone: 0.2,
  Tablet: 0.5,
  Peripherals: 0.8,
  Other: 1.0,
};

export const TIME_RANGES = [
  { id: '7D', label: '7D', days: 7 },
  { id: '30D', label: '30D', days: 30 },
  { id: '90D', label: '90D', days: 90 },
  { id: 'ALL', label: 'All Time', days: null },
];

const PIPELINE_META = [
  { key: 'pending', stage: 'Pending', fill: '#F59E0B' },
  { key: 'accepted', stage: 'Accepted', fill: '#0EA5E9' },
  { key: 'picked_up', stage: 'Picked Up', fill: '#6366F1' },
  { key: 'refurbished', stage: 'Refurbished', fill: '#10B981' },
  { key: 'recycled', stage: 'Recycled', fill: '#14B8A6' },
];

const STALLED_THRESHOLD_MS = 48 * 60 * 60 * 1000;

/**
 * Normalize a device category name and return its estimated weight in kg.
 */
export function getCategoryWeightKg(category) {
  const raw = String(category || 'Other').trim().toLowerCase();
  const matched = Object.keys(CATEGORY_WEIGHTS_KG).find(
    (k) => k.toLowerCase() === raw
  );
  return matched ? CATEGORY_WEIGHTS_KG[matched] : CATEGORY_WEIGHTS_KG.Other;
}

function getNormalizedCategoryName(category) {
  const raw = String(category || 'Other').trim().toLowerCase();
  const matched = Object.keys(CATEGORY_WEIGHTS_KG).find(
    (k) => k.toLowerCase() === raw
  );
  return matched || 'Other';
}

function getCutoffMs(range, nowMs) {
  const found = TIME_RANGES.find((r) => r.id === range);
  if (!found || found.days === null) return null;
  return nowMs - found.days * 24 * 60 * 60 * 1000;
}

function filterByRange(records, getTs, cutoffMs) {
  if (cutoffMs === null) return records;
  return records.filter((item) => {
    const ms = toMillis(getTs(item));
    return ms > 0 && ms >= cutoffMs;
  });
}

function getBucketInfo(ms, useWeekly) {
  const d = new Date(ms);
  if (useWeekly) {
    // Anchor bucket to Monday of that week
    const day = d.getDay();
    const diffToMon = (day + 6) % 7;
    const monday = new Date(d.getFullYear(), d.getMonth(), d.getDate() - diffToMon);
    const sortKey = monday.getTime();
    const label = monday.toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
    });
    return { sortKey, label };
  }

  const startOfDay = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  return {
    sortKey: startOfDay.getTime(),
    label: startOfDay.toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
    }),
  };
}

function computeAverageHours(durationsMs) {
  if (durationsMs.length === 0) return null;
  const totalMs = durationsMs.reduce((acc, v) => acc + v, 0);
  return Number((totalMs / durationsMs.length / (60 * 60 * 1000)).toFixed(1));
}

/**
 * Fetch all required collections from Firestore in parallel for Admin analytics.
 */
export async function fetchAdminAnalyticsSource() {
  const [users, donations, refurbishLogs, marketplaceItems, orders] =
    await Promise.all([
      getAllUsers(),
      getAllDonations(),
      getAllRefurbishLogs(),
      getMarketplaceItems(),
      getAllOrders(),
    ]);

  return {
    users,
    donations,
    refurbishLogs,
    marketplaceItems,
    orders,
  };
}

/**
 * Compute KPIs, operational metrics, and Recharts-ready datasets for the given range.
 */
export function computeAdminStats(source, range = '30D', nowMs = Date.now()) {
  const {
    users = [],
    donations = [],
    refurbishLogs = [],
    marketplaceItems = [],
    orders = [],
  } = source || {};

  const cutoffMs = getCutoffMs(range, nowMs);

  const filteredDonations = filterByRange(
    donations,
    (d) => d.createdAt,
    cutoffMs
  );
  const filteredItems = filterByRange(
    marketplaceItems,
    (i) => i.createdAt,
    cutoffMs
  );
  const filteredOrders = filterByRange(orders, (o) => o.createdAt, cutoffMs);
  const filteredLogs = filterByRange(
    refurbishLogs,
    (l) => l.updatedAt || l.createdAt,
    cutoffMs
  );

  // Lookup maps for enriching logs, orders, and NGO labels
  const userMap = new Map(users.map((u) => [u.uid, u]));
  const donationMap = new Map(donations.map((d) => [d.donationId, d]));

  // 1. Core Pipeline Counts
  const statusCounts = {
    pending: 0,
    accepted: 0,
    picked_up: 0,
    refurbished: 0,
    recycled: 0,
  };

  let stalledPickupsCount = 0;
  let divertedKg = 0;
  const pickupDurationsMs = [];
  const refurbishDurationsMs = [];
  const categoryMap = new Map();
  const ongoingDonations = [];

  for (const don of filteredDonations) {
    const status = String(don.status || 'pending').toLowerCase();
    if (status in statusCounts) {
      statusCounts[status] += 1;
    }

    const createdMs = toMillis(don.createdAt);
    const acceptedMs = toMillis(don.acceptedAt);
    const updatedMs = toMillis(don.updatedAt);

    if (createdMs > 0 && acceptedMs >= createdMs) {
      pickupDurationsMs.push(acceptedMs - createdMs);
    }

    const refurbStartMs = acceptedMs || createdMs;
    if (status === 'refurbished' && refurbStartMs > 0 && updatedMs >= refurbStartMs) {
      refurbishDurationsMs.push(updatedMs - refurbStartMs);
    }

    const ageHours =
      createdMs > 0 ? Math.max(0, Math.round((nowMs - createdMs) / (60 * 60 * 1000))) : 0;
    const isStalled =
      status === 'pending' && createdMs > 0 && nowMs - createdMs > STALLED_THRESHOLD_MS;

    if (isStalled) {
      stalledPickupsCount += 1;
    }

    if (status === 'pending' || status === 'accepted' || status === 'picked_up') {
      ongoingDonations.push({
        ...don,
        ageHours,
        isStalled,
      });
    }

    const catName = getNormalizedCategoryName(don.category);
    const weight = getCategoryWeightKg(don.category);
    divertedKg += weight;

    const existingCat = categoryMap.get(catName) || {
      name: catName,
      count: 0,
      weightKg: 0,
    };
    existingCat.count += 1;
    existingCat.weightKg = Number((existingCat.weightKg + weight).toFixed(1));
    categoryMap.set(catName, existingCat);
  }

  // Sort ongoing donations: stalled first, then newest
  ongoingDonations.sort((a, b) => {
    if (a.isStalled !== b.isStalled) return a.isStalled ? -1 : 1;
    return toMillis(b.createdAt) - toMillis(a.createdAt);
  });

  const totalDonations = filteredDonations.length;
  const activeCount =
    statusCounts.pending + statusCounts.accepted + statusCounts.picked_up;
  const completedCount = statusCounts.refurbished + statusCounts.recycled;

  // 2. Circular Impact
  const circularDiversionRate =
    completedCount > 0
      ? Number(((statusCounts.refurbished / completedCount) * 100).toFixed(1))
      : 0;
  const roundedDivertedKg = Number(divertedKg.toFixed(1));
  const co2SavedKg = Number((roundedDivertedKg * 1.8).toFixed(1));

  // 3. Marketplace & Financial Calculations
  const totalRevenue = filteredOrders.reduce(
    (sum, o) => sum + Number(o.amount || 0),
    0
  );
  const totalOrders = filteredOrders.length;
  const avgOrderValue =
    totalOrders > 0 ? Math.round(totalRevenue / totalOrders) : 0;
  const totalListedItems = filteredItems.length;
  const soldItems = filteredItems.filter((i) => Boolean(i.isSold)).length;
  const sellThroughRate =
    totalListedItems > 0
      ? Number(((soldItems / totalListedItems) * 100).toFixed(1))
      : 0;

  // 4. Operational Efficiency (NGO Network)
  const ngos = users.filter((u) => u.role === 'ngo');
  const verifiedNgos = ngos.filter((n) => Boolean(n.isVerified));
  const pendingNgos = ngos.filter((n) => !n.isVerified);

  const ngoStatsMap = new Map();
  for (const ngo of verifiedNgos) {
    ngoStatsMap.set(ngo.uid, {
      uid: ngo.uid,
      name: ngo.name || 'Verified NGO',
      pickupsHandled: 0,
      refurbished: 0,
      recycled: 0,
    });
  }

  for (const don of filteredDonations) {
    if (!don.assignedNgoId) continue;
    const entry = ngoStatsMap.get(don.assignedNgoId) || {
      uid: don.assignedNgoId,
      name:
        don.assignedNgoName ||
        userMap.get(don.assignedNgoId)?.name ||
        'Partner NGO',
      pickupsHandled: 0,
      refurbished: 0,
      recycled: 0,
    };
    entry.pickupsHandled += 1;
    if (don.status === 'refurbished') entry.refurbished += 1;
    if (don.status === 'recycled') entry.recycled += 1;
    ngoStatsMap.set(don.assignedNgoId, entry);
  }

  const ngoLeaderboard = Array.from(ngoStatsMap.values())
    .sort((a, b) => {
      if (b.pickupsHandled !== a.pickupsHandled) {
        return b.pickupsHandled - a.pickupsHandled;
      }
      return b.refurbished - a.refurbished;
    })
    .slice(0, 8);

  // 5. Chart-Ready Datasets
  const useWeekly = range === '90D' || range === 'ALL';
  const bucketMap = new Map();

  const ensureBucket = (ms) => {
    if (!ms) return null;
    const { sortKey, label } = getBucketInfo(ms, useWeekly);
    if (!bucketMap.has(sortKey)) {
      bucketMap.set(sortKey, {
        sortKey,
        date: label,
        donations: 0,
        refurbished: 0,
        orders: 0,
      });
    }
    return bucketMap.get(sortKey);
  };

  for (const don of filteredDonations) {
    const b = ensureBucket(toMillis(don.createdAt));
    if (b) b.donations += 1;

    if (don.status === 'refurbished') {
      const refBucket = ensureBucket(
        toMillis(don.updatedAt) || toMillis(don.createdAt)
      );
      if (refBucket) refBucket.refurbished += 1;
    }
  }

  for (const ord of filteredOrders) {
    const b = ensureBucket(toMillis(ord.createdAt));
    if (b) b.orders += 1;
  }

  const trendSeries = Array.from(bucketMap.values())
    .sort((a, b) => a.sortKey - b.sortKey)
    .map(({ date, donations: dCount, refurbished: rCount, orders: oCount }) => ({
      date,
      donations: dCount,
      refurbished: rCount,
      orders: oCount,
    }));

  const categoryDistribution = Array.from(categoryMap.values())
    .map((c) => ({
      ...c,
      percent:
        totalDonations > 0
          ? Number(((c.count / totalDonations) * 100).toFixed(1))
          : 0,
    }))
    .sort((a, b) => b.count - a.count);

  const pipelineStages = PIPELINE_META.map((m) => ({
    key: m.key,
    stage: m.stage,
    count: statusCounts[m.key] || 0,
    fill: m.fill,
  }));

  // 6. Review Lists (Refurbishment Audits & Recent Orders)
  const recentRefurbishAudits = filteredLogs.slice(0, 20).map((log) => {
    const linkedDonation = donationMap.get(log.donationId);
    const linkedNgo = userMap.get(log.ngoId);
    return {
      ...log,
      deviceName: linkedDonation?.deviceName || log.donationId || 'Device',
      ngoName:
        linkedNgo?.name ||
        linkedDonation?.assignedNgoName ||
        'Verified NGO',
    };
  });

  const recentOrders = filteredOrders.slice(0, 20).map((ord) => ({
    ...ord,
    customerName: userMap.get(ord.customerId)?.name || 'Customer',
    ngoName: userMap.get(ord.ngoId)?.name || 'Verified NGO',
  }));

  return {
    range,
    pipeline: {
      totalDonations,
      activeCount,
      completedCount,
      stalledPickups: stalledPickupsCount,
      ...statusCounts,
    },
    impact: {
      circularDiversionRate,
      divertedKg: roundedDivertedKg,
      co2SavedKg,
    },
    marketplace: {
      totalRevenue,
      totalOrders,
      avgOrderValue,
      totalListedItems,
      soldItems,
      sellThroughRate,
    },
    ngoNetwork: {
      totalNgos: ngos.length,
      verifiedNgos: verifiedNgos.length,
      pendingNgos: pendingNgos.length,
      avgPickupHours: computeAverageHours(pickupDurationsMs),
      avgRefurbishHours: computeAverageHours(refurbishDurationsMs),
    },
    charts: {
      trendSeries,
      categoryDistribution,
      pipelineStages,
      ngoLeaderboard,
    },
    operations: {
      ongoingDonations,
      recentRefurbishAudits,
      recentOrders,
    },
  };
}

function escapeCsvCell(val) {
  const str = String(val ?? '');
  if (/[",\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Generate a downloadable CSV report string summarizing computed Admin KPIs & breakdowns.
 */
export function buildAdminStatsCsv(stats) {
  const rows = [
    ['Section', 'Metric', 'Value'],
    ['Filter', 'Time Range', stats.range],
    ['Filter', 'Exported At', new Date().toISOString()],
    ['Pipeline', 'Total Donations', stats.pipeline.totalDonations],
    ['Pipeline', 'Ongoing Active Pickups', stats.pipeline.activeCount],
    ['Pipeline', 'Completed (Refurbished + Recycled)', stats.pipeline.completedCount],
    ['Pipeline', 'Pending (>48h Stalled)', stats.pipeline.stalledPickups],
    ['Pipeline', 'Pending', stats.pipeline.pending],
    ['Pipeline', 'Accepted', stats.pipeline.accepted],
    ['Pipeline', 'Picked Up', stats.pipeline.picked_up],
    ['Pipeline', 'Refurbished', stats.pipeline.refurbished],
    ['Pipeline', 'Recycled', stats.pipeline.recycled],
    ['Circular Impact', 'Circular Diversion Rate (%)', stats.impact.circularDiversionRate],
    ['Circular Impact', 'Estimated E-Waste Diverted (kg)', stats.impact.divertedKg],
    ['Circular Impact', 'Estimated CO2 Saved (kg)', stats.impact.co2SavedKg],
    ['Marketplace', 'Total Reuse Revenue (INR)', stats.marketplace.totalRevenue],
    ['Marketplace', 'Total Orders', stats.marketplace.totalOrders],
    ['Marketplace', 'Average Order Value (INR)', stats.marketplace.avgOrderValue],
    ['Marketplace', 'Listed Items', stats.marketplace.totalListedItems],
    ['Marketplace', 'Sold Items', stats.marketplace.soldItems],
    ['Marketplace', 'Sell-Through Rate (%)', stats.marketplace.sellThroughRate],
    ['NGO Network', 'Total NGOs', stats.ngoNetwork.totalNgos],
    ['NGO Network', 'Verified NGOs', stats.ngoNetwork.verifiedNgos],
    ['NGO Network', 'Pending Verifications', stats.ngoNetwork.pendingNgos],
    [
      'NGO Network',
      'Avg Pickup Turnaround (hrs)',
      stats.ngoNetwork.avgPickupHours ?? 'N/A',
    ],
    [
      'NGO Network',
      'Avg Refurbish Turnaround (hrs)',
      stats.ngoNetwork.avgRefurbishHours ?? 'N/A',
    ],
  ];

  if (stats.charts.categoryDistribution.length > 0) {
    rows.push([]);
    rows.push(['Category Breakdown', 'Count', 'Weight (kg)']);
    for (const c of stats.charts.categoryDistribution) {
      rows.push([c.name, c.count, c.weightKg]);
    }
  }

  if (stats.charts.ngoLeaderboard.length > 0) {
    rows.push([]);
    rows.push(['NGO Leaderboard', 'Pickups Claimed', 'Refurbished']);
    for (const n of stats.charts.ngoLeaderboard) {
      rows.push([n.name, n.pickupsHandled, n.refurbished]);
    }
  }

  return rows.map((row) => row.map(escapeCsvCell).join(',')).join('\n');
}

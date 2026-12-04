const dotenv = require('dotenv');
const path = require('path');

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const { admin, db, isAdminInitialized } = require('../config/firebaseAdmin');

if (!isAdminInitialized || !db) {
  console.error(
    '\n[Seed Error] Firebase Admin is not initialized.\n' +
      '1. Download your Private Key JSON from Firebase Console -> Project Settings -> Service Accounts\n' +
      '   (Service Account: firebase-adminsdk-fbsvc@ecoloop-c02b8.iam.gserviceaccount.com)\n' +
      '2. Save it as: g:\\EcoLoop\\server\\serviceAccountKey.json\n' +
      '3. Copy server/.env.example to server/.env\n' +
      '4. Re-run: npm run seed\n'
  );
  process.exit(1);
}

const FieldValue = admin.firestore.FieldValue;

const DEMO_USERS = [
  {
    uid: 'ecoloop_admin_viraj',
    name: 'Viraj Tambolkar (Admin)',
    email: 'tambolkarviraj3106@gmail.com',
    password: 'Admin@123',
    role: 'admin',
    phone: '+91 98000 00000',
    address: 'EcoLoop Admin HQ',
    isVerified: true,
  },
  {
    uid: 'ecoloop_donor_01',
    name: 'Aarav Mehta',
    email: 'donor@ecoloop.demo',
    password: 'EcoLoop@123',
    role: 'donor',
    phone: '+91 98000 00002',
    address: '42 Green Park, Kothrud, Pune 411038',
    isVerified: true,
  },
  {
    uid: 'ecoloop_ngo_verified_01',
    name: 'ReTech Care Foundation',
    email: 'ngo.verified@ecoloop.demo',
    password: 'EcoLoop@123',
    role: 'ngo',
    phone: '+91 98000 00003',
    address: 'Plot 14, MIDC Tech Workshop, Pimpri, Pune 411018',
    isVerified: true,
  },
  {
    uid: 'ecoloop_ngo_pending_01',
    name: 'SparkCycle Youth NGO',
    email: 'ngo.pending@ecoloop.demo',
    password: 'EcoLoop@123',
    role: 'ngo',
    phone: '+91 98000 00004',
    address: '19 Shivaji Nagar, Pune 411005',
    isVerified: false,
  },
  {
    uid: 'ecoloop_customer_01',
    name: 'Priya Nair',
    email: 'customer@ecoloop.demo',
    password: 'EcoLoop@123',
    role: 'customer',
    phone: '+91 98000 00005',
    address: 'B-204 Tech Hostel, Viman Nagar, Pune 411014',
    isVerified: true,
  },
];

const DEMO_DONATIONS = [
  {
    donationId: 'don_thinkpad_t480',
    donorId: 'ecoloop_donor_01',
    donorName: 'Aarav Mehta',
    deviceName: 'Lenovo ThinkPad T480 (i5 8th Gen)',
    category: 'Laptop',
    condition: 'Needs Repair / Battery Issue',
    description: '8GB RAM, 14-inch screen intact, battery holds 20 mins, SSD removed before donation.',
    imageUrl: '',
    pickupAddress: '42 Green Park, Kothrud, Pune 411038',
    pickupLocation: {
      lat: 18.5074,
      lng: 73.8077,
      formattedAddress: '42 Green Park, Kothrud, Pune 411038',
    },
    ngoLiveLocation: null,
    assignedNgoId: 'ecoloop_ngo_verified_01',
    assignedNgoName: 'ReTech Care Foundation',
    status: 'refurbished',
  },
  {
    donationId: 'don_dell_monitor_24',
    donorId: 'ecoloop_donor_01',
    donorName: 'Aarav Mehta',
    deviceName: 'Dell UltraSharp 24" IPS Monitor',
    category: 'Monitor',
    condition: 'Working - Minor Wear',
    description: 'Clean 1080p IPS panel, HDMI & DisplayPort working, slight stand scuff.',
    imageUrl: '',
    pickupAddress: 'Baner Road, Near Balewadi High Street, Pune 411045',
    pickupLocation: {
      lat: 18.559,
      lng: 73.7868,
      formattedAddress: 'Baner Road, Near Balewadi High Street, Pune 411045',
    },
    ngoLiveLocation: null,
    assignedNgoId: 'ecoloop_ngo_verified_01',
    assignedNgoName: 'ReTech Care Foundation',
    status: 'refurbished',
  },
  {
    donationId: 'don_pixel_5a',
    donorId: 'ecoloop_donor_01',
    donorName: 'Aarav Mehta',
    deviceName: 'Google Pixel 5a 5G',
    category: 'Smartphone',
    condition: 'Broken Screen / Cosmetic Damage',
    description: 'Powers on and charges via USB-C, OLED display cracked on bottom corner.',
    imageUrl: '',
    pickupAddress: 'FC Road, Shivajinagar, Pune 411004',
    pickupLocation: {
      lat: 18.5284,
      lng: 73.8414,
      formattedAddress: 'FC Road, Shivajinagar, Pune 411004',
    },
    ngoLiveLocation: null,
    assignedNgoId: null,
    status: 'pending',
  },
  {
    donationId: 'don_hp_printer_old',
    donorId: 'ecoloop_donor_01',
    donorName: 'Aarav Mehta',
    deviceName: 'HP DeskJet 2131 (2015)',
    category: 'Peripherals',
    condition: 'Parts Only / Non-Functional',
    description: 'Paper feed rollers broken and mainboard unresponsive.',
    imageUrl: '',
    pickupAddress: 'Viman Nagar, Near Phoenix Marketcity, Pune 411014',
    pickupLocation: {
      lat: 18.5679,
      lng: 73.9143,
      formattedAddress: 'Viman Nagar, Near Phoenix Marketcity, Pune 411014',
    },
    ngoLiveLocation: null,
    assignedNgoId: 'ecoloop_ngo_verified_01',
    assignedNgoName: 'ReTech Care Foundation',
    status: 'recycled',
  },
];

const DEMO_REFURBISH_LOGS = [
  {
    logId: 'log_t480_01',
    donationId: 'don_thinkpad_t480',
    ngoId: 'ecoloop_ngo_verified_01',
    partsReplaced: '256GB NVMe SSD, 48Wh OEM Battery, Arctic MX-4 Thermal Paste',
    repairNotes: 'Installed fresh 256GB NVMe SSD and Ubuntu/Windows dual-ready image. Replaced internal & external battery cells, cleaned heatsink fan, and passed 4-hour MemTest86 & CPU stress test.',
  },
  {
    logId: 'log_dell_01',
    donationId: 'don_dell_monitor_24',
    ngoId: 'ecoloop_ngo_verified_01',
    partsReplaced: 'New Power Cable & HDMI 2.0 Cable',
    repairNotes: 'Calibrated brightness and sRGB uniformity, checked 0 dead pixels, inspected power board capacitors, and sanitized chassis.',
  },
];

const DEMO_MARKETPLACE_ITEMS = [
  {
    itemId: 'item_thinkpad_t480',
    donationId: 'don_thinkpad_t480',
    ngoId: 'ecoloop_ngo_verified_01',
    ngoName: 'ReTech Care Foundation',
    title: 'Lenovo ThinkPad T480 (Refurbished)',
    category: 'Laptop',
    specs: 'Intel Core i5-8350U, 8GB DDR4 RAM, 256GB NVMe SSD, 14" FHD Anti-Glare',
    price: 16500,
    repairSummary: 'New 256GB NVMe SSD + new 48Wh battery installed; CPU re-pasted and stress-tested for 4 hours.',
    imageUrl: '',
    isSold: false,
  },
  {
    itemId: 'item_dell_monitor_24',
    donationId: 'don_dell_monitor_24',
    ngoId: 'ecoloop_ngo_verified_01',
    ngoName: 'ReTech Care Foundation',
    title: 'Dell UltraSharp 24" FHD IPS Monitor',
    category: 'Monitor',
    specs: '24-inch 1920x1080 IPS, 60Hz, HDMI + DisplayPort + USB Hub, Height-Adjustable Stand',
    price: 6200,
    repairSummary: 'Zero dead pixels verified, power board inspected, color calibrated, includes new HDMI & power cables.',
    imageUrl: '',
    isSold: true,
  },
];

const DEMO_ORDERS = [
  {
    orderId: 'ord_dell_01',
    itemId: 'item_dell_monitor_24',
    itemTitle: 'Dell UltraSharp 24" FHD IPS Monitor',
    customerId: 'ecoloop_customer_01',
    ngoId: 'ecoloop_ngo_verified_01',
    amount: 6200,
    deliveryAddress: 'B-204 Tech Hostel, Viman Nagar, Pune 411014',
    status: 'placed',
  },
];

async function ensureAuthUser(u) {
  try {
    const existing = await admin.auth().getUserByEmail(u.email);
    await admin.auth().updateUser(existing.uid, {
      password: u.password,
      emailVerified: true,
      displayName: u.name,
    });
    console.log(`  [Auth] Updated (emailVerified=true): ${u.email} (uid=${existing.uid})`);
    return existing.uid;
  } catch (err) {
    if (err.code === 'auth/user-not-found') {
      try {
        const created = await admin.auth().createUser({
          uid: u.uid,
          email: u.email,
          password: u.password,
          displayName: u.name,
          emailVerified: true,
        });
        console.log(`  [Auth] Created (emailVerified=true): ${u.email} (uid=${created.uid})`);
        return created.uid;
      } catch (createErr) {
        console.warn(`  [Auth] Could not create ${u.email}:`, createErr.message);
        return u.uid;
      }
    }
    console.warn(`  [Auth] Skipped ${u.email}:`, err.message);
    return u.uid;
  }
}

async function seed() {
  console.log('Starting EcoLoop Firestore seed...');

  // 1. Seed Users (Auth + Firestore)
  for (const user of DEMO_USERS) {
    const resolvedUid = await ensureAuthUser(user);
    const { password, ...profile } = user;
    await db
      .collection('users')
      .doc(resolvedUid)
      .set({ ...profile, uid: resolvedUid, createdAt: FieldValue.serverTimestamp() }, { merge: true });
  }
  console.log(`[Firestore] Seeded ${DEMO_USERS.length} users.`);

  // 2. Seed Donations
  for (const don of DEMO_DONATIONS) {
    await db
      .collection('donations')
      .doc(don.donationId)
      .set({ ...don, createdAt: FieldValue.serverTimestamp() }, { merge: true });
  }
  console.log(`[Firestore] Seeded ${DEMO_DONATIONS.length} donations.`);

  // 3. Seed Refurbish Logs
  for (const log of DEMO_REFURBISH_LOGS) {
    await db
      .collection('refurbish_logs')
      .doc(log.logId)
      .set({ ...log, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  }
  console.log(`[Firestore] Seeded ${DEMO_REFURBISH_LOGS.length} refurbish_logs.`);

  // 4. Seed Marketplace Items
  for (const item of DEMO_MARKETPLACE_ITEMS) {
    await db
      .collection('marketplace_items')
      .doc(item.itemId)
      .set({ ...item, createdAt: FieldValue.serverTimestamp() }, { merge: true });
  }
  console.log(`[Firestore] Seeded ${DEMO_MARKETPLACE_ITEMS.length} marketplace_items.`);

  // 5. Seed Orders
  for (const ord of DEMO_ORDERS) {
    await db
      .collection('orders')
      .doc(ord.orderId)
      .set({ ...ord, createdAt: FieldValue.serverTimestamp() }, { merge: true });
  }
  console.log(`[Firestore] Seeded ${DEMO_ORDERS.length} orders.`);

  console.log('\nEcoLoop database seeded successfully!');
  process.exit(0);
}

seed().catch((err) => {
  console.error('[Seed Failed]:', err);
  process.exit(1);
});

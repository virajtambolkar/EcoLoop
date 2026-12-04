const crypto = require('crypto');
const express = require('express');
const { admin, db, isAdminInitialized } = require('../config/firebaseAdmin');

const router = express.Router();

const SELF_REGISTRABLE_ROLES = new Set(['donor', 'ngo', 'customer']);
const ALL_PORTAL_ROLES = new Set(['donor', 'ngo', 'customer', 'admin']);
const ROLE_LABELS = {
  donor: 'Donor',
  ngo: 'NGO Partner',
  customer: 'Buyer',
  admin: 'Admin',
};

function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

function hashEmail(email) {
  return crypto
    .createHash('sha256')
    .update(normalizeEmail(email))
    .digest('hex')
    .slice(0, 24);
}

function roleAccountKey(email, role) {
  return `${role}__${hashEmail(email)}`;
}

function roleScopedUid(email, role) {
  return `ecoloop_${role}_${hashEmail(email).slice(0, 20)}`;
}

function hashSecret(plain) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(plain), salt, 64).toString('hex');
  return { salt, hash };
}

function verifySecret(plain, salt, expectedHex) {
  if (!plain || !salt || !expectedHex) return false;
  const derived = crypto.scryptSync(String(plain), String(salt), 64);
  const expected = Buffer.from(String(expectedHex), 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

async function authenticateBearer(req, { requireVerifiedEmail = false } = {}) {
  if (!isAdminInitialized || !db) {
    const err = new Error('Firebase Admin SDK is not initialized on the server.');
    err.status = 503;
    throw err;
  }

  const authHeader = req.headers.authorization || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    const err = new Error('Missing Authorization Bearer token.');
    err.status = 401;
    throw err;
  }

  let decoded;
  try {
    decoded = await admin.auth().verifyIdToken(match[1]);
  } catch (verifyErr) {
    const err = new Error('Invalid or expired authentication token.');
    err.status = 401;
    err.details = verifyErr.message;
    throw err;
  }

  const isVerifiedSession = Boolean(
    decoded.email_verified || decoded.ecoloopVerified === true
  );
  if (requireVerifiedEmail && !isVerifiedSession) {
    const err = new Error(
      'Your email address must be verified before completing this action.'
    );
    err.status = 403;
    err.code = 'auth/email-not-verified';
    throw err;
  }

  return decoded;
}

function sanitizeLocation(rawLoc, fallbackAddress = '') {
  if (
    !rawLoc ||
    typeof rawLoc !== 'object' ||
    rawLoc.lat === null ||
    rawLoc.lat === undefined ||
    rawLoc.lat === '' ||
    rawLoc.lng === null ||
    rawLoc.lng === undefined ||
    rawLoc.lng === ''
  ) {
    return null;
  }
  const lat = Number(rawLoc.lat);
  const lng = Number(rawLoc.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return {
    lat,
    lng,
    formattedAddress: String(
      rawLoc.formattedAddress || rawLoc.label || fallbackAddress || ''
    ).trim(),
  };
}

async function ensureAuthUidExists(uid, displayName) {
  try {
    await admin.auth().getUser(uid);
  } catch (err) {
    if (err?.code === 'auth/user-not-found') {
      await admin.auth().createUser({
        uid,
        displayName: displayName || 'EcoLoop User',
      });
    } else {
      throw err;
    }
  }
}

async function resolveCanonicalPrimaryRole(primaryUser, pData = null) {
  const email = normalizeEmail(primaryUser?.email);
  let data = pData;
  if (!data && primaryUser?.uid) {
    const snap = await db.collection('users').doc(primaryUser.uid).get();
    data = snap.exists ? snap.data() : null;
  }
  if (data) {
    if (Array.isArray(data.roles) && data.roles.length > 0) {
      if (data.roles.includes('donor')) return 'donor';
      if (ALL_PORTAL_ROLES.has(data.roles[0])) return data.roles[0];
    }
    if (ALL_PORTAL_ROLES.has(data.role)) {
      return data.role;
    }
  }
  if (email) {
    const existing = await db
      .collection('role_accounts')
      .where('email', '==', email)
      .get();
    const ownerDoc = existing.docs.find(
      (d) =>
        d.data().uid === primaryUser.uid &&
        d.data().isPrimaryAuthEmailOwner === true
    );
    if (ownerDoc && ALL_PORTAL_ROLES.has(ownerDoc.data().role)) {
      return ownerDoc.data().role;
    }
  }
  return null;
}

async function migrateSecondaryRoleArtifacts(role, fromUid, toUid) {
  if (!fromUid || !toUid || fromUid === toUid) return;
  if (role === 'customer') {
    const ordersSnap = await db
      .collection('orders')
      .where('customerId', '==', fromUid)
      .get();
    for (const docSnap of ordersSnap.docs) {
      await docSnap.ref.update({
        customerId: toUid,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });
    }
  } else if (role === 'ngo') {
    const mktSnap = await db
      .collection('marketplace_items')
      .where('ngoId', '==', fromUid)
      .get();
    for (const docSnap of mktSnap.docs) {
      await docSnap.ref.update({ ngoId: toUid });
    }
    const donSnap = await db
      .collection('donations')
      .where('assignedNgoId', '==', fromUid)
      .get();
    for (const docSnap of donSnap.docs) {
      await docSnap.ref.update({ assignedNgoId: toUid });
    }
    const ngoOrdersSnap = await db
      .collection('orders')
      .where('ngoId', '==', fromUid)
      .get();
    for (const docSnap of ngoOrdersSnap.docs) {
      await docSnap.ref.update({ ngoId: toUid });
    }
  }
}

/**
 * Ensures any non-primary role NEVER shares the primary user's UID or `users/{uid}` document.
 * Self-heals legacy accounts that previously temporarily shared `primaryUser.uid`.
 */
async function ensureIsolatedRoleUidForAcct({ acctRef, acct, cleanEmail }) {
  const primaryUid = acct.primaryAuthUid || acct.uid;
  let primaryUser = null;
  try {
    primaryUser = await admin.auth().getUser(primaryUid);
  } catch {
    return acct;
  }

  const primarySnap = await db.collection('users').doc(primaryUid).get();
  const pData = primarySnap.exists ? primarySnap.data() : null;
  const canonicalPrimaryRole = await resolveCanonicalPrimaryRole(
    primaryUser,
    pData
  );

  if (acct.uid !== primaryUid) {
    // Secondary role already has its own UID; ensure its user doc carries only its role
    const secRef = db.collection('users').doc(acct.uid);
    const secSnap = await secRef.get();
    if (!secSnap.exists || secSnap.data().role !== acct.role) {
      const legacyMeta = pData?.roleProfiles?.[acct.role] || {};
      await secRef.set(
        {
          uid: acct.uid,
          name:
            legacyMeta.name ||
            pData?.name ||
            cleanEmail.split('@')[0] ||
            'EcoLoop User',
          email: cleanEmail,
          role: acct.role,
          phone: legacyMeta.phone ?? pData?.phone ?? '',
          address: legacyMeta.address ?? pData?.address ?? '',
          isVerified:
            acct.role === 'ngo'
              ? Boolean(legacyMeta.isVerified ?? pData?.isVerified)
              : true,
          isPrimaryAuthEmailOwner: false,
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
    }
    return acct;
  }

  // `acct.uid === primaryUid`: allowed ONLY if `acct.role === canonicalPrimaryRole`
  if (!canonicalPrimaryRole || acct.role === canonicalPrimaryRole) {
    if (pData && (Array.isArray(pData.roles) || pData.role !== acct.role)) {
      const restoredMeta = pData.roleProfiles?.[acct.role] || {};
      await db
        .collection('users')
        .doc(primaryUid)
        .update({
          role: acct.role,
          name: restoredMeta.name || pData.name || 'EcoLoop User',
          phone: restoredMeta.phone ?? pData.phone ?? '',
          address: restoredMeta.address ?? pData.address ?? '',
          isVerified:
            acct.role === 'ngo'
              ? Boolean(restoredMeta.isVerified ?? pData.isVerified)
              : true,
          roles: admin.firestore.FieldValue.delete(),
          roleProfiles: admin.firestore.FieldValue.delete(),
          pendingEmailVerificationRole: admin.firestore.FieldValue.delete(),
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
    }
    return acct;
  }

  // Non-primary role mistakenly pointed to `primaryUid` — move it to its own UID right now!
  const isolatedUid = roleScopedUid(cleanEmail, acct.role);
  const legacyMeta = pData?.roleProfiles?.[acct.role] || {};
  const isolatedName =
    legacyMeta.name ||
    pData?.name ||
    cleanEmail.split('@')[0] ||
    'EcoLoop User';

  await ensureAuthUidExists(isolatedUid, isolatedName);

  const isoRef = db.collection('users').doc(isolatedUid);
  const isoSnap = await isoRef.get();
  await isoRef.set(
    {
      uid: isolatedUid,
      name: isolatedName,
      email: cleanEmail,
      role: acct.role,
      phone: legacyMeta.phone ?? pData?.phone ?? '',
      address: legacyMeta.address ?? pData?.address ?? '',
      isVerified:
        acct.role === 'ngo'
          ? Boolean(legacyMeta.isVerified ?? pData?.isVerified)
          : true,
      isPrimaryAuthEmailOwner: false,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      ...(isoSnap.exists
        ? {}
        : { createdAt: admin.firestore.FieldValue.serverTimestamp() }),
    },
    { merge: true }
  );

  await migrateSecondaryRoleArtifacts(acct.role, primaryUid, isolatedUid);

  const updatedAcct = {
    ...acct,
    uid: isolatedUid,
    isPrimaryAuthEmailOwner: false,
  };
  await acctRef.update({
    uid: isolatedUid,
    isPrimaryAuthEmailOwner: false,
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  });

  if (pData) {
    const primaryMeta = pData.roleProfiles?.[canonicalPrimaryRole] || {};
    await db
      .collection('users')
      .doc(primaryUid)
      .update({
        role: canonicalPrimaryRole,
        name: primaryMeta.name || pData.name || 'EcoLoop User',
        phone: primaryMeta.phone ?? pData.phone ?? '',
        address: primaryMeta.address ?? pData.address ?? '',
        isVerified:
          canonicalPrimaryRole === 'ngo'
            ? Boolean(primaryMeta.isVerified ?? pData.isVerified)
            : true,
        roles: admin.firestore.FieldValue.delete(),
        roleProfiles: admin.firestore.FieldValue.delete(),
        pendingEmailVerificationRole: admin.firestore.FieldValue.delete(),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });
  }

  return updatedAcct;
}

/**
 * Ensures an existing single-role primary Auth account has a corresponding
 * `role_accounts` doc before we reset `primaryUser.emailVerified` to verify a second role.
 */
async function snapshotLegacyPrimaryAccount(primaryUser) {
  const email = normalizeEmail(primaryUser.email);
  if (!email) return null;

  const primarySnap = await db.collection('users').doc(primaryUser.uid).get();
  if (!primarySnap.exists) return null;

  const pData = primarySnap.data();
  const baseRole = await resolveCanonicalPrimaryRole(primaryUser, pData);
  if (!ALL_PORTAL_ROLES.has(baseRole)) return null;

  const key = roleAccountKey(email, baseRole);
  const acctRef = db.collection('role_accounts').doc(key);
  const acctSnap = await acctRef.get();
  if (!acctSnap.exists) {
    await acctRef.set({
      key,
      uid: primaryUser.uid,
      email,
      role: baseRole,
      emailVerified: Boolean(primaryUser.emailVerified),
      primaryAuthUid: primaryUser.uid,
      isPrimaryAuthEmailOwner: true,
      legacyFirebasePasswordFallback: true,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });
  }

  // Split any legacy sibling role saved in `pData.roles` onto its own UID cleanly
  if (Array.isArray(pData.roles)) {
    for (const extraRole of pData.roles) {
      if (!ALL_PORTAL_ROLES.has(extraRole) || extraRole === baseRole) continue;
      const extraKey = roleAccountKey(email, extraRole);
      const extraRef = db.collection('role_accounts').doc(extraKey);
      const extraSnap = await extraRef.get();
      if (!extraSnap.exists) {
        const extraUid = roleScopedUid(email, extraRole);
        const extraMeta = pData.roleProfiles?.[extraRole] || {};
        const extraName =
          extraMeta.name || pData.name || email.split('@')[0] || 'EcoLoop User';
        await ensureAuthUidExists(extraUid, extraName);
        await db
          .collection('users')
          .doc(extraUid)
          .set(
            {
              uid: extraUid,
              name: extraName,
              email,
              role: extraRole,
              phone: extraMeta.phone ?? pData.phone ?? '',
              address: extraMeta.address ?? pData.address ?? '',
              isVerified:
                extraRole === 'ngo'
                  ? Boolean(extraMeta.isVerified ?? pData.isVerified)
                  : true,
              isPrimaryAuthEmailOwner: false,
              updatedAt: admin.firestore.FieldValue.serverTimestamp(),
            },
            { merge: true }
          );
        await migrateSecondaryRoleArtifacts(extraRole, primaryUser.uid, extraUid);
        await extraRef.set({
          key: extraKey,
          uid: extraUid,
          email,
          role: extraRole,
          emailVerified: Boolean(extraMeta.isVerified ?? primaryUser.emailVerified),
          primaryAuthUid: primaryUser.uid,
          isPrimaryAuthEmailOwner: false,
          legacyFirebasePasswordFallback: true,
          createdAt: admin.firestore.FieldValue.serverTimestamp(),
        });
      } else {
        await ensureIsolatedRoleUidForAcct({
          acctRef: extraRef,
          acct: extraSnap.data(),
          cleanEmail: email,
        });
      }
    }
  }

  // Restore primary user doc role cleanly to `baseRole` if it held multi-role metadata
  if (Array.isArray(pData.roles) || pData.role !== baseRole || pData.roleProfiles) {
    const restoredMeta = pData.roleProfiles?.[baseRole] || {};
    await db
      .collection('users')
      .doc(primaryUser.uid)
      .update({
        role: baseRole,
        name: restoredMeta.name || pData.name || 'EcoLoop User',
        phone: restoredMeta.phone ?? pData.phone ?? '',
        address: restoredMeta.address ?? pData.address ?? '',
        isVerified:
          baseRole === 'ngo'
            ? Boolean(restoredMeta.isVerified ?? pData.isVerified)
            : true,
        roles: admin.firestore.FieldValue.delete(),
        roleProfiles: admin.firestore.FieldValue.delete(),
        pendingEmailVerificationRole: admin.firestore.FieldValue.delete(),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });
  }

  return baseRole;
}

async function mintRoleSessionToken(uid, role, email) {
  return admin.auth().createCustomToken(uid, {
    role,
    ecoloopVerified: true,
    userEmail: normalizeEmail(email),
  });
}

/**
 * POST /api/auth/register-role
 * Registers an independent credential (uid + salted scrypt passwordHash + separate Firestore profile)
 * for `(email, role)`, allowing the same email to have completely separate passwords for
 * Donor, NGO, Buyer, and Admin while enforcing real Firebase email verification.
 */
router.post('/register-role', async (req, res) => {
  try {
    if (!isAdminInitialized || !db) {
      return res.status(503).json({ error: 'Firebase Admin SDK is not initialized.' });
    }

    const {
      email,
      password,
      role,
      name = '',
      phone = '',
      address = '',
      primaryUidFromNewAuth = null,
    } = req.body || {};

    const cleanEmail = normalizeEmail(email);
    if (!cleanEmail) {
      return res.status(400).json({ error: 'Valid email address is required.' });
    }
    if (!password || String(password).length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters.' });
    }
    if (!ALL_PORTAL_ROLES.has(role)) {
      return res.status(400).json({ error: 'Invalid EcoLoop account category.' });
    }

    // If caller claims a brand-new primary Firebase Auth UID, verify Bearer token owns it
    let bearerDecoded = null;
    if (primaryUidFromNewAuth) {
      bearerDecoded = await authenticateBearer(req, { requireVerifiedEmail: false });
      if (bearerDecoded.uid !== primaryUidFromNewAuth) {
        return res.status(403).json({ error: 'Token UID mismatch.' });
      }
    }

    const key = roleAccountKey(cleanEmail, role);
    const acctRef = db.collection('role_accounts').doc(key);
    const existingAcctSnap = await acctRef.get();

    if (existingAcctSnap.exists && existingAcctSnap.data().emailVerified === true) {
      const roleLabel = ROLE_LABELS[role] || role;
      return res.status(409).json({
        error: `This email already has a verified ${roleLabel} account. Sign in under the ${roleLabel} tab.`,
        code: 'auth/role-already-registered',
        role,
      });
    }

    let primaryUser = null;
    try {
      primaryUser = await admin.auth().getUserByEmail(cleanEmail);
    } catch (err) {
      if (err?.code !== 'auth/user-not-found') throw err;
    }

    if (!primaryUser) {
      return res.status(400).json({
        error: 'Create the primary Firebase Auth user first before seeding.',
      });
    }

    const legacyPrimaryRole = await snapshotLegacyPrimaryAccount(primaryUser);
    if (
      !existingAcctSnap.exists &&
      legacyPrimaryRole === role &&
      primaryUser.emailVerified === true
    ) {
      const roleLabel = ROLE_LABELS[role] || role;
      return res.status(409).json({
        error: `This email already has a verified ${roleLabel} account. Sign in under the ${roleLabel} tab.`,
        code: 'auth/role-already-registered',
        role,
      });
    }

    const isPrimaryOwner = Boolean(
      primaryUidFromNewAuth === primaryUser.uid || legacyPrimaryRole === role
    );
    const targetUid = isPrimaryOwner
      ? primaryUser.uid
      : roleScopedUid(cleanEmail, role);

    const cleanName =
      String(name || '').trim() ||
      primaryUser.displayName ||
      cleanEmail.split('@')[0] ||
      'EcoLoop User';
    const cleanPhone = String(phone || '').trim();
    const cleanAddress = String(address || '').trim();

    if (!isPrimaryOwner) {
      await ensureAuthUidExists(targetUid, cleanName);
    }

    const { salt, hash } = hashSecret(password);
    const isNgo = role === 'ngo';
    const userDocRef = db.collection('users').doc(targetUid);
    const prevUserDocSnap = await userDocRef.get();

    await userDocRef.set(
      {
        uid: targetUid,
        name: cleanName,
        email: cleanEmail,
        role,
        phone: cleanPhone,
        address: cleanAddress,
        isVerified: isNgo ? false : true,
        isPrimaryAuthEmailOwner: isPrimaryOwner,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        ...(prevUserDocSnap.exists
          ? {}
          : { createdAt: admin.firestore.FieldValue.serverTimestamp() }),
      },
      { merge: true }
    );

    await acctRef.set({
      key,
      uid: targetUid,
      email: cleanEmail,
      role,
      passwordSalt: salt,
      passwordHash: hash,
      emailVerified: false,
      primaryAuthUid: primaryUser.uid,
      isPrimaryAuthEmailOwner: isPrimaryOwner,
      legacyFirebasePasswordFallback: false,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      ...(existingAcctSnap.exists
        ? {}
        : { createdAt: admin.firestore.FieldValue.serverTimestamp() }),
    });

    // Require fresh Firebase email verification for newly added/re-registered role
    let verifyPrimaryToken = null;
    if (!(primaryUidFromNewAuth && !primaryUser.emailVerified)) {
      await admin.auth().updateUser(primaryUser.uid, { emailVerified: false });
      verifyPrimaryToken = await admin.auth().createCustomToken(primaryUser.uid);
    }

    return res.json({
      ok: true,
      uid: targetUid,
      role,
      reregistered: !isPrimaryOwner,
      requiresEmailVerification: true,
      verifyPrimaryToken,
    });
  } catch (err) {
    console.error('[Auth Register Role Error]:', err);
    return res.status(err.status || 500).json({
      error: err.message || 'Could not register role account.',
      code: err.code || undefined,
    });
  }
});

/**
 * POST /api/auth/seed-role-account
 * Seeds `role_accounts/{role}__{hash}` for an authenticated legacy Firebase Auth user
 * after client-side password verification succeeded. Ensures non-primary roles move
 * onto their own isolated `uid` (`ecoloop_${role}_...`) so UIDs/passwords never mix.
 */
router.post('/seed-role-account', async (req, res) => {
  try {
    const decoded = await authenticateBearer(req, { requireVerifiedEmail: false });
    const { role, password } = req.body || {};
    if (!ALL_PORTAL_ROLES.has(role) || !password) {
      return res.status(400).json({ error: 'Valid role and password required.' });
    }
    if (decoded.role && decoded.role !== role) {
      return res.status(403).json({ error: 'Signed-in session does not match requested role.' });
    }

    const userSnap = await db.collection('users').doc(decoded.uid).get();
    if (!userSnap.exists) {
      return res.status(404).json({ error: 'Firestore user profile not found.' });
    }
    const uData = userSnap.data();
    const cleanEmail = normalizeEmail(uData.email || decoded.userEmail || decoded.email);
    if (!cleanEmail) {
      return res.status(400).json({ error: 'Account email missing.' });
    }

    let primaryUser = null;
    try {
      primaryUser = await admin.auth().getUserByEmail(cleanEmail);
    } catch {
      primaryUser = { uid: decoded.uid, email: cleanEmail, emailVerified: Boolean(decoded.email_verified) };
    }

    const canonicalPrimaryRole = await resolveCanonicalPrimaryRole(
      primaryUser,
      decoded.uid === primaryUser.uid ? uData : null
    );
    const isPrimaryOwner =
      decoded.uid === primaryUser.uid &&
      (!canonicalPrimaryRole || role === canonicalPrimaryRole);

    const targetUid = isPrimaryOwner
      ? primaryUser.uid
      : roleScopedUid(cleanEmail, role);

    const isVerifiedNow = Boolean(
      decoded.email_verified || decoded.ecoloopVerified === true || primaryUser.emailVerified
    );

    if (!isPrimaryOwner) {
      const legacyMeta = uData.roleProfiles?.[role] || {};
      const cleanName =
        legacyMeta.name ||
        uData.name ||
        cleanEmail.split('@')[0] ||
        'EcoLoop User';
      await ensureAuthUidExists(targetUid, cleanName);
      await db
        .collection('users')
        .doc(targetUid)
        .set(
          {
            uid: targetUid,
            name: cleanName,
            email: cleanEmail,
            role,
            phone: legacyMeta.phone ?? uData.phone ?? '',
            address: legacyMeta.address ?? uData.address ?? '',
            isVerified:
              role === 'ngo'
                ? Boolean(legacyMeta.isVerified ?? uData.isVerified)
                : true,
            isPrimaryAuthEmailOwner: false,
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
      if (decoded.uid === primaryUser.uid) {
        await migrateSecondaryRoleArtifacts(role, primaryUser.uid, targetUid);
      }
    }

    const key = roleAccountKey(cleanEmail, role);
    const { salt, hash } = hashSecret(password);
    await db
      .collection('role_accounts')
      .doc(key)
      .set(
        {
          key,
          uid: targetUid,
          email: cleanEmail,
          role,
          passwordSalt: salt,
          passwordHash: hash,
          emailVerified: isVerifiedNow,
          primaryAuthUid: primaryUser.uid,
          isPrimaryAuthEmailOwner: isPrimaryOwner,
          legacyFirebasePasswordFallback: false,
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        },
        { merge: true }
      );

    const targetSnap = await db.collection('users').doc(targetUid).get();
    const customToken =
      targetUid !== decoded.uid && isVerifiedNow
        ? await mintRoleSessionToken(targetUid, role, cleanEmail)
        : null;

    return res.json({
      ok: true,
      uid: targetUid,
      role,
      customToken,
      profile: targetSnap.exists ? { uid: targetSnap.id, ...targetSnap.data() } : null,
    });
  } catch (err) {
    console.error('[Auth Seed Role Account Error]:', err);
    return res.status(err.status || 500).json({
      error: err.message || 'Could not initialize role credential.',
    });
  }
});

/**
 * POST /api/auth/role-login
 * Authenticates `(email, password, expectedRole)` strictly against that role's isolated
 * credential hash without mixing passwords across Donor, NGO, Buyer, and Admin.
 */
router.post('/role-login', async (req, res) => {
  try {
    if (!isAdminInitialized || !db) {
      return res.status(503).json({ error: 'Firebase Admin SDK is not initialized.' });
    }

    const { email, password, expectedRole = null, portal = 'user' } = req.body || {};
    const cleanEmail = normalizeEmail(email);
    if (!cleanEmail || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    const effectiveRole =
      portal === 'admin' ? 'admin' : expectedRole;
    if (!ALL_PORTAL_ROLES.has(effectiveRole)) {
      return res.status(400).json({ error: 'Please select a valid login category.' });
    }

    const key = roleAccountKey(cleanEmail, effectiveRole);
    const acctRef = db.collection('role_accounts').doc(key);
    const acctSnap = await acctRef.get();

    if (acctSnap.exists) {
      const acct = await ensureIsolatedRoleUidForAcct({
        acctRef,
        acct: acctSnap.data(),
        cleanEmail,
      });

      if (portal === 'user' && acct.role === 'admin') {
        return res.status(403).json({
          error: 'Administrator accounts must sign in through the dedicated Admin Portal.',
          code: 'auth/admin-use-admin-portal',
        });
      }
      if (portal === 'admin' && acct.role !== 'admin') {
        return res.status(403).json({
          error: 'Access denied. This portal is restricted to EcoLoop Administrators.',
        });
      }

      if (acct.legacyFirebasePasswordFallback && !acct.passwordHash) {
        return res.json({
          ok: true,
          useFirebasePasswordAuth: true,
          roleUid: acct.uid,
          role: acct.role,
          requiresSeed: true,
        });
      }

      const validPassword = verifySecret(
        password,
        acct.passwordSalt,
        acct.passwordHash
      );
      if (!validPassword) {
        const label = ROLE_LABELS[effectiveRole] || effectiveRole;
        return res.status(401).json({
          error: `Invalid password for ${label}. Each account category keeps its own separate password.`,
          code: 'auth/wrong-password',
        });
      }

      let isVerifiedNow = Boolean(acct.emailVerified);
      if (!isVerifiedNow) {
        const primaryUid = acct.primaryAuthUid || acct.uid;
        const livePrimary = await admin.auth().getUser(primaryUid);
        if (livePrimary.emailVerified) {
          isVerifiedNow = true;
          await acctRef.update({
            emailVerified: true,
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          });
        } else {
          const verifyPrimaryToken = await admin
            .auth()
            .createCustomToken(primaryUid);
          return res.status(403).json({
            error:
              'Your email address is not verified yet for this role. Check your inbox and click the Firebase verification link before signing in.',
            code: 'auth/email-not-verified',
            verifyPrimaryToken,
          });
        }
      }

      const userSnap = await db.collection('users').doc(acct.uid).get();
      if (!userSnap.exists) {
        return res.status(404).json({
          error: 'No user profile found in Firestore for this role.',
        });
      }

      const customToken = await mintRoleSessionToken(
        acct.uid,
        acct.role,
        cleanEmail
      );
      return res.json({
        ok: true,
        customToken,
        profile: { uid: userSnap.id, ...userSnap.data(), role: acct.role },
      });
    }

    // No isolated `role_accounts/{effectiveRole}__{hash}` doc yet: inspect legacy Auth/Firestore
    let primaryUser = null;
    try {
      primaryUser = await admin.auth().getUserByEmail(cleanEmail);
    } catch (err) {
      if (err?.code === 'auth/user-not-found') {
        return res.status(401).json({
          error: 'No account found with this email and category.',
          code: 'auth/user-not-found',
        });
      }
      throw err;
    }

    const primarySnap = await db.collection('users').doc(primaryUser.uid).get();
    const pData = primarySnap.exists ? primarySnap.data() : null;
    const allRoleAcctsSnap = await db
      .collection('role_accounts')
      .where('email', '==', cleanEmail)
      .get();

    const existingOtherRoles = allRoleAcctsSnap.docs
      .map((d) => d.data().role)
      .filter((r) => r && r !== effectiveRole);

    if (pData?.role === 'admin' && portal === 'user') {
      return res.status(403).json({
        error: 'Administrator accounts must sign in through the dedicated Admin Portal.',
        code: 'auth/admin-use-admin-portal',
      });
    }

    // Check if primary account belongs natively to `effectiveRole` or legacy multi-role list
    if (pData) {
      await snapshotLegacyPrimaryAccount(primaryUser);
      const splitSnap = await acctRef.get();
      if (splitSnap.exists) {
        const splitAcct = splitSnap.data();
        return res.json({
          ok: true,
          useFirebasePasswordAuth: true,
          roleUid: splitAcct.uid,
          role: splitAcct.role,
          requiresSeed: true,
        });
      }
    }

    const primaryBaseRole = await resolveCanonicalPrimaryRole(primaryUser, pData);
    const actualRole = primaryBaseRole || existingOtherRoles[0] || null;
    if (actualRole && portal === 'admin' && actualRole !== 'admin') {
      return res.status(403).json({
        error: 'Access denied. This portal is restricted to EcoLoop Administrators.',
      });
    }

    if (actualRole) {
      const actualLabel = ROLE_LABELS[actualRole] || actualRole;
      const expectedLabel = ROLE_LABELS[effectiveRole] || effectiveRole;
      return res.status(403).json({
        error: `Category mismatch: This email is registered as ${actualLabel}, not ${expectedLabel}. Switch to the ${actualLabel} tab or register ${expectedLabel} with its own password.`,
        code: 'auth/role-mismatch',
        actualRole,
        expectedRole: effectiveRole,
      });
    }

    return res.status(404).json({
      error: 'No EcoLoop profile found for this email. Please register first.',
    });
  } catch (err) {
    console.error('[Auth Role Login Error]:', err);
    return res.status(err.status || 500).json({
      error: err.message || 'Sign-in failed.',
      code: err.code || undefined,
    });
  }
});

/**
 * POST /api/auth/resend-role-verification
 * Verifies role credentials and returns a short Firebase token so client can resend email verification.
 */
router.post('/resend-role-verification', async (req, res) => {
  try {
    if (!isAdminInitialized || !db) {
      return res.status(503).json({ error: 'Firebase Admin SDK is not initialized.' });
    }
    const { email, password, role } = req.body || {};
    const cleanEmail = normalizeEmail(email);
    if (!cleanEmail || !password || !ALL_PORTAL_ROLES.has(role)) {
      return res.status(400).json({ error: 'Email, password, and category are required.' });
    }

    const key = roleAccountKey(cleanEmail, role);
    const acctRef = db.collection('role_accounts').doc(key);
    const acctSnap = await acctRef.get();
    if (!acctSnap.exists) {
      return res.json({ useFirebasePasswordResend: true });
    }

    const acct = acctSnap.data();
    if (!acct.legacyFirebasePasswordFallback) {
      const okPw = verifySecret(password, acct.passwordSalt, acct.passwordHash);
      if (!okPw) {
        return res.status(401).json({ error: 'Invalid email or password for this role.' });
      }
    }

    const primaryUid = acct.primaryAuthUid || acct.uid;
    const livePrimary = await admin.auth().getUser(primaryUid);
    if (acct.emailVerified && livePrimary.emailVerified) {
      return res.json({ alreadyVerified: true });
    }
    if (livePrimary.emailVerified && !acct.emailVerified) {
      await acctRef.update({ emailVerified: true });
      return res.json({ alreadyVerified: true });
    }

    const verifyPrimaryToken = await admin.auth().createCustomToken(primaryUid);
    return res.json({ ok: true, verifyPrimaryToken });
  } catch (err) {
    console.error('[Auth Resend Verification Error]:', err);
    return res.status(err.status || 500).json({
      error: err.message || 'Could not prepare verification email resend.',
    });
  }
});

/**
 * POST /api/auth/google-role-auth
 * Keeps Google Sign-In sessions cleanly separated per `(email, role)` UID across portals.
 */
router.post('/google-role-auth', async (req, res) => {
  try {
    const decoded = await authenticateBearer(req, { requireVerifiedEmail: true });
    const cleanEmail = normalizeEmail(decoded.email);
    if (!cleanEmail) {
      return res.status(400).json({ error: 'Google account must expose an email address.' });
    }

    const {
      portal = 'user',
      expectedRole = null,
      defaultRole = null,
      mode = 'login',
      name = '',
      phone = '',
      address = '',
    } = req.body || {};

    const targetRole = portal === 'admin' ? 'admin' : expectedRole || defaultRole;
    if (mode === 'login' && !targetRole) {
      // First-time /login flow without category lock: inspect existing primary or single role
      const primarySnap = await db.collection('users').doc(decoded.uid).get();
      if (primarySnap.exists) {
        const pData = primarySnap.data();
        if (pData.role === 'admin') {
          return res.status(403).json({
            error: 'Administrator accounts must sign in through the dedicated Admin Portal.',
            code: 'auth/admin-use-admin-portal',
          });
        }
        return res.json({
          ok: true,
          profile: { uid: primarySnap.id, ...pData },
          needsCustomToken: false,
        });
      }
      return res.json({ ok: true, needsRoleSelection: true });
    }

    if (!ALL_PORTAL_ROLES.has(targetRole)) {
      return res.status(400).json({ error: 'Invalid EcoLoop category.' });
    }
    if (portal === 'user' && targetRole === 'admin') {
      return res.status(403).json({
        error: 'Administrator accounts must use the Admin Portal.',
        code: 'auth/admin-use-admin-portal',
      });
    }

    const key = roleAccountKey(cleanEmail, targetRole);
    const acctRef = db.collection('role_accounts').doc(key);
    const acctSnap = await acctRef.get();
    const primarySnap = await db.collection('users').doc(decoded.uid).get();
    const pData = primarySnap.exists ? primarySnap.data() : null;

    if (acctSnap.exists) {
      const acct = await ensureIsolatedRoleUidForAcct({
        acctRef,
        acct: acctSnap.data(),
        cleanEmail,
      });
      if (!acct.emailVerified) {
        await acctRef.update({ emailVerified: true });
      }
      const uSnap = await db.collection('users').doc(acct.uid).get();
      const customToken =
        acct.uid !== decoded.uid
          ? await mintRoleSessionToken(acct.uid, acct.role, cleanEmail)
          : null;
      return res.json({
        ok: true,
        customToken,
        profile: uSnap.exists ? { uid: uSnap.id, ...uSnap.data() } : null,
      });
    }

    const legacyGooglePrimaryRole = pData
      ? await resolveCanonicalPrimaryRole({ uid: decoded.uid, email: cleanEmail }, pData)
      : null;

    if (pData && legacyGooglePrimaryRole === targetRole) {
      await snapshotLegacyPrimaryAccount({
        uid: decoded.uid,
        email: cleanEmail,
        emailVerified: true,
      });
      const freshSnap = await db.collection('users').doc(decoded.uid).get();
      return res.json({
        ok: true,
        customToken: null,
        profile: { uid: freshSnap.id, ...freshSnap.data() },
      });
    }

    // Login mode when this `(email, targetRole)` is NOT registered
    if (mode === 'login') {
      if (portal === 'admin' && !defaultRole) {
        return res.status(403).json({
          error: 'No Admin profile exists for this Google account. Use Register Admin first.',
        });
      }
      if (!pData) {
        return res.json({ ok: true, needsRoleSelection: true });
      }
      const actualRole = pData.role;
      const actualLabel = ROLE_LABELS[actualRole] || actualRole;
      const expectedLabel = ROLE_LABELS[targetRole] || targetRole;
      return res.status(403).json({
        error: `Category mismatch: This Google account is registered as ${actualLabel}, not ${expectedLabel}. Switch to ${actualLabel} or register as ${expectedLabel} first.`,
        code: 'auth/role-mismatch',
        actualRole,
        expectedRole: targetRole,
      });
    }

    // Register mode (or completing Google onboarding) -> create separate role UID & profile!
    const isPrimaryOwner = !pData;
    const roleUid = isPrimaryOwner
      ? decoded.uid
      : roleScopedUid(cleanEmail, targetRole);
    const cleanName =
      String(name || '').trim() ||
      decoded.name ||
      cleanEmail.split('@')[0] ||
      'EcoLoop User';

    if (!isPrimaryOwner) {
      await ensureAuthUidExists(roleUid, cleanName);
    }

    const isNgo = targetRole === 'ngo';
    const userPayload = {
      uid: roleUid,
      name: cleanName,
      email: cleanEmail,
      role: targetRole,
      phone: String(phone || '').trim(),
      address: String(address || '').trim(),
      isVerified: isNgo ? false : true,
      isPrimaryAuthEmailOwner: isPrimaryOwner,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    };

    await db.collection('users').doc(roleUid).set(userPayload, { merge: true });
    await acctRef.set({
      key,
      uid: roleUid,
      email: cleanEmail,
      role: targetRole,
      emailVerified: true,
      googleLinked: true,
      primaryAuthUid: decoded.uid,
      isPrimaryAuthEmailOwner: isPrimaryOwner,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    const customToken =
      roleUid !== decoded.uid
        ? await mintRoleSessionToken(roleUid, targetRole, cleanEmail)
        : null;
    const createdSnap = await db.collection('users').doc(roleUid).get();

    return res.json({
      ok: true,
      customToken,
      profile: { uid: createdSnap.id, ...createdSnap.data() },
    });
  } catch (err) {
    console.error('[Auth Google Role Auth Error]:', err);
    return res.status(err.status || 500).json({
      error: err.message || 'Google authentication failed.',
      code: err.code || undefined,
    });
  }
});

/**
 * POST /api/auth/change-role-password
 * Strictly changes ONLY the signed-in role's isolated password after verifying
 * that role's current password. Never touches other roles sharing the same email.
 */
router.post('/change-role-password', async (req, res) => {
  try {
    const decoded = await authenticateBearer(req, { requireVerifiedEmail: true });
    const { currentPassword, newPassword } = req.body || {};

    if (!currentPassword) {
      return res.status(400).json({
        error: 'Please enter your current password to verify your identity.',
      });
    }
    if (!newPassword || String(newPassword).length < 6) {
      return res.status(400).json({
        error: 'New password must be at least 6 characters long.',
      });
    }
    if (String(currentPassword) === String(newPassword)) {
      return res.status(400).json({
        error: 'New password must be different from your current password.',
      });
    }

    const userSnap = await db.collection('users').doc(decoded.uid).get();
    if (!userSnap.exists) {
      return res.status(404).json({ error: 'User profile not found.' });
    }

    const uData = userSnap.data();
    if (decoded.role && uData.role && decoded.role !== uData.role) {
      return res.status(409).json({
        error: 'Session role mismatch detected. Please sign out and sign in again under your chosen category.',
      });
    }
    const activeRole = ALL_PORTAL_ROLES.has(decoded.role)
      ? decoded.role
      : uData.role;
    const cleanEmail = normalizeEmail(
      uData.email || decoded.userEmail || decoded.email
    );
    if (!cleanEmail || !ALL_PORTAL_ROLES.has(activeRole)) {
      return res.status(400).json({ error: 'Account email or role metadata missing.' });
    }

    const key = roleAccountKey(cleanEmail, activeRole);
    const acctRef = db.collection('role_accounts').doc(key);
    const acctSnap = await acctRef.get();

    if (
      acctSnap.exists &&
      !acctSnap.data().passwordHash &&
      acctSnap.data().googleLinked
    ) {
      const roleLabel = ROLE_LABELS[activeRole] || activeRole;
      return res.status(400).json({
        error: `This ${roleLabel} account signs in with Google and has no email password yet. Sign out and use "Forgot password?" under the ${roleLabel} tab on Login to set one.`,
        code: 'auth/google-only-role',
      });
    }

    if (!acctSnap.exists || (acctSnap.data().legacyFirebasePasswordFallback && !acctSnap.data().passwordHash)) {
      return res.status(409).json({
        error: 'Initialize role password by confirming current Firebase credentials.',
        code: 'auth/requires-legacy-reauth',
        uid: decoded.uid,
        role: activeRole,
      });
    }

    const acct = acctSnap.data();
    const okCurrent = verifySecret(
      currentPassword,
      acct.passwordSalt,
      acct.passwordHash
    );
    if (!okCurrent) {
      return res.status(401).json({
        error: 'Current password is incorrect. Password was not changed.',
        code: 'auth/wrong-password',
      });
    }

    const { salt, hash } = hashSecret(newPassword);
    await acctRef.update({
      passwordSalt: salt,
      passwordHash: hash,
      legacyFirebasePasswordFallback: false,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    const roleLabel = ROLE_LABELS[activeRole] || activeRole;
    const notifRef = db.collection('admin_notifications').doc();
    await notifRef.set({
      notificationId: notifRef.id,
      type: 'password_changed',
      actorUid: decoded.uid,
      actorName: uData.name || cleanEmail,
      actorEmail: cleanEmail,
      actorRole: activeRole,
      changedFields: [
        {
          field: 'password',
          label: `${roleLabel} Password`,
          before: 'Protected',
          after: 'Changed securely',
        },
      ],
      summary: `${uData.name || cleanEmail} (${roleLabel}) changed their ${roleLabel} password.`,
      isRead: false,
      readAt: null,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    return res.json({ ok: true, role: activeRole });
  } catch (err) {
    console.error('[Auth Change Role Password Error]:', err);
    return res.status(err.status || 500).json({
      error: err.message || 'Could not update role password.',
      code: err.code || undefined,
    });
  }
});

/**
 * POST /api/auth/request-role-reset
 * Initiates a role-scoped password reset via Firebase email verification link so
 * resetting Buyer's password never resets Donor's, NGO's, or Admin's password.
 */
router.post('/request-role-reset', async (req, res) => {
  try {
    if (!isAdminInitialized || !db) {
      return res.status(503).json({ error: 'Firebase Admin SDK is not initialized.' });
    }
    const { email, role } = req.body || {};
    const cleanEmail = normalizeEmail(email);
    if (!cleanEmail || !ALL_PORTAL_ROLES.has(role)) {
      return res.status(400).json({ error: 'Valid email and category are required.' });
    }

    let primaryUser = null;
    try {
      primaryUser = await admin.auth().getUserByEmail(cleanEmail);
    } catch (err) {
      if (err?.code === 'auth/user-not-found') {
        return res.status(404).json({
          error: `No EcoLoop account found for ${cleanEmail}.`,
        });
      }
      throw err;
    }

    await snapshotLegacyPrimaryAccount(primaryUser);

    const key = roleAccountKey(cleanEmail, role);
    const acctRef = db.collection('role_accounts').doc(key);
    const acctSnap = await acctRef.get();
    if (!acctSnap.exists) {
      const label = ROLE_LABELS[role] || role;
      return res.status(404).json({
        error: `No ${label} account exists for ${cleanEmail}. Register as ${label} first or select your registered role tab.`,
      });
    }

    const resetSecret = crypto.randomBytes(24).toString('hex');
    const { salt, hash } = hashSecret(resetSecret);
    await acctRef.update({
      pendingReset: {
        salt,
        hash,
        expiresAtMs: Date.now() + 20 * 60 * 1000,
      },
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    await admin.auth().updateUser(primaryUser.uid, { emailVerified: false });
    const verifyPrimaryToken = await admin.auth().createCustomToken(primaryUser.uid);

    return res.json({
      ok: true,
      resetSessionToken: resetSecret,
      verifyPrimaryToken,
      role,
    });
  } catch (err) {
    console.error('[Auth Request Role Reset Error]:', err);
    return res.status(err.status || 500).json({
      error: err.message || 'Could not start password reset.',
    });
  }
});

/**
 * POST /api/auth/complete-role-reset
 * Completes role-scoped password reset once the user confirms inbox ownership
 * by clicking Firebase's verification link.
 */
router.post('/complete-role-reset', async (req, res) => {
  try {
    if (!isAdminInitialized || !db) {
      return res.status(503).json({ error: 'Firebase Admin SDK is not initialized.' });
    }
    const { email, role, resetSessionToken, newPassword } = req.body || {};
    const cleanEmail = normalizeEmail(email);
    if (!cleanEmail || !ALL_PORTAL_ROLES.has(role) || !resetSessionToken) {
      return res.status(400).json({ error: 'Invalid password reset request.' });
    }
    if (!newPassword || String(newPassword).length < 6) {
      return res.status(400).json({
        error: 'New password must be at least 6 characters long.',
      });
    }

    const key = roleAccountKey(cleanEmail, role);
    const acctRef = db.collection('role_accounts').doc(key);
    const acctSnap = await acctRef.get();
    if (!acctSnap.exists || !acctSnap.data().pendingReset) {
      return res.status(400).json({
        error: 'No active password reset session found. Request a fresh reset link.',
      });
    }

    const acct = acctSnap.data();
    const pr = acct.pendingReset;
    if (Date.now() > Number(pr.expiresAtMs || 0)) {
      return res.status(400).json({
        error: 'This password reset session expired. Please request a new link.',
      });
    }
    if (!verifySecret(resetSessionToken, pr.salt, pr.hash)) {
      return res.status(403).json({ error: 'Invalid password reset token.' });
    }

    const primaryUid = acct.primaryAuthUid || acct.uid;
    const livePrimary = await admin.auth().getUser(primaryUid);
    if (!livePrimary.emailVerified) {
      return res.status(403).json({
        error:
          'Email link not verified yet. Open your inbox, click the Firebase verification link we just sent, then submit again.',
        code: 'auth/email-not-verified',
      });
    }

    const { salt, hash } = hashSecret(newPassword);
    await acctRef.update({
      passwordSalt: salt,
      passwordHash: hash,
      emailVerified: true,
      legacyFirebasePasswordFallback: false,
      pendingReset: null,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    return res.json({
      ok: true,
      role,
      message: `${ROLE_LABELS[role] || role} password reset cleanly without affecting other roles.`,
    });
  } catch (err) {
    console.error('[Auth Complete Role Reset Error]:', err);
    return res.status(err.status || 500).json({
      error: err.message || 'Could not finish password reset.',
    });
  }
});

/**
 * POST /api/auth/update-profile
 * Updates the signed-in user's isolated profile (`users/{uid}`) and creates an unread
 * Admin notification listing every modified field.
 */
router.post('/update-profile', async (req, res) => {
  try {
    const decoded = await authenticateBearer(req, {
      requireVerifiedEmail: true,
    });
    const uid = decoded.uid;

    const userRef = db.collection('users').doc(uid);
    const snap = await userRef.get();
    if (!snap.exists) {
      return res.status(404).json({ error: 'User profile not found.' });
    }

    const existing = snap.data();
    const { name, phone, address, location } = req.body || {};

    const nextName =
      typeof name === 'string' && name.trim()
        ? name.trim()
        : existing.name || 'EcoLoop User';
    const nextPhone =
      typeof phone === 'string' ? phone.trim() : existing.phone || '';
    const nextAddress =
      typeof address === 'string' ? address.trim() : existing.address || '';
    const nextLocation =
      location !== undefined
        ? sanitizeLocation(location, nextAddress)
        : existing.location || null;

    const changedFields = [];
    if (nextName !== (existing.name || '')) {
      changedFields.push({
        field: 'name',
        label: 'Name',
        before: existing.name || '',
        after: nextName,
      });
    }
    if (nextPhone !== (existing.phone || '')) {
      changedFields.push({
        field: 'phone',
        label: 'Phone',
        before: existing.phone || '',
        after: nextPhone,
      });
    }
    if (nextAddress !== (existing.address || '')) {
      changedFields.push({
        field: 'address',
        label: 'Address',
        before: existing.address || '',
        after: nextAddress,
      });
    }
    if (location !== undefined) {
      const prevLat = existing.location?.lat ?? null;
      const prevLng = existing.location?.lng ?? null;
      const newLat = nextLocation?.lat ?? null;
      const newLng = nextLocation?.lng ?? null;
      if (prevLat !== newLat || prevLng !== newLng) {
        changedFields.push({
          field: 'location',
          label: 'Map Location Pin',
          before:
            prevLat !== null && prevLng !== null
              ? `${Number(prevLat).toFixed(4)}, ${Number(prevLng).toFixed(4)}`
              : 'Not pinned',
          after:
            newLat !== null && newLng !== null
              ? `${Number(newLat).toFixed(4)}, ${Number(newLng).toFixed(4)}`
              : 'Cleared',
        });
      }
    }

    await userRef.update({
      name: nextName,
      phone: nextPhone,
      address: nextAddress,
      location: nextLocation,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    let notificationCreated = false;
    if (changedFields.length > 0) {
      const activeRole = existing.role || 'donor';
      const roleLabel = ROLE_LABELS[activeRole] || activeRole;
      const fieldNames = changedFields.map((c) => c.label).join(', ');
      const notifRef = db.collection('admin_notifications').doc();
      await notifRef.set({
        notificationId: notifRef.id,
        type: 'profile_updated',
        actorUid: uid,
        actorName: nextName,
        actorEmail: existing.email || decoded.email || '',
        actorRole: activeRole,
        changedFields,
        summary: `${nextName} (${roleLabel}) updated ${fieldNames}.`,
        isRead: false,
        readAt: null,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
      });
      notificationCreated = true;
    }

    const updatedSnap = await userRef.get();
    return res.json({
      ok: true,
      changedFields,
      notificationCreated,
      profile: { uid: updatedSnap.id, ...updatedSnap.data() },
    });
  } catch (err) {
    console.error('[Auth Update Profile Error]:', err);
    return res.status(err.status || 500).json({
      error: err.message || 'Could not update profile.',
    });
  }
});

router._internals = {
  ensureIsolatedRoleUidForAcct,
  snapshotLegacyPrimaryAccount,
};

module.exports = router;

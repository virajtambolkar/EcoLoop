const { admin, db, isAdminInitialized } = require('../config/firebaseAdmin');

/**
 * Factory creating Express middleware that verifies a Firebase Bearer ID token,
 * confirms email verification, and validates that Firestore `users/{uid}.role`
 * matches one of `allowedRoles`.
 */
function createRoleMiddleware(allowedRoles, forbiddenMessage) {
  const roleSet = new Set(allowedRoles);

  return async function verifyRoleMiddleware(req, res, next) {
    if (!isAdminInitialized || !db) {
      return res.status(503).json({
        error: 'Firebase Admin SDK is not initialized on the server.',
      });
    }

    const authHeader = req.headers.authorization || '';
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!match) {
      return res.status(401).json({ error: 'Missing Authorization Bearer token.' });
    }

    try {
      const decoded = await admin.auth().verifyIdToken(match[1]);
      if (!decoded.email_verified && decoded.ecoloopVerified !== true) {
        return res.status(403).json({ error: 'Account email must be verified.' });
      }

      const callerSnap = await db.collection('users').doc(decoded.uid).get();
      const role = callerSnap.exists ? callerSnap.data().role : null;
      if (!role || !roleSet.has(role)) {
        return res.status(403).json({ error: forbiddenMessage });
      }

      req.authUser = decoded;
      req.authProfile = callerSnap.data();
      if (role === 'admin') {
        req.adminUser = decoded;
        req.adminProfile = callerSnap.data();
      }
      return next();
    } catch (err) {
      return res.status(401).json({
        error: 'Invalid or expired authentication token.',
        details: err.message,
      });
    }
  };
}

const requireVerifiedAdmin = createRoleMiddleware(
  ['admin'],
  'Administrator privileges required.'
);

const requireVerifiedDonor = createRoleMiddleware(
  ['donor', 'admin'],
  'Verified donor account required to verify donation images.'
);

module.exports = {
  createRoleMiddleware,
  requireVerifiedAdmin,
  requireVerifiedDonor,
};

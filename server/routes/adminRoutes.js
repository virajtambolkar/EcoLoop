const express = require('express');
const { admin, db } = require('../config/firebaseAdmin');
const { requireVerifiedAdmin } = require('../middleware/authMiddleware');

const router = express.Router();

const DELETABLE_ROLES = new Set(['donor', 'ngo', 'customer']);

/**
 * DELETE /api/admin/users/:uid
 * Removes a Donor, NGO, or Buyer account from both Firebase Auth and Firestore.
 */
router.delete('/users/:uid', requireVerifiedAdmin, async (req, res) => {
  try {
    const targetUid = String(req.params.uid || '').trim();
    if (!targetUid) {
      return res.status(400).json({ error: 'Target user UID is required.' });
    }

    if (targetUid === req.adminUser.uid) {
      return res.status(400).json({
        error: 'You cannot delete your own active administrator account.',
      });
    }

    const userRef = db.collection('users').doc(targetUid);
    const userSnap = await userRef.get();

    if (userSnap.exists) {
      const targetRole = String(userSnap.data().role || '').toLowerCase();
      if (!DELETABLE_ROLES.has(targetRole)) {
        return res.status(403).json({
          error: 'Only Donor, NGO, and Buyer accounts can be deleted here.',
        });
      }
    }

    try {
      await admin.auth().deleteUser(targetUid);
    } catch (authErr) {
      if (authErr.code !== 'auth/user-not-found') {
        throw authErr;
      }
    }

    const raSnap = await db
      .collection('role_accounts')
      .where('uid', '==', targetUid)
      .get();
    for (const raDoc of raSnap.docs) {
      await raDoc.ref.delete();
    }

    await userRef.delete();

    return res.json({
      deleted: true,
      uid: targetUid,
    });
  } catch (err) {
    console.error('[Admin Delete User Error]:', err);
    return res.status(500).json({
      error: 'Failed to delete user account.',
      details: err.message,
    });
  }
});

function serializeTimestampMs(ts) {
  if (!ts) return 0;
  if (typeof ts.toMillis === 'function') return ts.toMillis();
  if (typeof ts.seconds === 'number') return ts.seconds * 1000;
  const parsed = new Date(ts).getTime();
  return Number.isNaN(parsed) ? 0 : parsed;
}

/**
 * GET /api/admin/notifications
 * Returns recent Admin notifications (including user profile & password change alerts).
 */
router.get('/notifications', requireVerifiedAdmin, async (req, res) => {
  try {
    const snap = await db.collection('admin_notifications').get();
    const notifications = snap.docs
      .map((docSnap) => {
        const data = docSnap.data();
        return {
          notificationId: docSnap.id,
          ...data,
          createdAtMs: serializeTimestampMs(data.createdAt),
        };
      })
      .sort((a, b) => b.createdAtMs - a.createdAtMs)
      .slice(0, 40);

    const unreadCount = notifications.filter((n) => !n.isRead).length;
    return res.json({ notifications, unreadCount });
  } catch (err) {
    console.error('[Admin Get Notifications Error]:', err);
    return res.status(500).json({
      error: 'Failed to fetch admin notifications.',
      details: err.message,
    });
  }
});

/**
 * PATCH /api/admin/notifications/:id/read
 * Marks a single Admin notification as read.
 */
router.patch('/notifications/:id/read', requireVerifiedAdmin, async (req, res) => {
  try {
    const notifId = String(req.params.id || '').trim();
    if (!notifId) {
      return res.status(400).json({ error: 'Notification ID is required.' });
    }
    const notifRef = db.collection('admin_notifications').doc(notifId);
    const snap = await notifRef.get();
    if (!snap.exists) {
      return res.status(404).json({ error: 'Notification not found.' });
    }
    await notifRef.update({
      isRead: true,
      readAt: admin.firestore.FieldValue.serverTimestamp(),
    });
    return res.json({ ok: true, notificationId: notifId });
  } catch (err) {
    console.error('[Admin Mark Notification Read Error]:', err);
    return res.status(500).json({
      error: 'Failed to update notification.',
      details: err.message,
    });
  }
});

/**
 * PATCH /api/admin/notifications/read-all
 * Marks all unread Admin notifications as read in a batch.
 */
router.patch('/notifications/read-all', requireVerifiedAdmin, async (req, res) => {
  try {
    const unreadSnap = await db
      .collection('admin_notifications')
      .where('isRead', '==', false)
      .get();

    if (!unreadSnap.empty) {
      const batch = db.batch();
      unreadSnap.docs.forEach((docSnap) => {
        batch.update(docSnap.ref, {
          isRead: true,
          readAt: admin.firestore.FieldValue.serverTimestamp(),
        });
      });
      await batch.commit();
    }

    return res.json({ ok: true, updatedCount: unreadSnap.size });
  } catch (err) {
    console.error('[Admin Mark All Read Error]:', err);
    return res.status(500).json({
      error: 'Failed to mark notifications as read.',
      details: err.message,
    });
  }
});

/**
 * PATCH /api/admin/ngos/:uid/verify
 * Allows verified admins (including isolated-role admins) to approve or revoke NGO verification.
 */
router.patch('/ngos/:uid/verify', requireVerifiedAdmin, async (req, res) => {
  try {
    const ngoUid = String(req.params.uid || '').trim();
    const isVerified = Boolean(req.body?.isVerified);
    if (!ngoUid) {
      return res.status(400).json({ error: 'NGO UID is required.' });
    }
    await db.collection('users').doc(ngoUid).update({
      isVerified,
      verifiedAt: admin.firestore.FieldValue.serverTimestamp(),
    });
    return res.json({ ok: true, uid: ngoUid, isVerified });
  } catch (err) {
    console.error('[Admin Verify NGO Error]:', err);
    return res.status(500).json({ error: err.message || 'Failed to update NGO status.' });
  }
});

/**
 * GET /api/admin/orders
 * Returns all orders cleanly for Admin Portal dashboards and audit tables.
 */
router.get('/orders', requireVerifiedAdmin, async (req, res) => {
  try {
    const snap = await db.collection('orders').get();
    const orders = snap.docs
      .map((d) => ({ orderId: d.id, ...d.data() }))
      .sort((a, b) => serializeTimestampMs(b.createdAt) - serializeTimestampMs(a.createdAt));
    return res.json({ orders });
  } catch (err) {
    console.error('[Admin Get Orders Error]:', err);
    return res.status(500).json({ error: err.message || 'Failed to load orders.' });
  }
});

/**
 * PATCH /api/admin/orders/:orderId/status
 * Updates an order status for Admin governance audit log.
 */
router.patch('/orders/:orderId/status', requireVerifiedAdmin, async (req, res) => {
  try {
    const orderId = String(req.params.orderId || '').trim();
    const status = String(req.body?.status || '').trim();
    if (!orderId || !status) {
      return res.status(400).json({ error: 'Order ID and status are required.' });
    }
    await db
      .collection('orders')
      .doc(orderId)
      .update({
        status,
        ...(status === 'delivered'
          ? { driverLiveLocation: null, deliveredAt: admin.firestore.FieldValue.serverTimestamp() }
          : {}),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });
    return res.json({ ok: true, orderId, status });
  } catch (err) {
    console.error('[Admin Update Order Status Error]:', err);
    return res.status(500).json({ error: err.message || 'Failed to update order status.' });
  }
});

module.exports = router;

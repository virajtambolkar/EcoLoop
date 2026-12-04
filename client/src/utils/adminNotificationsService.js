import axios from 'axios';

const API_BASE = import.meta.env?.VITE_API_BASE_URL || '';

export async function fetchAdminNotifications(firebaseUser) {
  if (!firebaseUser) return { notifications: [], unreadCount: 0 };
  const idToken = await firebaseUser.getIdToken();
  const res = await axios.get(`${API_BASE}/api/admin/notifications`, {
    headers: { Authorization: `Bearer ${idToken}` },
  });
  return {
    notifications: Array.isArray(res.data?.notifications)
      ? res.data.notifications
      : [],
    unreadCount: Number(res.data?.unreadCount || 0),
  };
}

export async function markAdminNotificationRead(firebaseUser, notificationId) {
  if (!firebaseUser || !notificationId) return;
  const idToken = await firebaseUser.getIdToken();
  await axios.patch(
    `${API_BASE}/api/admin/notifications/${notificationId}/read`,
    {},
    { headers: { Authorization: `Bearer ${idToken}` } }
  );
}

export async function markAllAdminNotificationsRead(firebaseUser) {
  if (!firebaseUser) return;
  const idToken = await firebaseUser.getIdToken();
  await axios.patch(
    `${API_BASE}/api/admin/notifications/read-all`,
    {},
    { headers: { Authorization: `Bearer ${idToken}` } }
  );
}

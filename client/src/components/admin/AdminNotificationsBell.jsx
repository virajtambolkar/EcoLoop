import { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, CheckCheck, CheckCircle2, KeyRound, UserCog } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useIsland } from '../motion/IslandContext';
import {
  fetchAdminNotifications,
  markAdminNotificationRead,
  markAllAdminNotificationsRead,
} from '../../utils/adminNotificationsService';

function formatNotifTime(ms) {
  if (!ms) return 'Just now';
  return new Date(ms).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function AdminNotificationsBell({ dark = false }) {
  const { firebaseUser } = useAuth();
  const { notify } = useIsland();

  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [busy, setBusy] = useState(false);

  const panelRef = useRef(null);
  const initializedRef = useRef(false);
  const seenIdsRef = useRef(new Set());

  const loadNotifications = useCallback(async () => {
    if (!firebaseUser) return;
    try {
      const data = await fetchAdminNotifications(firebaseUser);
      setNotifications(data.notifications);
      setUnreadCount(data.unreadCount);

      if (!initializedRef.current) {
        data.notifications.forEach((n) => seenIdsRef.current.add(n.notificationId));
        initializedRef.current = true;
      } else {
        const freshUnread = data.notifications.find(
          (n) => !n.isRead && !seenIdsRef.current.has(n.notificationId)
        );
        data.notifications.forEach((n) => seenIdsRef.current.add(n.notificationId));
        if (freshUnread) {
          notify({
            title: 'User Profile Updated',
            subtitle: freshUnread.summary,
            type: 'info',
          });
        }
      }
    } catch {
      // Ignore transient poll errors cleanly
    }
  }, [firebaseUser, notify]);

  useEffect(() => {
    if (!firebaseUser) return () => {};
    loadNotifications();
    const timer = setInterval(loadNotifications, 15000);
    return () => clearInterval(timer);
  }, [firebaseUser, loadNotifications]);

  useEffect(() => {
    const onOutside = (e) => {
      if (panelRef.current && !panelRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

  const handleMarkRead = async (id) => {
    setNotifications((prev) =>
      prev.map((n) => (n.notificationId === id ? { ...n, isRead: true } : n))
    );
    setUnreadCount((c) => Math.max(0, c - 1));
    try {
      await markAdminNotificationRead(firebaseUser, id);
    } catch {
      loadNotifications();
    }
  };

  const handleMarkAll = async () => {
    setBusy(true);
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    setUnreadCount(0);
    try {
      await markAllAdminNotificationsRead(firebaseUser);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div ref={panelRef} className="relative">
      <button
        type="button"
        onClick={() => {
          setOpen((v) => !v);
          loadNotifications();
        }}
        aria-label="Admin Notifications"
        className={`relative inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold shadow-sm transition ${
          dark
            ? 'border-slate-700 bg-slate-800/90 text-slate-200 hover:border-eco-mint hover:text-white'
            : 'border-slate-200 bg-white text-slate-700 hover:border-eco-mint hover:text-eco-emerald'
        }`}
      >
        <Bell className="h-4 w-4 text-eco-emerald" />
        <span className="hidden sm:inline">Alerts</span>
        {unreadCount > 0 && (
          <span className="inline-flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-extrabold text-white">
            {unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="liquid-glass absolute right-0 top-full z-50 mt-2 w-80 overflow-hidden rounded-2xl border border-slate-200 bg-white/95 shadow-2xl sm:w-96">
          <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/90 px-4 py-3">
            <div>
              <p className="text-xs font-extrabold text-slate-900">
                User Profile Notifications
              </p>
              <p className="text-[11px] text-slate-500">
                {unreadCount > 0
                  ? `${unreadCount} unread update(s)`
                  : 'All caught up'}
              </p>
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                disabled={busy}
                onClick={handleMarkAll}
                className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-eco-emerald hover:bg-emerald-100"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                Mark All Read
              </button>
            )}
          </div>

          <div className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
            {notifications.length === 0 ? (
              <p className="px-4 py-8 text-center text-xs text-slate-500">
                No user profile updates yet. When a Donor, NGO, or Buyer edits
                their profile or password, it appears here.
              </p>
            ) : (
              notifications.map((n) => {
                const isPw = n.type === 'password_changed';
                return (
                  <div
                    key={n.notificationId}
                    className={`px-4 py-3 text-xs transition ${
                      n.isRead ? 'bg-white' : 'bg-emerald-50/45'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2">
                        <span
                          className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg ${
                            isPw
                              ? 'bg-amber-100 text-amber-700'
                              : 'bg-emerald-100 text-eco-emerald'
                          }`}
                        >
                          {isPw ? (
                            <KeyRound className="h-3.5 w-3.5" />
                          ) : (
                            <UserCog className="h-3.5 w-3.5" />
                          )}
                        </span>
                        <div>
                          <p className="font-bold text-slate-900">{n.summary}</p>
                          <p className="text-[11px] text-slate-500">
                            {n.actorEmail} • {formatNotifTime(n.createdAtMs)}
                          </p>
                          {Array.isArray(n.changedFields) &&
                            n.changedFields.length > 0 && (
                              <div className="mt-1.5 space-y-0.5 rounded-lg bg-slate-50 px-2 py-1 text-[10px] text-slate-600">
                                {n.changedFields.map((c, idx) => (
                                  <p key={idx}>
                                    <strong className="text-slate-700">
                                      {c.label}:
                                    </strong>{' '}
                                    <span className="line-through opacity-60">
                                      {c.before || 'Empty'}
                                    </span>{' '}
                                    &rarr;{' '}
                                    <span className="font-semibold text-eco-emerald">
                                      {c.after || 'Cleared'}
                                    </span>
                                  </p>
                                ))}
                              </div>
                            )}
                        </div>
                      </div>

                      {!n.isRead && (
                        <button
                          type="button"
                          onClick={() => handleMarkRead(n.notificationId)}
                          title="Mark read"
                          className="shrink-0 rounded-md p-1 text-eco-emerald hover:bg-emerald-100"
                        >
                          <CheckCircle2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}

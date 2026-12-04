import { useCallback, useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import {
  Users,
  Search,
  Trash2,
  Loader2,
  Mail,
  Phone,
  MapPin,
  AlertCircle,
  CheckCircle2,
  Shield,
  RefreshCw,
} from 'lucide-react';
import {
  formatTimestamp,
  getAllUsers,
} from '../../firebase/firestoreHelpers';
import { useAuth } from '../../context/AuthContext';
import StatusBadge from '../../components/common/StatusBadge';
import SpotlightCard from '../../components/motion/SpotlightCard';
import { GlassNavGroup, GlassNavItem } from '../../components/motion/GlassNavGroup';
import { useIsland } from '../../components/motion/IslandContext';

const API_BASE = import.meta.env.VITE_API_BASE_URL || '';

const ROLE_LABELS = {
  donor: { label: 'Donor', classes: 'bg-sky-50 text-sky-800 border-sky-200' },
  ngo: { label: 'NGO', classes: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  customer: { label: 'Buyer', classes: 'bg-indigo-50 text-indigo-800 border-indigo-200' },
  admin: { label: 'Admin', classes: 'bg-slate-900 text-eco-mint border-slate-700' },
};

const FILTER_TABS = [
  { id: 'all', label: 'All Users' },
  { id: 'ngo', label: 'NGOs' },
  { id: 'donor', label: 'Donors' },
  { id: 'customer', label: 'Buyers' },
];

export default function ManageUsers() {
  const { firebaseUser } = useAuth();
  const { notify } = useIsland();

  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [confirmUid, setConfirmUid] = useState(null);
  const [deletingUid, setDeletingUid] = useState(null);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const list = await getAllUsers();
      setUsers(list);
    } catch (err) {
      console.error('[ManageUsers] Load error:', err);
      setError(err.message || 'Failed to load users from Firestore.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const counts = useMemo(
    () => ({
      all: users.length,
      ngo: users.filter((u) => u.role === 'ngo').length,
      donor: users.filter((u) => u.role === 'donor').length,
      customer: users.filter((u) => u.role === 'customer').length,
    }),
    [users]
  );

  const filteredUsers = useMemo(() => {
    return users.filter((u) => {
      if (roleFilter !== 'all' && u.role !== roleFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        const hit =
          u.name?.toLowerCase().includes(q) ||
          u.email?.toLowerCase().includes(q) ||
          u.phone?.toLowerCase().includes(q) ||
          u.address?.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [users, roleFilter, search]);

  const handleDeleteUser = async (targetUser) => {
    if (!firebaseUser) return;
    setDeletingUid(targetUser.uid);
    setError('');
    setSuccessMsg('');

    try {
      const token = await firebaseUser.getIdToken();
      await axios.delete(`${API_BASE}/api/admin/users/${targetUser.uid}`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      setUsers((prev) => prev.filter((u) => u.uid !== targetUser.uid));
      setConfirmUid(null);
      notify({
        title: 'User account removed',
        subtitle: `${targetUser.name || targetUser.email} removed from Auth & Firestore.`,
        type: 'warning',
      });
      setSuccessMsg(
        `Deleted ${ROLE_LABELS[targetUser.role]?.label || targetUser.role} account "${targetUser.name || targetUser.email}" from Firebase Auth & Firestore.`
      );
    } catch (err) {
      console.error('[ManageUsers] Delete error:', err);
      setError(
        err.response?.data?.error ||
          err.message ||
          'Failed to delete user account.'
      );
    } finally {
      setDeletingUid(null);
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-6 sm:flex-row sm:items-end">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-eco-emerald">
            User Governance
          </span>
          <h1 className="mt-1 text-2xl font-extrabold text-slate-900 sm:text-3xl">
            Manage Users
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Review and remove Donor, NGO, and Buyer accounts from Firebase Auth
            and Firestore.
          </p>
        </div>

        <GlassNavGroup
          hoverLayoutId="manage-users-hover"
          activeLayoutId="manage-users-active"
          variant="light"
          className="flex flex-wrap gap-2"
        >
          {FILTER_TABS.map((tab) => (
            <GlassNavItem key={tab.id} id={tab.id} isActive={roleFilter === tab.id}>
              <button
                type="button"
                onClick={() => setRoleFilter(tab.id)}
                className={`px-3.5 py-2 text-xs font-bold transition-colors ${
                  roleFilter === tab.id
                    ? 'text-white'
                    : 'rounded-xl border border-slate-200/80 bg-white/70 text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label} ({counts[tab.id]})
              </button>
            </GlassNavItem>
          ))}
        </GlassNavGroup>
      </div>

      {/* Search & Refresh */}
      <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative max-w-md flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, email, phone, or address..."
            className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-eco-mint focus:outline-none"
          />
        </div>

        <button
          type="button"
          onClick={loadUsers}
          disabled={loading}
          className="inline-flex items-center gap-1.5 self-start rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-bold text-slate-700 shadow-sm hover:bg-slate-50 disabled:opacity-60 sm:self-auto"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh List
        </button>
      </div>

      {error && (
        <div className="mt-5 flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50 p-4 text-xs font-medium text-red-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
          <span>{error}</span>
        </div>
      )}

      {successMsg && (
        <div className="mt-5 flex items-start gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-xs font-medium text-emerald-900">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-eco-emerald" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* List */}
      {loading ? (
        <p className="mt-8 text-sm text-slate-500">Loading platform users...</p>
      ) : filteredUsers.length === 0 ? (
        <div className="mt-10 rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
          <Users className="mx-auto h-10 w-10 text-slate-400" />
          <h3 className="mt-3 text-base font-bold text-slate-900">
            No matching users found
          </h3>
          <p className="mt-1 text-sm text-slate-500">
            Adjust your search or role filter to view other accounts.
          </p>
        </div>
      ) : (
        <div className="mt-6 space-y-3.5">
          {filteredUsers.map((u) => {
            const roleMeta = ROLE_LABELS[u.role] || {
              label: u.role || 'User',
              classes: 'bg-slate-100 text-slate-700 border-slate-200',
            };
            const isAdminAccount = u.role === 'admin';
            const isConfirming = confirmUid === u.uid;
            const isDeleting = deletingUid === u.uid;

            return (
              <SpotlightCard
                key={u.uid}
                className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-bold text-slate-900">
                      {u.name || 'EcoLoop User'}
                    </h3>
                    <span
                      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${roleMeta.classes}`}
                    >
                      {roleMeta.label}
                    </span>
                    {u.role === 'ngo' && (
                      <StatusBadge
                        status={u.isVerified ? 'verified' : 'unverified'}
                      />
                    )}
                  </div>

                  <div className="mt-2 flex flex-wrap gap-4 text-xs text-slate-600">
                    <span className="inline-flex items-center gap-1">
                      <Mail className="h-3.5 w-3.5 text-slate-400" />
                      {u.email || 'No email'}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Phone className="h-3.5 w-3.5 text-slate-400" />
                      {u.phone || 'N/A'}
                    </span>
                  </div>

                  <p className="mt-1.5 inline-flex items-center gap-1 text-xs text-slate-500">
                    <MapPin className="h-3.5 w-3.5 text-slate-400" />
                    {u.address || 'No address provided'} • Joined{' '}
                    {formatTimestamp(u.createdAt)}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  {isAdminAccount ? (
                    <span className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-500">
                      <Shield className="h-3.5 w-3.5 text-eco-emerald" />
                      Protected Admin
                    </span>
                  ) : isConfirming ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={isDeleting}
                        onClick={() => handleDeleteUser(u)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm hover:bg-red-700 disabled:opacity-60"
                      >
                        {isDeleting ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="h-3.5 w-3.5" />
                        )}
                        {isDeleting ? 'Deleting...' : 'Confirm Delete'}
                      </button>
                      <button
                        type="button"
                        disabled={isDeleting}
                        onClick={() => setConfirmUid(null)}
                        className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-60"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setSuccessMsg('');
                        setConfirmUid(u.uid);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-bold text-red-700 transition hover:bg-red-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete {roleMeta.label}
                    </button>
                  )}
                </div>
              </SpotlightCard>
            );
          })}
        </div>
      )}
    </div>
  );
}

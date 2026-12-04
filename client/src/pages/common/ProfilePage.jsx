import { useEffect, useState } from 'react';
import {
  BellRing,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  MailCheck,
  MapPin,
  Save,
  ShieldAlert,
  ShieldCheck,
  UserCircle2,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useIsland } from '../../components/motion/IslandContext';
import SpotlightCard from '../../components/motion/SpotlightCard';
import Magnetic from '../../components/motion/Magnetic';
import LocationPickerMap from '../../components/maps/LocationPickerMap';
import { isValidPickupLocation } from '../../utils/locationService';

const ROLE_BADGES = {
  donor: 'Device Donor',
  ngo: 'Refurbish NGO',
  customer: 'Reuse Buyer',
  admin: 'Platform Administrator',
};

export default function ProfilePage() {
  const {
    firebaseUser,
    userProfile,
    role,
    isVerified,
    isEmailVerified,
    updateMyProfile,
    changeUserPassword,
  } = useAuth();
  const { notify } = useIsland();

  const [form, setForm] = useState({
    name: userProfile?.name || '',
    phone: userProfile?.phone || '',
    address: userProfile?.address || '',
  });
  const [locationPin, setLocationPin] = useState(() =>
    isValidPickupLocation(userProfile?.location) ? userProfile.location : null
  );
  const [showMapPicker, setShowMapPicker] = useState(false);

  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState({ type: '', text: '' });

  // Change password state (always requires Current Password verification)
  const [pwForm, setPwForm] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });
  const [showPw, setShowPw] = useState({
    current: false,
    next: false,
    confirm: false,
  });
  const [changingPw, setChangingPw] = useState(false);
  const [pwMsg, setPwMsg] = useState({ type: '', text: '' });

  useEffect(() => {
    if (!userProfile) return;
    setForm({
      name: userProfile.name || '',
      phone: userProfile.phone || '',
      address: userProfile.address || '',
    });
    if (isValidPickupLocation(userProfile.location)) {
      setLocationPin(userProfile.location);
    }
  }, [userProfile]);

  const providers = Array.isArray(firebaseUser?.providerData)
    ? firebaseUser.providerData.map((p) => p.providerId)
    : [];
  const hasPasswordProvider =
    providers.length === 0 || providers.includes('password');

  const registeredRoles = Array.isArray(userProfile?.roles)
    ? userProfile.roles
    : role
    ? [role]
    : [];

  const initials = (userProfile?.name || userProfile?.email || 'E')
    .split(' ')
    .filter(Boolean)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const handleProfileSave = async (e) => {
    e.preventDefault();
    setProfileMsg({ type: '', text: '' });
    if (!form.name.trim()) {
      setProfileMsg({ type: 'error', text: 'Name cannot be empty.' });
      return;
    }

    setSavingProfile(true);
    try {
      const result = await updateMyProfile({
        name: form.name.trim(),
        phone: form.phone.trim(),
        address: form.address.trim(),
        location: locationPin,
      });

      const changedCount = Array.isArray(result?.changedFields)
        ? result.changedFields.length
        : 0;

      if (changedCount === 0) {
        setProfileMsg({
          type: 'info',
          text: 'Your profile is already up to date — no changes detected.',
        });
      } else {
        notify({
          title: 'Profile updated',
          subtitle:
            role === 'admin'
              ? 'Administrator profile changes saved.'
              : 'Changes saved and Admin has been notified.',
          type: 'success',
        });
        setProfileMsg({
          type: 'success',
          text: result?.notificationCreated
            ? 'Profile updated successfully! EcoLoop Admin has been notified of your changes.'
            : 'Profile updated successfully!',
        });
      }
    } catch (err) {
      setProfileMsg({
        type: 'error',
        text:
          err.response?.data?.error ||
          err.message ||
          'Could not save profile changes.',
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const handlePasswordSubmit = async (e) => {
    e.preventDefault();
    setPwMsg({ type: '', text: '' });

    if (!pwForm.currentPassword) {
      setPwMsg({
        type: 'error',
        text: 'Please enter your current password to continue.',
      });
      return;
    }
    if (pwForm.newPassword.length < 6) {
      setPwMsg({
        type: 'error',
        text: 'New password must be at least 6 characters long.',
      });
      return;
    }
    if (pwForm.newPassword !== pwForm.confirmPassword) {
      setPwMsg({
        type: 'error',
        text: 'New password and confirmation do not match.',
      });
      return;
    }

    setChangingPw(true);
    try {
      await changeUserPassword(pwForm.currentPassword, pwForm.newPassword);
      setPwForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      notify({
        title: 'Password updated',
        subtitle: 'Your account password was changed securely.',
        type: 'success',
      });
      setPwMsg({
        type: 'success',
        text: 'Password updated securely after verifying your current password.',
      });
    } catch (err) {
      setPwMsg({
        type: 'error',
        text:
          err.message?.replace('Firebase: ', '') ||
          'Failed to change password. Check your current password and try again.',
      });
    } finally {
      setChangingPw(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-10 sm:px-6 lg:px-8">
      {/* Header / Identity Card */}
      <SpotlightCard className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-7">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex items-center gap-4">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-eco-emerald text-xl font-extrabold text-white shadow-sm">
              {initials}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-extrabold text-slate-900 sm:text-2xl">
                  {userProfile?.name || 'EcoLoop Profile'}
                </h1>
                <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-eco-emerald ring-1 ring-emerald-200">
                  {ROLE_BADGES[role] || role || 'Member'}
                </span>
              </div>
              <p className="mt-0.5 text-sm text-slate-500">
                {userProfile?.email || firebaseUser?.email}
              </p>

              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                {(isEmailVerified || firebaseUser?.emailVerified) && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 font-semibold text-eco-emerald">
                    <MailCheck className="h-3.5 w-3.5" />
                    Email Verified
                  </span>
                )}
                {role === 'ngo' && (
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold ${
                      isVerified
                        ? 'bg-emerald-50 text-eco-emerald'
                        : 'bg-amber-50 text-amber-800'
                    }`}
                  >
                    {isVerified ? (
                      <>
                        <ShieldCheck className="h-3.5 w-3.5" />
                        Admin-Verified NGO
                      </>
                    ) : (
                      <>
                        <ShieldAlert className="h-3.5 w-3.5" />
                        NGO Approval Pending
                      </>
                    )}
                  </span>
                )}
                {registeredRoles.length > 1 && (
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 font-semibold text-slate-600">
                    Registered Roles:{' '}
                    {registeredRoles.map((r) => ROLE_BADGES[r] || r).join(', ')}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="inline-flex items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs text-slate-600">
            <UserCircle2 className="h-4 w-4 text-eco-emerald" />
            <span>Profile &amp; Security</span>
          </div>
        </div>
      </SpotlightCard>

      {/* Section 1: Edit Profile */}
      <SpotlightCard
        lift={false}
        className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-7"
      >
        <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Edit Profile Details
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Update your name, contact phone, or address. Admin is automatically
              notified whenever a user updates their profile.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-50 px-2.5 py-1 text-[11px] font-semibold text-sky-800">
            <BellRing className="h-3.5 w-3.5" />
            Admin Alert Sync Active
          </span>
        </div>

        {profileMsg.text && (
          <div
            className={`mt-4 flex items-center gap-2 rounded-xl border p-3.5 text-xs font-semibold ${
              profileMsg.type === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-eco-emerald'
                : profileMsg.type === 'info'
                ? 'border-sky-200 bg-sky-50 text-sky-800'
                : 'border-red-200 bg-red-50 text-red-700'
            }`}
          >
            {profileMsg.type === 'success' && (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            )}
            <span>{profileMsg.text}</span>
          </div>
        )}

        <form onSubmit={handleProfileSave} className="mt-5 space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                {role === 'ngo' ? 'Organization Name *' : 'Full Name *'}
              </label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) =>
                  setForm((p) => ({ ...p, name: e.target.value }))
                }
                placeholder="Your name or organization"
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-eco-mint focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Phone Number
              </label>
              <input
                type="tel"
                value={form.phone}
                onChange={(e) =>
                  setForm((p) => ({ ...p, phone: e.target.value }))
                }
                placeholder="+91 98765 43210"
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-eco-mint focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                {role === 'ngo'
                  ? 'Workshop / Dispatch Address'
                  : 'Default Address'}
              </label>
              <button
                type="button"
                onClick={() => setShowMapPicker((v) => !v)}
                className="inline-flex items-center gap-1 text-xs font-bold text-eco-emerald hover:underline"
              >
                <MapPin className="h-3.5 w-3.5" />
                {showMapPicker ? 'Hide Map Pin' : 'Pick / Update Location on Map'}
              </button>
            </div>
            <textarea
              rows={2}
              value={form.address}
              onChange={(e) =>
                setForm((p) => ({ ...p, address: e.target.value }))
              }
              placeholder="House/Office, Street, Locality, City, PIN"
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-eco-mint focus:bg-white focus:outline-none"
            />
          </div>

          {showMapPicker && (
            <LocationPickerMap
              value={locationPin}
              onChange={setLocationPin}
              onAddressResolved={(formatted) => {
                if (formatted) {
                  setForm((p) => ({ ...p, address: formatted }));
                }
              }}
            />
          )}

          <div className="pt-1">
            <Magnetic>
              <button
                type="submit"
                disabled={savingProfile}
                className="inline-flex items-center gap-2 rounded-xl bg-eco-emerald px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-900 disabled:opacity-60"
              >
                {savingProfile ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Saving Profile...
                  </>
                ) : (
                  <>
                    <Save className="h-4 w-4" />
                    Save Profile Changes
                  </>
                )}
              </button>
            </Magnetic>
          </div>
        </form>
      </SpotlightCard>

      {/* Section 2: Change Password (Current Password Required) */}
      <SpotlightCard
        lift={false}
        className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-7"
      >
        <div className="border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2">
            <KeyRound className="h-5 w-5 text-eco-emerald" />
            <h2 className="text-lg font-bold text-slate-900">
              Change {ROLE_BADGES[role] || 'Account'} Password
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            Requires verifying your current password first. Each category (Donor,
            NGO, Buyer, Admin) maintains its own isolated password — changing it
            here will not affect other roles on this email.
          </p>
        </div>

        {pwMsg.text && (
          <div
            className={`mt-4 flex items-center gap-2 rounded-xl border p-3.5 text-xs font-semibold ${
              pwMsg.type === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-eco-emerald'
                : 'border-red-200 bg-red-50 text-red-700'
            }`}
          >
            {pwMsg.type === 'success' && (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            )}
            <span>{pwMsg.text}</span>
          </div>
        )}

        {hasPasswordProvider ? (
          <form onSubmit={handlePasswordSubmit} className="mt-5 space-y-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Current Password *
              </label>
              <div className="relative mt-1.5">
                <input
                  type={showPw.current ? 'text' : 'password'}
                  required
                  value={pwForm.currentPassword}
                  onChange={(e) =>
                    setPwForm((p) => ({ ...p, currentPassword: e.target.value }))
                  }
                  placeholder="Enter your existing password"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-3.5 pr-10 text-sm text-slate-900 focus:border-eco-mint focus:bg-white focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() =>
                    setShowPw((p) => ({ ...p, current: !p.current }))
                  }
                  aria-label="Toggle current password visibility"
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                >
                  {showPw.current ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                  New Password *
                </label>
                <div className="relative mt-1.5">
                  <input
                    type={showPw.next ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={pwForm.newPassword}
                    onChange={(e) =>
                      setPwForm((p) => ({ ...p, newPassword: e.target.value }))
                    }
                    placeholder="Min 6 characters"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-3.5 pr-10 text-sm text-slate-900 focus:border-eco-mint focus:bg-white focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPw((p) => ({ ...p, next: !p.next }))}
                    aria-label="Toggle new password visibility"
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                  >
                    {showPw.next ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Confirm New Password *
                </label>
                <div className="relative mt-1.5">
                  <input
                    type={showPw.confirm ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={pwForm.confirmPassword}
                    onChange={(e) =>
                      setPwForm((p) => ({
                        ...p,
                        confirmPassword: e.target.value,
                      }))
                    }
                    placeholder="Re-enter new password"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-3.5 pr-10 text-sm text-slate-900 focus:border-eco-mint focus:bg-white focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setShowPw((p) => ({ ...p, confirm: !p.confirm }))
                    }
                    aria-label="Toggle confirm password visibility"
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                  >
                    {showPw.confirm ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <Magnetic>
                <button
                  type="submit"
                  disabled={changingPw}
                  className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-slate-800 disabled:opacity-60"
                >
                  {changingPw ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Verifying &amp; Updating...
                    </>
                  ) : (
                    <>
                      <KeyRound className="h-4 w-4 text-eco-mint" />
                      Update Password
                    </>
                  )}
                </button>
              </Magnetic>

              <span className="text-[11px] font-medium text-slate-500">
                Forgot your {ROLE_BADGES[role] || 'account'} password? Sign out and use
                &ldquo;Forgot password?&rdquo; on the Login page under this category tab.
              </span>
            </div>
          </form>
        ) : (
          <div className="mt-5 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-700">
            <p className="font-semibold text-slate-900">
              Signed in via Google OAuth
            </p>
            <p className="mt-1">
              Your account currently authenticates with Google and does not have
              a separate email password yet. To add an independent password for{' '}
              <strong>{ROLE_BADGES[role] || role}</strong>, sign out and use
              &ldquo;Forgot password?&rdquo; under this category tab on the Login page.
            </p>
          </div>
        )}
      </SpotlightCard>
    </div>
  );
}

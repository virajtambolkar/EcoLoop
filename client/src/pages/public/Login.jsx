import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Leaf,
  Loader2,
  LogIn,
  AlertCircle,
  MailCheck,
  RefreshCw,
  HeartHandshake,
  Wrench,
  ShoppingBag,
  ArrowRight,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import GoogleSignInButton from '../../components/common/GoogleSignInButton';
import { GlassNavGroup, GlassNavItem } from '../../components/motion/GlassNavGroup';

const ROLE_REDIRECT = {
  donor: '/donor',
  ngo: '/ngo',
  customer: '/marketplace',
};

const PORTAL_ROLES = [
  {
    id: 'donor',
    shortLabel: 'Donor',
    title: 'Device Donor',
    portalName: 'Donor Portal',
    desc: 'Donate unused e-waste and track live NGO pickups.',
    placeholder: 'donor@example.com',
    Icon: HeartHandshake,
  },
  {
    id: 'ngo',
    shortLabel: 'NGO',
    title: 'Refurbish NGO',
    portalName: 'NGO Portal',
    desc: 'Claim local pickups, refurbish & list verified tech.',
    placeholder: 'ngo@organization.org',
    Icon: Wrench,
  },
  {
    id: 'customer',
    shortLabel: 'Buyer',
    title: 'Reuse Buyer',
    portalName: 'Buyer Store',
    desc: 'Shop NGO-audited, certified refurbished electronics.',
    placeholder: 'buyer@example.com',
    Icon: ShoppingBag,
  },
];

function inferInitialRole(location) {
  const fromPath = location.state?.from?.pathname || '';
  if (fromPath.startsWith('/ngo')) return 'ngo';
  if (fromPath.startsWith('/customer')) return 'customer';
  const paramRole = new URLSearchParams(location.search).get('role');
  if (paramRole === 'donor' || paramRole === 'ngo' || paramRole === 'customer') {
    return paramRole;
  }
  return 'donor';
}

export default function Login() {
  const {
    login,
    loginWithGoogle,
    completeGoogleRegistration,
    logout,
    resendVerificationEmail,
    requestRolePasswordReset,
    completeRolePasswordReset,
    isFirebaseConfigured,
  } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [loginRole, setLoginRole] = useState(() => inferInitialRole(location));
  const [hoveredRole, setHoveredRole] = useState(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [needsVerification, setNeedsVerification] = useState(false);
  const [isAdminAttempt, setIsAdminAttempt] = useState(false);
  const [mismatchActualRole, setMismatchActualRole] = useState(null);
  const [resendMsg, setResendMsg] = useState('');
  const [resending, setResending] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  // Forgot password state (2-step role-isolated Firebase verification reset)
  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotEmail, setForgotEmail] = useState('');
  const [resetSessionToken, setResetSessionToken] = useState('');
  const [forgotNewPassword, setForgotNewPassword] = useState('');
  const [forgotConfirmPassword, setForgotConfirmPassword] = useState('');
  const [forgotSending, setForgotSending] = useState(false);
  const [forgotFeedback, setForgotFeedback] = useState({ type: '', text: '' });

  // First-time Google onboarding state when user hasn't picked a portal role yet
  const [pendingGoogleUser, setPendingGoogleUser] = useState(null);
  const [selectedRole, setSelectedRole] = useState('donor');
  const [googlePhone, setGooglePhone] = useState('');
  const [googleAddress, setGoogleAddress] = useState('');
  const [completingRole, setCompletingRole] = useState(false);

  const activeRoleMeta =
    PORTAL_ROLES.find((r) => r.id === loginRole) || PORTAL_ROLES[0];
  const previewRoleMeta =
    PORTAL_ROLES.find((r) => r.id === (hoveredRole || loginRole)) ||
    activeRoleMeta;

  const selectRoleTab = (roleId) => {
    setLoginRole(roleId);
    setError('');
    setMismatchActualRole(null);
    setIsAdminAttempt(false);
    setNeedsVerification(false);
    setForgotOpen(false);
    setResetSessionToken('');
    setForgotNewPassword('');
    setForgotConfirmPassword('');
    setForgotFeedback({ type: '', text: '' });
  };

  const handleForgotSubmit = async (e) => {
    e.preventDefault();
    setForgotFeedback({ type: '', text: '' });
    setForgotSending(true);
    try {
      const targetEmail = forgotEmail.trim();
      if (!resetSessionToken) {
        const res = await requestRolePasswordReset(targetEmail, loginRole);
        setResetSessionToken(res.resetSessionToken);
        setForgotFeedback({
          type: 'success',
          text: `Firebase verification link sent to ${targetEmail}. Open your inbox and click the link first, then set your new ${activeRoleMeta.shortLabel} password below.`,
        });
      } else {
        if (forgotNewPassword.length < 6) {
          throw new Error('New password must be at least 6 characters.');
        }
        if (forgotNewPassword !== forgotConfirmPassword) {
          throw new Error('New password and confirmation do not match.');
        }
        await completeRolePasswordReset({
          email: targetEmail,
          role: loginRole,
          resetSessionToken,
          newPassword: forgotNewPassword,
        });
        setEmail(targetEmail);
        setPassword('');
        setForgotOpen(false);
        setResetSessionToken('');
        setForgotNewPassword('');
        setForgotConfirmPassword('');
        setResendMsg(
          `${activeRoleMeta.shortLabel} password updated! Other roles on this email were not changed. Sign in with your new ${activeRoleMeta.shortLabel} password.`
        );
      }
    } catch (err) {
      setForgotFeedback({
        type: 'error',
        text:
          err.message?.replace('Firebase: ', '') ||
          'Could not complete password reset. Check your details and try again.',
      });
    } finally {
      setForgotSending(false);
    }
  };

  const redirectAfterLogin = (profile) => {
    const roleHome = ROLE_REDIRECT[profile?.role] || '/';
    const fromPath = location.state?.from?.pathname;
    const matchesFromRole =
      fromPath &&
      ((profile?.role === 'donor' && fromPath.startsWith('/donor')) ||
        (profile?.role === 'ngo' && fromPath.startsWith('/ngo')) ||
        (profile?.role === 'customer' &&
          (fromPath.startsWith('/customer') ||
            fromPath.startsWith('/marketplace'))));
    navigate(matchesFromRole ? fromPath : roleHome, { replace: true });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setResendMsg('');
    setNeedsVerification(false);
    setIsAdminAttempt(false);
    setMismatchActualRole(null);
    setSubmitting(true);

    try {
      const { profile } = await login(email.trim(), password, {
        portal: 'user',
        expectedRole: loginRole,
      });
      redirectAfterLogin(profile);
    } catch (err) {
      if (err.code === 'auth/email-not-verified') {
        setNeedsVerification(true);
      } else if (err.code === 'auth/admin-use-admin-portal') {
        setIsAdminAttempt(true);
      } else if (err.code === 'auth/role-mismatch' && err.actualRole) {
        setMismatchActualRole(err.actualRole);
      }
      setError(
        err.message?.replace('Firebase: ', '') ||
          'Invalid email or password. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError('');
    setResendMsg('');
    setNeedsVerification(false);
    setIsAdminAttempt(false);
    setMismatchActualRole(null);
    setGoogleLoading(true);

    try {
      const res = await loginWithGoogle({
        portal: 'user',
        expectedRole: loginRole,
      });
      if (res.needsRoleSelection) {
        setSelectedRole(loginRole);
        setPendingGoogleUser(res.user);
        return;
      }
      redirectAfterLogin(res.profile);
    } catch (err) {
      if (err.code === 'auth/admin-use-admin-portal') {
        setIsAdminAttempt(true);
      } else if (err.code === 'auth/role-mismatch' && err.actualRole) {
        setMismatchActualRole(err.actualRole);
      }
      setError(
        err.message?.replace('Firebase: ', '') ||
          'Google sign-in failed. Please try again.'
      );
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleCompleteGoogleRole = async (e) => {
    e.preventDefault();
    setError('');
    setCompletingRole(true);
    try {
      const { profile } = await completeGoogleRegistration({
        role: selectedRole,
        phone: googlePhone.trim(),
        address: googleAddress.trim(),
      });
      setPendingGoogleUser(null);
      redirectAfterLogin(profile);
    } catch (err) {
      setError(
        err.message?.replace('Firebase: ', '') ||
          'Could not finish Google account setup.'
      );
    } finally {
      setCompletingRole(false);
    }
  };

  const handleCancelGoogleRole = async () => {
    await logout();
    setPendingGoogleUser(null);
    setError('');
  };

  const handleResend = async () => {
    setResendMsg('');
    setResending(true);
    try {
      const res = await resendVerificationEmail(
        email.trim(),
        password,
        loginRole
      );
      if (res.alreadyVerified) {
        setNeedsVerification(false);
        setError('');
        setResendMsg('Your email is already verified! Click Sign In again.');
      } else {
        setResendMsg(
          `Verification link re-sent to ${email.trim()}. Check your inbox/spam folder.`
        );
      }
    } catch (err) {
      setResendMsg(
        err.message?.replace('Firebase: ', '') ||
          'Could not resend verification email.'
      );
    } finally {
      setResending(false);
    }
  };

  const mismatchRoleMeta = PORTAL_ROLES.find(
    (r) => r.id === mismatchActualRole
  );

  return (
    <div className="flex min-h-[calc(100vh-12rem)] items-center justify-center px-4 py-12">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-7 shadow-sm sm:p-8">
        <div className="text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-eco-emerald text-white">
            <Leaf className="h-6 w-6 text-emerald-300" />
          </div>
          <h1 className="mt-4 text-2xl font-extrabold text-slate-900">
            {pendingGoogleUser
              ? 'Confirm Your EcoLoop Portal'
              : `Sign In as ${activeRoleMeta.title}`}
          </h1>
          <p className="mt-1 text-xs text-slate-600 sm:text-sm">
            {pendingGoogleUser
              ? `Signed in as ${pendingGoogleUser.email}. Pick your portal role to finish setup.`
              : previewRoleMeta.desc}
          </p>
        </div>

        {!pendingGoogleUser && (
          <div className="mt-5">
            <p className="mb-1.5 text-center text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Select Account Category
            </p>
            <div onMouseLeave={() => setHoveredRole(null)}>
              <GlassNavGroup
                hoverLayoutId="login-role-hover"
                activeLayoutId="login-role-active"
                variant="light"
                className="grid grid-cols-3 gap-1.5 rounded-2xl border border-slate-200/80 bg-slate-100/80 p-1.5"
              >
                {PORTAL_ROLES.map(({ id, shortLabel, Icon }) => {
                  const active = loginRole === id;
                  return (
                    <GlassNavItem key={id} id={id} isActive={active}>
                      <button
                        type="button"
                        onMouseEnter={() => setHoveredRole(id)}
                        onFocus={() => setHoveredRole(id)}
                        onClick={() => selectRoleTab(id)}
                        className={`flex w-full items-center justify-center gap-1.5 py-2.5 text-xs font-bold transition-colors ${
                          active
                            ? 'text-white'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5 shrink-0" />
                        <span>{shortLabel}</span>
                      </button>
                    </GlassNavItem>
                  );
                })}
              </GlassNavGroup>
            </div>
          </div>
        )}

        {!isFirebaseConfigured && (
          <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <span>
              Firebase keys are missing in <code>client/.env</code>. Configure them
              to enable authentication.
            </span>
          </div>
        )}

        {error && (
          <div
            className={`mt-5 rounded-xl border p-3.5 text-xs font-medium ${
              needsVerification
                ? 'border-amber-300 bg-amber-50 text-amber-900'
                : 'border-red-200 bg-red-50 text-red-700'
            }`}
          >
            <p>{error}</p>

            {mismatchRoleMeta && (
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => selectRoleTab(mismatchRoleMeta.id)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-eco-emerald px-3 py-1.5 text-[11px] font-bold text-white shadow-sm hover:bg-emerald-900"
                >
                  Switch to {mismatchRoleMeta.shortLabel} Tab
                  <ArrowRight className="h-3 w-3" />
                </button>
                <Link
                  to={`/register?role=${loginRole}`}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-[11px] font-bold text-slate-700 hover:border-eco-mint hover:text-eco-emerald"
                >
                  Re-register email as {activeRoleMeta.shortLabel}
                  <ArrowRight className="h-3 w-3" />
                </Link>
              </div>
            )}

            {needsVerification && (
              <button
                type="button"
                onClick={handleResend}
                disabled={resending}
                className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-amber-700 disabled:opacity-60"
              >
                <RefreshCw
                  className={`h-3 w-3 ${resending ? 'animate-spin' : ''}`}
                />
                {resending ? 'Sending...' : 'Resend Verification Email'}
              </button>
            )}

            {isAdminAttempt && (
              <Link
                to="/admin/login"
                className="mt-2 inline-block font-bold text-eco-emerald underline"
              >
                Go to Separate Admin Portal →
              </Link>
            )}
          </div>
        )}

        {resendMsg && (
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-eco-emerald">
            <MailCheck className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{resendMsg}</span>
          </div>
        )}

        {pendingGoogleUser ? (
          <form onSubmit={handleCompleteGoogleRole} className="mt-6 space-y-4">
            <div className="space-y-2.5">
              {PORTAL_ROLES.map(({ id, title, desc, Icon }) => {
                const active = selectedRole === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setSelectedRole(id)}
                    className={`flex w-full items-start gap-3 rounded-xl border p-3 text-left transition ${
                      active
                        ? 'border-eco-emerald bg-emerald-50/70 ring-2 ring-eco-mint/40'
                        : 'border-slate-200 bg-slate-50 hover:border-slate-300'
                    }`}
                  >
                    <div
                      className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                        active
                          ? 'bg-eco-emerald text-white'
                          : 'border border-slate-200 bg-white text-slate-600'
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                    </div>
                    <div>
                      <p className="text-xs font-bold text-slate-900">{title}</p>
                      <p className="text-[11px] text-slate-600">{desc}</p>
                    </div>
                  </button>
                );
              })}
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Phone Number (Optional)
              </label>
              <input
                type="tel"
                value={googlePhone}
                onChange={(e) => setGooglePhone(e.target.value)}
                placeholder="+91 98765 43210"
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 focus:border-eco-mint focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Address / Workshop Location (Optional)
              </label>
              <input
                type="text"
                value={googleAddress}
                onChange={(e) => setGoogleAddress(e.target.value)}
                placeholder="Street, Locality, City"
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 focus:border-eco-mint focus:bg-white focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={completingRole}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-eco-emerald py-3 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-900 disabled:opacity-60"
            >
              {completingRole ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Creating Profile...
                </>
              ) : (
                <>
                  Continue to {selectedRole.toUpperCase()} Portal
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleCancelGoogleRole}
              className="w-full text-center text-xs font-semibold text-slate-500 hover:text-slate-700"
            >
              Cancel &amp; use another account
            </button>
          </form>
        ) : forgotOpen ? (
          <form onSubmit={handleForgotSubmit} className="mt-5 space-y-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-600">
              {resetSessionToken ? (
                <>
                  Step 2 of 2: After clicking the Firebase link in your inbox,
                  choose a new password specifically for your{' '}
                  <strong>{activeRoleMeta.shortLabel}</strong> account. Other
                  categories using this email keep their own passwords.
                </>
              ) : (
                <>
                  Reset password for your{' '}
                  <strong>{activeRoleMeta.shortLabel}</strong> account only. We
                  will send a Firebase verification link to confirm inbox ownership.
                </>
              )}
            </div>

            {forgotFeedback.text && (
              <div
                className={`rounded-xl border p-3 text-xs font-semibold ${
                  forgotFeedback.type === 'success'
                    ? 'border-emerald-200 bg-emerald-50 text-eco-emerald'
                    : 'border-red-200 bg-red-50 text-red-700'
                }`}
              >
                {forgotFeedback.text}
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                {activeRoleMeta.shortLabel} Email Address
              </label>
              <input
                type="email"
                required
                disabled={Boolean(resetSessionToken)}
                value={forgotEmail}
                onChange={(e) => setForgotEmail(e.target.value)}
                placeholder={activeRoleMeta.placeholder}
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-eco-mint focus:bg-white focus:outline-none disabled:opacity-70"
              />
            </div>

            {resetSessionToken && (
              <>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                    New {activeRoleMeta.shortLabel} Password
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={forgotNewPassword}
                    onChange={(e) => setForgotNewPassword(e.target.value)}
                    placeholder="Min 6 characters"
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-eco-mint focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                    Confirm New Password
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={forgotConfirmPassword}
                    onChange={(e) => setForgotConfirmPassword(e.target.value)}
                    placeholder="Re-enter new password"
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-eco-mint focus:bg-white focus:outline-none"
                  />
                </div>
              </>
            )}

            <button
              type="submit"
              disabled={forgotSending}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-eco-emerald py-3 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-900 disabled:opacity-60"
            >
              {forgotSending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {resetSessionToken ? 'Resetting Password...' : 'Sending Link...'}
                </>
              ) : (
                <>
                  <MailCheck className="h-4 w-4" />
                  {resetSessionToken
                    ? `Reset ${activeRoleMeta.shortLabel} Password`
                    : 'Send Firebase Verification Link'}
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setForgotOpen(false);
                setResetSessionToken('');
                setForgotNewPassword('');
                setForgotConfirmPassword('');
                setForgotFeedback({ type: '', text: '' });
              }}
              className="w-full text-center text-xs font-bold text-slate-500 hover:text-eco-emerald"
            >
              &larr; Back to Sign In
            </button>
          </form>
        ) : (
          <>
            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                  {activeRoleMeta.shortLabel} Email Address
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={activeRoleMeta.placeholder}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-eco-mint focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setForgotEmail(email.trim());
                      setForgotFeedback({ type: '', text: '' });
                      setForgotOpen(true);
                    }}
                    className="text-xs font-bold text-eco-emerald hover:underline"
                  >
                    Forgot password?
                  </button>
                </div>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-eco-mint focus:bg-white focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={submitting || googleLoading}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-eco-emerald py-3 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-900 disabled:opacity-60"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Verifying {activeRoleMeta.shortLabel} Credentials...
                  </>
                ) : (
                  <>
                    <LogIn className="h-4 w-4" />
                    Sign In to {activeRoleMeta.portalName}
                  </>
                )}
              </button>
            </form>

            <div className="my-5 flex items-center gap-3">
              <div className="h-px flex-1 bg-slate-200" />
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                or
              </span>
              <div className="h-px flex-1 bg-slate-200" />
            </div>

            <GoogleSignInButton
              label={`Sign in as ${activeRoleMeta.shortLabel} with Google`}
              onClick={handleGoogleSignIn}
              loading={googleLoading}
              disabled={submitting || !isFirebaseConfigured}
            />

            <p className="mt-6 text-center text-sm text-slate-600">
              New to EcoLoop?{' '}
              <Link
                to="/register"
                className="font-bold text-eco-emerald hover:underline"
              >
                Create a {activeRoleMeta.shortLabel} account
              </Link>
            </p>
          </>
        )}
      </div>
    </div>
  );
}

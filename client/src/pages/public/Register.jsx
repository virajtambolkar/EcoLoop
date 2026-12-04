import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  HeartHandshake,
  Wrench,
  ShoppingBag,
  Loader2,
  UserPlus,
  ShieldAlert,
  MailCheck,
  ArrowRight,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import GoogleSignInButton from '../../components/common/GoogleSignInButton';

const ROLE_REDIRECT = {
  donor: '/donor',
  ngo: '/ngo',
  customer: '/marketplace',
};

const ROLES = [
  {
    id: 'donor',
    title: 'Device Donor',
    desc: 'Donate unused electronics and track pickup to reuse.',
    Icon: HeartHandshake,
  },
  {
    id: 'ngo',
    title: 'Refurbish NGO',
    desc: 'Collect, repair, and list certified tech (requires Admin verification).',
    Icon: Wrench,
  },
  {
    id: 'customer',
    title: 'Reuse Customer',
    desc: 'Buy transparent, NGO-audited refurbished electronics.',
    Icon: ShoppingBag,
  },
];

export default function Register() {
  const { register, loginWithGoogle, isFirebaseConfigured } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const initialRole = (() => {
    const param = searchParams.get('role');
    return ['donor', 'ngo', 'customer'].includes(param) ? param : 'donor';
  })();

  const [role, setRole] = useState(initialRole);
  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    phone: '',
    address: '',
  });
  const [error, setError] = useState('');
  const [isAdminAttempt, setIsAdminAttempt] = useState(false);
  const [alreadyRegisteredRole, setAlreadyRegisteredRole] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [verificationResult, setVerificationResult] = useState(null);

  const activeRoleMeta = ROLES.find((r) => r.id === role) || ROLES[0];

  const handleChange = (e) => {
    setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }));
  };

  const handleGoogleRegister = async () => {
    setError('');
    setIsAdminAttempt(false);
    setAlreadyRegisteredRole(null);
    setGoogleLoading(true);
    try {
      const { profile } = await loginWithGoogle({
        portal: 'user',
        defaultRole: role,
        allowRoleReregister: true,
        name: form.name.trim(),
        phone: form.phone.trim(),
        address: form.address.trim(),
      });
      navigate(ROLE_REDIRECT[profile?.role] || '/', { replace: true });
    } catch (err) {
      if (err.code === 'auth/admin-use-admin-portal') {
        setIsAdminAttempt(true);
      }
      setError(
        err.message?.replace('Firebase: ', '') ||
          'Google sign-up failed. Please try again.'
      );
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setIsAdminAttempt(false);
    setAlreadyRegisteredRole(null);

    if (form.password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await register({
        ...form,
        role,
      });
      setVerificationResult(result);
    } catch (err) {
      if (err.code === 'auth/admin-use-admin-portal') {
        setIsAdminAttempt(true);
      } else if (err.code === 'auth/role-already-registered') {
        setAlreadyRegisteredRole(err.role || role);
      }
      setError(
        err.message?.replace('Firebase: ', '') ||
          'Registration failed. Please check your details.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (verificationResult?.email) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16">
        <div className="rounded-2xl border border-emerald-200 bg-white p-8 text-center shadow-sm">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-eco-emerald">
            <MailCheck className="h-7 w-7" />
          </div>
          <h1 className="mt-4 text-2xl font-extrabold text-slate-900">
            {verificationResult.reregistered
              ? `Verify Email for Separate ${activeRoleMeta.title} Account`
              : 'Verify Your Email to Continue'}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            {verificationResult.reregistered ? (
              <>
                Your email{' '}
                <strong className="text-slate-900">
                  {verificationResult.email}
                </strong>{' '}
                now has a dedicated{' '}
                <strong className="text-eco-emerald">
                  {activeRoleMeta.title}
                </strong>{' '}
                profile with its own independent password. Click the fresh
                Firebase verification link sent to your inbox before signing in.
              </>
            ) : (
              <>
                We&apos;ve sent a Firebase verification link to{' '}
                <strong className="text-slate-900">
                  {verificationResult.email}
                </strong>
                . Please open your inbox (or spam folder) and click the link to
                activate your account before signing in.
              </>
            )}
          </p>

          {role === 'ngo' && (
            <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              After verifying your email, your NGO account will remain pending
              Admin verification before claiming pickups.
            </p>
          )}

          <Link
            to={`/login?role=${role}`}
            className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-eco-emerald py-3 text-sm font-bold text-white shadow-sm hover:bg-emerald-900"
          >
            I&apos;ve Verified My Email — Go to Sign In
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-12">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="text-center">
          <h1 className="text-2xl font-extrabold text-slate-900 sm:text-3xl">
            Join the EcoLoop Network
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            Choose your role in the circular electronics ecosystem
          </p>
        </div>

        {/* Role Selector */}
        <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
          {ROLES.map((item) => {
            const Icon = item.Icon;
            const selected = role === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setRole(item.id)}
                className={`flex flex-col items-start rounded-2xl border p-4 text-left transition ${
                  selected
                    ? 'border-eco-emerald bg-emerald-50/70 ring-2 ring-eco-mint/40'
                    : 'border-slate-200 bg-slate-50 hover:border-slate-300'
                }`}
              >
                <div
                  className={`flex h-9 w-9 items-center justify-center rounded-xl ${
                    selected
                      ? 'bg-eco-emerald text-white'
                      : 'bg-white text-slate-600 border border-slate-200'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                </div>
                <p className="mt-3 text-sm font-bold text-slate-900">
                  {item.title}
                </p>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  {item.desc}
                </p>
              </button>
            );
          })}
        </div>

        {role === 'ngo' && (
          <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <span>
              <strong>NGO Verification Gate:</strong> New NGO accounts start with{' '}
              <code>isVerified: false</code>. An Admin must approve your organization
              in the Admin Portal before you can claim pickups or publish
              refurbished devices.
            </span>
          </div>
        )}

        {error && (
          <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-700">
            <p>{error}</p>
            {alreadyRegisteredRole && (
              <Link
                to={`/login?role=${alreadyRegisteredRole}`}
                className="mt-1.5 inline-block font-bold text-eco-emerald underline"
              >
                Go to Sign In &rarr;
              </Link>
            )}
            {isAdminAttempt && (
              <Link
                to="/admin/login"
                className="mt-1.5 inline-block font-bold text-eco-emerald underline"
              >
                Go to Separate Admin Portal →
              </Link>
            )}
          </div>
        )}

        <div className="mt-6">
          <GoogleSignInButton
            label={`Continue as ${activeRoleMeta.title} with Google`}
            onClick={handleGoogleRegister}
            loading={googleLoading}
            disabled={submitting || !isFirebaseConfigured}
          />
          <div className="my-5 flex items-center gap-3">
            <div className="h-px flex-1 bg-slate-200" />
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              or register with email &amp; password
            </span>
            <div className="h-px flex-1 bg-slate-200" />
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                {role === 'ngo' ? 'Organization Name' : 'Full Name'}
              </label>
              <input
                type="text"
                name="name"
                required
                value={form.name}
                onChange={handleChange}
                placeholder={
                  role === 'ngo' ? 'GreenTech Refurb Foundation' : 'Aarav Sharma'
                }
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-eco-mint focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Phone Number
              </label>
              <input
                type="tel"
                name="phone"
                required
                value={form.phone}
                onChange={handleChange}
                placeholder="+91 98765 43210"
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-eco-mint focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Email Address (Verification Required)
              </label>
              <input
                type="email"
                name="email"
                required
                value={form.email}
                onChange={handleChange}
                placeholder="contact@example.com"
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-eco-mint focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Password
              </label>
              <input
                type="password"
                name="password"
                required
                value={form.password}
                onChange={handleChange}
                placeholder="Min 6 characters"
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-eco-mint focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
              {role === 'ngo' ? 'Workshop / Collection Center Address' : 'Address'}
            </label>
            <textarea
              name="address"
              rows={2}
              required
              value={form.address}
              onChange={handleChange}
              placeholder="Street, Locality, City, PIN"
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-eco-mint focus:bg-white focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-eco-emerald py-3 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-900 disabled:opacity-60"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Sending Verification Email...
              </>
            ) : (
              <>
                <UserPlus className="h-4 w-4" />
                Create {role.toUpperCase()} Account
              </>
            )}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-slate-600">
          Already have an account?{' '}
          <Link to="/login" className="font-bold text-eco-emerald hover:underline">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}

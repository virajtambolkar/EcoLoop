import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import {
  Shield,
  Loader2,
  LogIn,
  UserPlus,
  ArrowLeft,
  AlertCircle,
  MailCheck,
  RefreshCw,
  ShieldCheck,
  ReceiptText,
  BarChart3,
  Lock,
  CheckCircle2,
  ArrowRight,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import GoogleSignInButton from '../../components/common/GoogleSignInButton';
import SpotlightCard from '../../components/motion/SpotlightCard';
import { GlassNavGroup, GlassNavItem } from '../../components/motion/GlassNavGroup';
import Magnetic from '../../components/motion/Magnetic';

const ADMIN_CAPABILITIES = [
  {
    title: 'NGO Verification Gate',
    desc: 'Audit refurbishment partners before unlocking pickup claiming and marketplace publishing.',
    Icon: ShieldCheck,
  },
  {
    title: 'End-to-End Audit Ledger',
    desc: 'Inspect every e-waste donation, NGO repair trail, marketplace listing, and customer order.',
    Icon: ReceiptText,
  },
  {
    title: 'Circular Impact Telemetry',
    desc: 'Monitor device diversion rates, refurbishment vs. recycling ratios, and platform GMV.',
    Icon: BarChart3,
  },
  {
    title: 'Email-Verified Governance',
    desc: 'Protected by Firebase Authentication email verification and Firestore role-based rules.',
    Icon: Lock,
  },
];

export default function AdminLogin({ defaultTab = 'login' }) {
  const {
    firebaseUser,
    role,
    isEmailVerified,
    loading,
    login,
    loginWithGoogle,
    register,
    resendVerificationEmail,
    requestRolePasswordReset,
    completeRolePasswordReset,
    isFirebaseConfigured,
  } = useAuth();
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState(defaultTab);

  // Sign In state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [needsVerification, setNeedsVerification] = useState(false);
  const [resendMsg, setResendMsg] = useState('');
  const [resending, setResending] = useState(false);
  const [submittingLogin, setSubmittingLogin] = useState(false);
  const [googleLoginLoading, setGoogleLoginLoading] = useState(false);
  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotEmail, setForgotEmail] = useState('');
  const [resetSessionToken, setResetSessionToken] = useState('');
  const [forgotNewPassword, setForgotNewPassword] = useState('');
  const [forgotConfirmPassword, setForgotConfirmPassword] = useState('');
  const [forgotSending, setForgotSending] = useState(false);
  const [forgotFeedback, setForgotFeedback] = useState({ type: '', text: '' });

  // Register state
  const [regForm, setRegForm] = useState({
    name: '',
    email: '',
    phone: '',
    address: '',
    password: '',
    confirmPassword: '',
  });
  const [regError, setRegError] = useState('');
  const [submittingReg, setSubmittingReg] = useState(false);
  const [googleRegLoading, setGoogleRegLoading] = useState(false);
  const [verificationSentTo, setVerificationSentTo] = useState('');

  useEffect(() => {
    setActiveTab(defaultTab);
  }, [defaultTab]);

  const verifiedAdminSession = Boolean(
    isEmailVerified !== undefined ? isEmailVerified : firebaseUser?.emailVerified
  );
  if (!loading && firebaseUser && verifiedAdminSession && role === 'admin') {
    return <Navigate to="/admin" replace />;
  }

  const switchTab = (tab) => {
    setActiveTab(tab);
    setLoginError('');
    setRegError('');
    setNeedsVerification(false);
    setResendMsg('');
    setForgotOpen(false);
    setResetSessionToken('');
    setForgotNewPassword('');
    setForgotConfirmPassword('');
    setForgotFeedback({ type: '', text: '' });
  };

  const handleAdminForgotSubmit = async (e) => {
    e.preventDefault();
    setForgotFeedback({ type: '', text: '' });
    setForgotSending(true);
    try {
      const targetEmail = forgotEmail.trim();
      if (!resetSessionToken) {
        const res = await requestRolePasswordReset(targetEmail, 'admin');
        setResetSessionToken(res.resetSessionToken);
        setForgotFeedback({
          type: 'success',
          text: `Firebase verification link sent to ${targetEmail}. Click the link in your inbox, then enter a new Admin-only password below.`,
        });
      } else {
        if (forgotNewPassword.length < 6) {
          throw new Error('New password must be at least 6 characters.');
        }
        if (forgotNewPassword !== forgotConfirmPassword) {
          throw new Error('Passwords do not match.');
        }
        await completeRolePasswordReset({
          email: targetEmail,
          role: 'admin',
          resetSessionToken,
          newPassword: forgotNewPassword,
        });
        setLoginEmail(targetEmail);
        setLoginPassword('');
        setForgotOpen(false);
        setResetSessionToken('');
        setForgotNewPassword('');
        setForgotConfirmPassword('');
        setResendMsg(
          'Admin password updated! Sign in with your new Admin password.'
        );
      }
    } catch (err) {
      setForgotFeedback({
        type: 'error',
        text:
          err.message?.replace('Firebase: ', '') ||
          'Could not complete Admin password reset.',
      });
    } finally {
      setForgotSending(false);
    }
  };

  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    setLoginError('');
    setResendMsg('');
    setNeedsVerification(false);
    setSubmittingLogin(true);

    try {
      await login(loginEmail.trim(), loginPassword, { portal: 'admin' });
      navigate('/admin', { replace: true });
    } catch (err) {
      if (err.code === 'auth/email-not-verified') {
        setNeedsVerification(true);
      }
      setLoginError(
        err.message?.replace('Firebase: ', '') ||
          'Invalid administrator credentials.'
      );
    } finally {
      setSubmittingLogin(false);
    }
  };

  const handleAdminGoogleAuth = async (mode) => {
    const isRegMode = mode === 'register';
    if (isRegMode) {
      setRegError('');
      setGoogleRegLoading(true);
    } else {
      setLoginError('');
      setResendMsg('');
      setNeedsVerification(false);
      setGoogleLoginLoading(true);
    }

    try {
      await loginWithGoogle({
        portal: 'admin',
        defaultRole: isRegMode ? 'admin' : null,
        allowRoleReregister: isRegMode,
        name: isRegMode ? regForm.name.trim() : '',
        phone: isRegMode ? regForm.phone.trim() : '',
        address: isRegMode ? regForm.address.trim() : '',
      });
      navigate('/admin', { replace: true });
    } catch (err) {
      const msg =
        err.message?.replace('Firebase: ', '') ||
        'Google authentication failed for Admin Portal.';
      if (isRegMode) {
        setRegError(msg);
      } else {
        setLoginError(msg);
      }
    } finally {
      if (isRegMode) {
        setGoogleRegLoading(false);
      } else {
        setGoogleLoginLoading(false);
      }
    }
  };

  const handleResend = async () => {
    setResendMsg('');
    setResending(true);
    try {
      const res = await resendVerificationEmail(
        loginEmail.trim(),
        loginPassword,
        'admin'
      );
      if (res.alreadyVerified) {
        setNeedsVerification(false);
        setLoginError('');
        setResendMsg('Your email is already verified! Click Enter Admin Portal.');
      } else {
        setResendMsg(
          `Verification link re-sent to ${loginEmail.trim()}. Check your inbox or spam folder.`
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

  const handleRegChange = (e) => {
    setRegForm((prev) => ({ ...prev, [e.target.name]: e.target.value }));
  };

  const handleRegisterSubmit = async (e) => {
    e.preventDefault();
    setRegError('');

    if (regForm.password.length < 6) {
      setRegError('Password must be at least 6 characters.');
      return;
    }
    if (regForm.password !== regForm.confirmPassword) {
      setRegError('Passwords do not match.');
      return;
    }

    setSubmittingReg(true);
    try {
      const res = await register({
        name: regForm.name,
        email: regForm.email.trim(),
        password: regForm.password,
        role: 'admin',
        phone: regForm.phone,
        address: regForm.address,
      });
      setVerificationSentTo(res.email);
      setLoginEmail(res.email);
      setRegForm({
        name: '',
        email: '',
        phone: '',
        address: '',
        password: '',
        confirmPassword: '',
      });
    } catch (err) {
      setRegError(
        err.message?.replace('Firebase: ', '') ||
          'Admin registration failed. Please check your details.'
      );
    } finally {
      setSubmittingReg(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 pt-10 text-white">
      {/* Top Bar */}
      <header className="border-b border-slate-800/80 bg-slate-950/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-eco-emerald text-emerald-300 shadow-sm">
              <Shield className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-extrabold tracking-tight text-white">
                EcoLoop <span className="text-eco-mint">Admin Portal</span>
              </p>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Governance &amp; Compliance Hub
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Link
              to="/marketplace"
              className="hidden rounded-xl border border-slate-800 bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-300 transition hover:border-slate-700 hover:text-white sm:inline-flex"
            >
              View Marketplace
            </Link>
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-300 transition hover:border-eco-mint/40 hover:text-eco-mint"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Public Portal
            </Link>
          </div>
        </div>
      </header>

      {/* Main Landing + Auth Split */}
      <div className="relative overflow-hidden">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_left,_rgba(16,185,129,0.16),_transparent_50%)]" />
        <div className="relative mx-auto grid max-w-7xl items-start gap-10 px-4 py-12 sm:px-6 lg:grid-cols-12 lg:py-16 lg:px-8">
          {/* Left: Admin Governance Landing */}
          <div className="lg:col-span-7">
            <span className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-1.5 text-xs font-bold uppercase tracking-wider text-eco-mint">
              <ShieldCheck className="h-3.5 w-3.5" />
              EcoLoop Governance &amp; Trust Console
            </span>

            <h1 className="mt-5 text-3xl font-extrabold tracking-tight text-white sm:text-4xl lg:text-5xl">
              Platform Oversight for{' '}
              <span className="text-eco-mint">Verified Circular Tech.</span>
            </h1>

            <p className="mt-4 max-w-2xl text-sm leading-relaxed text-slate-300 sm:text-base">
              Welcome to the EcoLoop Administrator Portal. Verify refurbishment NGO
              partners, audit end-to-end e-waste donations and marketplace orders,
              and safeguard platform integrity across the circular electronics
              lifecycle.
            </p>

            {/* Capability Grid */}
            <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2">
              {ADMIN_CAPABILITIES.map(({ title, desc, Icon }) => (
                <SpotlightCard
                  key={title}
                  dark
                  className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5 transition hover:border-emerald-500/40"
                >
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/10 text-eco-mint">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h2 className="mt-3.5 text-sm font-bold text-white">{title}</h2>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                    {desc}
                  </p>
                </SpotlightCard>
              ))}
            </div>

            {/* Admin Onboarding Steps */}
            <div className="mt-8 rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
              <p className="text-xs font-bold uppercase tracking-wider text-eco-mint">
                Administrator Access Workflow
              </p>
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-xl bg-slate-950/70 p-3">
                  <p className="text-[11px] font-bold text-emerald-400">
                    Step 01 • Register
                  </p>
                  <p className="mt-1 text-xs text-slate-300">
                    Create an Admin profile via the Register tab.
                  </p>
                </div>
                <div className="rounded-xl bg-slate-950/70 p-3">
                  <p className="text-[11px] font-bold text-sky-400">
                    Step 02 • Verify Email
                  </p>
                  <p className="mt-1 text-xs text-slate-300">
                    Confirm your email via the Firebase verification link.
                  </p>
                </div>
                <div className="rounded-xl bg-slate-950/70 p-3">
                  <p className="text-[11px] font-bold text-amber-300">
                    Step 03 • Govern
                  </p>
                  <p className="mt-1 text-xs text-slate-300">
                    Access Admin Home, NGO Queue, and Audit Logs.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Right: Sign In / Register Card */}
          <div className="lg:col-span-5">
            <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-2xl sm:p-8">
              {/* Tabs */}
              <GlassNavGroup
                hoverLayoutId="admin-auth-hover"
                activeLayoutId="admin-auth-active"
                variant="dark"
                className="grid grid-cols-2 gap-1.5 rounded-xl border border-slate-800 bg-slate-950 p-1"
              >
                <GlassNavItem
                  id="login"
                  isActive={activeTab === 'login'}
                  roundedClass="rounded-lg"
                >
                  <button
                    type="button"
                    onClick={() => switchTab('login')}
                    className={`flex w-full items-center justify-center gap-1.5 py-2.5 text-xs font-bold transition-colors ${
                      activeTab === 'login'
                        ? 'text-slate-950'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <LogIn className="h-3.5 w-3.5" />
                    <span>Admin Sign In</span>
                  </button>
                </GlassNavItem>
                <GlassNavItem
                  id="register"
                  isActive={activeTab === 'register'}
                  roundedClass="rounded-lg"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setVerificationSentTo('');
                      switchTab('register');
                    }}
                    className={`flex w-full items-center justify-center gap-1.5 py-2.5 text-xs font-bold transition-colors ${
                      activeTab === 'register'
                        ? 'text-slate-950'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    <span>Register Admin</span>
                  </button>
                </GlassNavItem>
              </GlassNavGroup>

              {!isFirebaseConfigured && (
                <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                  <span>Firebase keys are missing in client/.env.</span>
                </div>
              )}

              {activeTab === 'login' ? (
                <>
                  <div className="mt-5">
                    <h2 className="text-lg font-extrabold text-white">
                      Sign In to Admin Home
                    </h2>
                    <p className="mt-1 text-xs text-slate-400">
                      Only email-verified Administrator accounts can access the
                      governance console.
                    </p>
                  </div>

                  {loginError && (
                    <div
                      className={`mt-4 rounded-xl border p-3 text-xs font-medium ${
                        needsVerification
                          ? 'border-amber-500/40 bg-amber-500/10 text-amber-200'
                          : 'border-red-500/40 bg-red-500/10 text-red-200'
                      }`}
                    >
                      <p>{loginError}</p>
                      {needsVerification && (
                        <button
                          type="button"
                          onClick={handleResend}
                          disabled={resending}
                          className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-amber-400/20 px-2.5 py-1.5 text-[11px] font-bold text-amber-100 hover:bg-amber-400/30 disabled:opacity-60"
                        >
                          <RefreshCw
                            className={`h-3 w-3 ${resending ? 'animate-spin' : ''}`}
                          />
                          {resending
                            ? 'Sending link...'
                            : 'Resend Verification Email'}
                        </button>
                      )}
                    </div>
                  )}

                  {resendMsg && (
                    <div className="mt-4 flex items-start gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs text-emerald-200">
                      <MailCheck className="mt-0.5 h-4 w-4 shrink-0 text-eco-mint" />
                      <span>{resendMsg}</span>
                    </div>
                  )}

                  {forgotOpen ? (
                    <form onSubmit={handleAdminForgotSubmit} className="mt-5 space-y-4">
                      {forgotFeedback.text && (
                        <div
                          className={`rounded-xl border p-3 text-xs font-medium ${
                            forgotFeedback.type === 'success'
                              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                              : 'border-red-500/40 bg-red-500/10 text-red-200'
                          }`}
                        >
                          {forgotFeedback.text}
                        </div>
                      )}
                      <div>
                        <label className="block text-xs font-semibold uppercase tracking-wide text-slate-400">
                          Registered Admin Email
                        </label>
                        <input
                          type="email"
                          required
                          disabled={Boolean(resetSessionToken)}
                          value={forgotEmail}
                          onChange={(e) => setForgotEmail(e.target.value)}
                          placeholder="admin@ecoloop.org"
                          className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-eco-mint focus:outline-none disabled:opacity-70"
                        />
                      </div>
                      {resetSessionToken && (
                        <>
                          <div>
                            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-400">
                              New Admin Password
                            </label>
                            <input
                              type="password"
                              required
                              minLength={6}
                              value={forgotNewPassword}
                              onChange={(e) => setForgotNewPassword(e.target.value)}
                              placeholder="Min 6 characters"
                              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-eco-mint focus:outline-none"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-400">
                              Confirm New Password
                            </label>
                            <input
                              type="password"
                              required
                              minLength={6}
                              value={forgotConfirmPassword}
                              onChange={(e) => setForgotConfirmPassword(e.target.value)}
                              placeholder="Re-enter new password"
                              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-eco-mint focus:outline-none"
                            />
                          </div>
                        </>
                      )}
                      <button
                        type="submit"
                        disabled={forgotSending}
                        className="flex w-full items-center justify-center gap-2 rounded-xl bg-eco-mint py-3 text-sm font-bold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-60"
                      >
                        {forgotSending ? (
                          <>
                            <Loader2 className="h-4 w-4 animate-spin" />
                            {resetSessionToken ? 'Resetting Admin Password...' : 'Sending Verification Link...'}
                          </>
                        ) : (
                          <>
                            <MailCheck className="h-4 w-4" />
                            {resetSessionToken ? 'Reset Admin Password' : 'Send Firebase Verification Link'}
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
                        className="w-full text-center text-xs font-semibold text-slate-400 hover:text-eco-mint"
                      >
                        &larr; Back to Admin Sign In
                      </button>
                    </form>
                  ) : (
                  <form onSubmit={handleLoginSubmit} className="mt-5 space-y-4">
                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wide text-slate-400">
                        Admin Email
                      </label>
                      <input
                        type="email"
                        required
                        value={loginEmail}
                        onChange={(e) => setLoginEmail(e.target.value)}
                        placeholder="admin@ecoloop.org"
                        className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-eco-mint focus:outline-none"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between">
                        <label className="block text-xs font-semibold uppercase tracking-wide text-slate-400">
                          Password
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            setForgotEmail(loginEmail.trim());
                            setForgotFeedback({ type: '', text: '' });
                            setForgotOpen(true);
                          }}
                          className="text-xs font-semibold text-eco-mint hover:underline"
                        >
                          Forgot password?
                        </button>
                      </div>
                      <input
                        type="password"
                        required
                        value={loginPassword}
                        onChange={(e) => setLoginPassword(e.target.value)}
                        placeholder="••••••••"
                        className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-eco-mint focus:outline-none"
                      />
                    </div>

                    <Magnetic className="w-full">
                      <button
                        type="submit"
                        disabled={submittingLogin || googleLoginLoading}
                        className="flex w-full items-center justify-center gap-2 rounded-xl bg-eco-mint py-3 text-sm font-bold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-60"
                      >
                        {submittingLogin ? (
                          <>
                            <Loader2 className="h-4 w-4 animate-spin" />
                            Verifying Admin...
                          </>
                        ) : (
                          <>
                            <LogIn className="h-4 w-4" />
                            Enter Admin Portal
                          </>
                        )}
                      </button>
                    </Magnetic>
                  </form>
                  )}

                  <div className="my-5 flex items-center gap-3">
                    <div className="h-px flex-1 bg-slate-800" />
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      or
                    </span>
                    <div className="h-px flex-1 bg-slate-800" />
                  </div>

                  <GoogleSignInButton
                    variant="dark"
                    label="Sign in with Google"
                    onClick={() => handleAdminGoogleAuth('login')}
                    loading={googleLoginLoading}
                    disabled={submittingLogin || !isFirebaseConfigured}
                  />
                </>
              ) : verificationSentTo ? (
                <div className="mt-6 text-center">
                  <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/15 text-eco-mint">
                    <MailCheck className="h-7 w-7" />
                  </div>
                  <h2 className="mt-4 text-xl font-extrabold text-white">
                    Verify Your Email First
                  </h2>
                  <p className="mt-2 text-xs leading-relaxed text-slate-300">
                    Firebase Authentication has sent a verification link to{' '}
                    <strong className="text-white">{verificationSentTo}</strong>.
                    Click the link in your inbox (or spam folder) to verify your
                    email before signing into the Admin Portal.
                  </p>

                  <div className="mt-4 flex items-center justify-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-200">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-eco-mint" />
                    <span>
                      Admin access remains locked until email verification completes.
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setVerificationSentTo('');
                      switchTab('login');
                    }}
                    className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-eco-mint py-3 text-sm font-bold text-slate-950 transition hover:bg-emerald-400"
                  >
                    I&apos;ve Verified My Email — Go to Sign In
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              ) : (
                <>
                  <div className="mt-5">
                    <h2 className="text-lg font-extrabold text-white">
                      Register New Admin Account
                    </h2>
                    <p className="mt-1 text-xs text-slate-400">
                      Creates an Admin profile and sends a Firebase email
                      verification link before allowing login.
                    </p>
                  </div>

                  {regError && (
                    <div className="mt-4 rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-xs font-medium text-red-200">
                      {regError}
                    </div>
                  )}

                  <form onSubmit={handleRegisterSubmit} className="mt-5 space-y-3.5">
                    <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                      <div>
                        <label className="block text-xs font-semibold uppercase tracking-wide text-slate-400">
                          Full Name
                        </label>
                        <input
                          type="text"
                          name="name"
                          required
                          value={regForm.name}
                          onChange={handleRegChange}
                          placeholder="Viraj Tambolkar"
                          className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-eco-mint focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold uppercase tracking-wide text-slate-400">
                          Phone
                        </label>
                        <input
                          type="tel"
                          name="phone"
                          required
                          value={regForm.phone}
                          onChange={handleRegChange}
                          placeholder="+91 98000 00000"
                          className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-eco-mint focus:outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wide text-slate-400">
                        Admin Email (Verification Required)
                      </label>
                      <input
                        type="email"
                        name="email"
                        required
                        value={regForm.email}
                        onChange={handleRegChange}
                        placeholder="admin@ecoloop.org"
                        className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-eco-mint focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wide text-slate-400">
                        Governance Office / Address
                      </label>
                      <input
                        type="text"
                        name="address"
                        required
                        value={regForm.address}
                        onChange={handleRegChange}
                        placeholder="EcoLoop Admin HQ"
                        className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-eco-mint focus:outline-none"
                      />
                    </div>

                    <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                      <div>
                        <label className="block text-xs font-semibold uppercase tracking-wide text-slate-400">
                          Password
                        </label>
                        <input
                          type="password"
                          name="password"
                          required
                          value={regForm.password}
                          onChange={handleRegChange}
                          placeholder="Min 6 chars"
                          className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-eco-mint focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold uppercase tracking-wide text-slate-400">
                          Confirm Password
                        </label>
                        <input
                          type="password"
                          name="confirmPassword"
                          required
                          value={regForm.confirmPassword}
                          onChange={handleRegChange}
                          placeholder="Repeat password"
                          className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-eco-mint focus:outline-none"
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={submittingReg || googleRegLoading}
                      className="flex w-full items-center justify-center gap-2 rounded-xl bg-eco-mint py-3 text-sm font-bold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-60"
                    >
                      {submittingReg ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Sending Verification Link...
                        </>
                      ) : (
                        <>
                          <UserPlus className="h-4 w-4" />
                          Register Admin &amp; Verify Email
                        </>
                      )}
                    </button>
                  </form>

                  <div className="my-5 flex items-center gap-3">
                    <div className="h-px flex-1 bg-slate-800" />
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      or
                    </span>
                    <div className="h-px flex-1 bg-slate-800" />
                  </div>

                  <GoogleSignInButton
                    variant="dark"
                    label="Register Admin with Google"
                    onClick={() => handleAdminGoogleAuth('register')}
                    loading={googleRegLoading}
                    disabled={submittingReg || !isFirebaseConfigured}
                  />
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

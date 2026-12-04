import { createContext, useContext, useEffect, useState } from 'react';
import axios from 'axios';
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithCustomToken,
  signInWithPopup,
  GoogleAuthProvider,
  EmailAuthProvider,
  reauthenticateWithCredential,
  sendPasswordResetEmail,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  signOut,
} from 'firebase/auth';
import { auth, isFirebaseConfigured } from '../firebase/config';
import { getUserProfile } from '../firebase/firestoreHelpers';

const API_BASE = import.meta.env?.VITE_API_BASE_URL || '';

const AuthContext = createContext(null);

const ROLE_LABELS = {
  donor: 'Donor',
  ngo: 'NGO',
  customer: 'Buyer',
  admin: 'Admin',
};

function makeAuthError(message, code, extra = {}) {
  const err = new Error(message);
  if (code) err.code = code;
  Object.assign(err, extra);
  return err;
}

function unwrapAxiosError(err, fallbackMsg) {
  const data = err?.response?.data;
  if (data?.error) {
    return makeAuthError(data.error, data.code, {
      actualRole: data.actualRole,
      expectedRole: data.expectedRole,
      verifyPrimaryToken: data.verifyPrimaryToken,
      role: data.role,
    });
  }
  return err?.message ? err : new Error(fallbackMsg);
}

async function resolveVerifiedSession(user) {
  if (!user) return false;
  if (user.emailVerified) return true;
  try {
    const tokenResult = await user.getIdTokenResult();
    return Boolean(tokenResult?.claims?.ecoloopVerified === true);
  } catch {
    return false;
  }
}

export function AuthProvider({ children }) {
  const [firebaseUser, setFirebaseUser] = useState(null);
  const [userProfile, setUserProfile] = useState(null);
  const [isEmailVerified, setIsEmailVerified] = useState(false);
  const [loading, setLoading] = useState(true);

  const refreshProfile = async (uid) => {
    const targetUid = uid || firebaseUser?.uid;
    if (!targetUid || !isFirebaseConfigured) return null;
    try {
      const profile = await getUserProfile(targetUid);
      setUserProfile(profile);
      return profile;
    } catch (err) {
      console.error('[AuthContext] Error fetching user profile:', err);
      return null;
    }
  };

  useEffect(() => {
    if (!isFirebaseConfigured || !auth) {
      setLoading(false);
      return () => {};
    }

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (user) {
        const verified = await resolveVerifiedSession(user);
        if (verified) {
          setFirebaseUser(user);
          setIsEmailVerified(true);
          try {
            const profile = await getUserProfile(user.uid);
            setUserProfile((prev) =>
              profile || (prev?.uid === user.uid ? prev : null)
            );
          } catch (err) {
            console.error('[AuthContext] Failed to load Firestore profile:', err);
            setUserProfile(null);
          }
          setLoading(false);
          return;
        }
      }

      // Block unverified accounts from entering any authenticated session state
      setFirebaseUser(null);
      setUserProfile(null);
      setIsEmailVerified(false);
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  const assertPortalAccess = async (profile, portal, expectedRole = null) => {
    if (portal === 'admin' && profile.role !== 'admin') {
      await signOut(auth);
      throw new Error(
        'Access denied. This portal is restricted to EcoLoop Administrators.'
      );
    }

    if (portal === 'user' && profile.role === 'admin') {
      await signOut(auth);
      throw makeAuthError(
        'Administrator accounts must sign in through the dedicated Admin Portal.',
        'auth/admin-use-admin-portal'
      );
    }

    if (expectedRole && profile.role !== expectedRole) {
      await signOut(auth);
      const actualLabel = ROLE_LABELS[profile.role] || profile.role;
      const expectedLabel = ROLE_LABELS[expectedRole] || expectedRole;
      throw makeAuthError(
        `Category mismatch: These credentials belong to a ${actualLabel} account, not ${expectedLabel}. Switch to the ${actualLabel} tab to sign in.`,
        'auth/role-mismatch',
        { actualRole: profile.role, expectedRole }
      );
    }
  };

  const dispatchVerificationViaPrimaryToken = async (verifyPrimaryToken) => {
    const vCred = await signInWithCustomToken(auth, verifyPrimaryToken);
    try {
      await sendEmailVerification(vCred.user);
    } catch (err) {
      if (err?.code === 'auth/too-many-requests') {
        throw makeAuthError(
          'A Firebase verification link was already sent moments ago. Please check your inbox or wait 60 seconds before requesting another.',
          'auth/too-many-requests'
        );
      }
      throw err;
    } finally {
      await signOut(auth);
      setFirebaseUser(null);
      setUserProfile(null);
      setIsEmailVerified(false);
    }
  };

  const login = async (
    email,
    password,
    { portal = 'user', expectedRole = null } = {}
  ) => {
    if (!isFirebaseConfigured || !auth) {
      throw new Error(
        'Firebase is not configured. Please add your keys to client/.env.'
      );
    }

    const effectiveRole = portal === 'admin' ? 'admin' : expectedRole;

    let resData;
    try {
      const res = await axios.post(`${API_BASE}/api/auth/role-login`, {
        email: email.trim(),
        password,
        expectedRole: effectiveRole,
        portal,
      });
      resData = res.data;
    } catch (err) {
      throw unwrapAxiosError(err, 'Invalid email or password.');
    }

    if (resData?.customToken) {
      const cred = await signInWithCustomToken(auth, resData.customToken);
      const profile = resData.profile || (await getUserProfile(cred.user.uid));
      if (!profile) {
        await signOut(auth);
        throw new Error('No user profile found in Firestore.');
      }
      await assertPortalAccess(profile, portal, expectedRole);
      setFirebaseUser(cred.user);
      setUserProfile(profile);
      setIsEmailVerified(true);
      return { user: cred.user, profile };
    }

    // Fallback for legacy primary Auth accounts (auto-seeds isolated hash once)
    const cred = await signInWithEmailAndPassword(auth, email.trim(), password);

    if (!cred.user.emailVerified) {
      await signOut(auth);
      throw makeAuthError(
        'Your email address is not verified yet. Please check your inbox and verify your email before signing in.',
        'auth/email-not-verified'
      );
    }

    const targetLoginRole = expectedRole || resData?.role || null;
    let activeUser = cred.user;
    let profile = null;

    try {
      const idToken = await cred.user.getIdToken();
      const seedRes = await axios.post(
        `${API_BASE}/api/auth/seed-role-account`,
        { role: targetLoginRole, password },
        { headers: { Authorization: `Bearer ${idToken}` } }
      );
      if (seedRes.data?.customToken) {
        const isoCred = await signInWithCustomToken(auth, seedRes.data.customToken);
        activeUser = isoCred.user;
      }
      if (seedRes.data?.profile) {
        profile = seedRes.data.profile;
      }
    } catch {
      // Fall back to direct Firestore profile lookup below
    }

    if (!profile) {
      profile = await getUserProfile(activeUser.uid);
    }
    if (!profile) {
      await signOut(auth);
      throw new Error(
        'No user profile found in Firestore. Please complete registration or contact support.'
      );
    }

    await assertPortalAccess(profile, portal, expectedRole);

    setFirebaseUser(activeUser);
    setUserProfile(profile);
    setIsEmailVerified(true);
    return { user: activeUser, profile };
  };

  const completeGoogleServerAuth = async (
    googleUser,
    {
      portal = 'user',
      expectedRole = null,
      defaultRole = null,
      mode = 'login',
      name = '',
      phone = '',
      address = '',
    }
  ) => {
    const idToken = await googleUser.getIdToken();
    let resData;
    try {
      const res = await axios.post(
        `${API_BASE}/api/auth/google-role-auth`,
        {
          portal,
          expectedRole,
          defaultRole,
          mode,
          name,
          phone,
          address,
        },
        { headers: { Authorization: `Bearer ${idToken}` } }
      );
      resData = res.data;
    } catch (err) {
      await signOut(auth);
      throw unwrapAxiosError(err, 'Google authentication failed.');
    }

    if (resData?.needsRoleSelection) {
      setFirebaseUser(googleUser);
      setIsEmailVerified(true);
      return {
        user: googleUser,
        profile: null,
        needsRoleSelection: true,
      };
    }

    let activeUser = googleUser;
    if (resData?.customToken) {
      const customCred = await signInWithCustomToken(auth, resData.customToken);
      activeUser = customCred.user;
    }

    const profile =
      resData?.profile || (await getUserProfile(activeUser.uid));
    if (!profile) {
      await signOut(auth);
      throw new Error('Could not load user profile after Google sign-in.');
    }

    await assertPortalAccess(profile, portal, expectedRole);
    setFirebaseUser(activeUser);
    setUserProfile(profile);
    setIsEmailVerified(true);
    return { user: activeUser, profile, isNewUser: mode === 'register' };
  };

  const loginWithGoogle = async ({
    portal = 'user',
    expectedRole = null,
    defaultRole = null,
    allowRoleReregister = false,
    name = '',
    phone = '',
    address = '',
  } = {}) => {
    if (!isFirebaseConfigured || !auth) {
      throw new Error(
        'Firebase is not configured. Please add your keys to client/.env.'
      );
    }

    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });

    let cred;
    try {
      cred = await signInWithPopup(auth, provider);
    } catch (err) {
      const code = err?.code || '';
      const mapped = makeAuthError(
        code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request'
          ? 'Google sign-in was cancelled before completing.'
          : code === 'auth/popup-blocked'
          ? 'Browser blocked the Google sign-in popup. Please allow popups and try again.'
          : code === 'auth/operation-not-allowed'
          ? 'Google Sign-In is not enabled in Firebase Console yet.'
          : code === 'auth/unauthorized-domain'
          ? 'This domain is not authorized for Google Sign-In in Firebase settings.'
          : code === 'auth/account-exists-with-different-credential'
          ? 'An account already exists with this email using another sign-in method.'
          : err?.message || 'Google sign-in failed. Please try again.',
        code
      );
      throw mapped;
    }

    if (!cred.user?.emailVerified) {
      await signOut(auth);
      throw new Error('Your Google account email must be verified to access EcoLoop.');
    }

    return completeGoogleServerAuth(cred.user, {
      portal,
      expectedRole,
      defaultRole,
      mode: allowRoleReregister ? 'register' : 'login',
      name,
      phone,
      address,
    });
  };

  const completeGoogleRegistration = async ({
    role,
    phone = '',
    address = '',
  }) => {
    if (!isFirebaseConfigured || !auth) {
      throw new Error('Firebase is not configured.');
    }
    const activeUser = auth.currentUser || firebaseUser;
    if (!activeUser) {
      throw new Error(
        'Google session expired. Please click Continue with Google again.'
      );
    }
    if (!['donor', 'ngo', 'customer'].includes(role)) {
      throw new Error('Please choose a valid EcoLoop portal role.');
    }

    return completeGoogleServerAuth(activeUser, {
      portal: 'user',
      defaultRole: role,
      expectedRole: role,
      mode: 'register',
      name:
        activeUser.displayName ||
        activeUser.email?.split('@')[0] ||
        'EcoLoop User',
      phone: phone || activeUser.phoneNumber || '',
      address,
    });
  };

  const resendVerificationEmail = async (email, password, targetRole = null) => {
    if (!isFirebaseConfigured || !auth) {
      throw new Error('Firebase is not configured.');
    }

    if (targetRole) {
      let resData;
      try {
        const res = await axios.post(
          `${API_BASE}/api/auth/resend-role-verification`,
          { email: email.trim(), password, role: targetRole }
        );
        resData = res.data;
      } catch (err) {
        throw unwrapAxiosError(err, 'Could not resend verification email.');
      }

      if (resData?.alreadyVerified) {
        return { alreadyVerified: true };
      }
      if (resData?.verifyPrimaryToken) {
        await dispatchVerificationViaPrimaryToken(resData.verifyPrimaryToken);
        return { sent: true };
      }
    }

    const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
    try {
      if (cred.user.emailVerified) {
        return { alreadyVerified: true };
      }
      await sendEmailVerification(cred.user);
      return { sent: true };
    } finally {
      if (!cred.user.emailVerified) {
        await signOut(auth);
      }
    }
  };

  const register = async ({ name, email, password, role, phone, address }) => {
    if (!isFirebaseConfigured || !auth) {
      throw new Error(
        'Firebase is not configured. Please add your keys to client/.env.'
      );
    }

    const cleanEmail = email.trim();

    try {
      const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
      const idToken = await cred.user.getIdToken();
      await axios.post(
        `${API_BASE}/api/auth/register-role`,
        {
          primaryUidFromNewAuth: cred.user.uid,
          email: cleanEmail,
          password,
          role,
          name,
          phone,
          address,
        },
        { headers: { Authorization: `Bearer ${idToken}` } }
      );
      await sendEmailVerification(cred.user);
      await signOut(auth);
      setFirebaseUser(null);
      setUserProfile(null);
      setIsEmailVerified(false);
      return {
        verificationSent: true,
        email: cleanEmail,
        reregistered: false,
        role,
      };
    } catch (createErr) {
      if (createErr?.code !== 'auth/email-already-in-use') {
        throw unwrapAxiosError(createErr, 'Registration failed.');
      }

      // Existing Firebase Auth email registering a separate role + separate password!
      let regData;
      try {
        const res = await axios.post(`${API_BASE}/api/auth/register-role`, {
          email: cleanEmail,
          password,
          role,
          name,
          phone,
          address,
        });
        regData = res.data;
      } catch (apiErr) {
        throw unwrapAxiosError(
          apiErr,
          'Could not register this email for the selected role.'
        );
      }

      if (regData?.verifyPrimaryToken) {
        await dispatchVerificationViaPrimaryToken(regData.verifyPrimaryToken);
      }

      return {
        verificationSent: true,
        email: cleanEmail,
        reregistered: Boolean(regData?.reregistered),
        role,
      };
    }
  };

  const updateMyProfile = async ({ name, phone, address, location }) => {
    if (!isFirebaseConfigured || !auth?.currentUser) {
      throw new Error('You must be signed in to update your profile.');
    }
    const idToken = await auth.currentUser.getIdToken();
    const res = await axios.post(
      `${API_BASE}/api/auth/update-profile`,
      { name, phone, address, location },
      { headers: { Authorization: `Bearer ${idToken}` } }
    );
    const updatedProfile =
      res.data?.profile || (await getUserProfile(auth.currentUser.uid));
    setUserProfile(updatedProfile);
    return res.data;
  };

  const changeUserPassword = async (currentPassword, newPassword) => {
    if (!isFirebaseConfigured || !auth?.currentUser) {
      throw new Error('You must be signed in to change your password.');
    }
    const user = auth.currentUser;

    if (!currentPassword) {
      throw new Error(
        'Please enter your current password to verify your identity.'
      );
    }
    if (!newPassword || newPassword.length < 6) {
      throw new Error('New password must be at least 6 characters long.');
    }
    if (currentPassword === newPassword) {
      throw new Error('New password must be different from your current password.');
    }

    const idToken = await user.getIdToken();
    try {
      await axios.post(
        `${API_BASE}/api/auth/change-role-password`,
        { currentPassword, newPassword },
        { headers: { Authorization: `Bearer ${idToken}` } }
      );
      return { ok: true };
    } catch (err) {
      const code = err?.response?.data?.code;
      if (code === 'auth/requires-legacy-reauth') {
        const hasPwdProvider = Array.isArray(user.providerData) &&
          user.providerData.some((p) => p.providerId === 'password');
        if (!user.email || !hasPwdProvider) {
          throw new Error(
            'This role account currently signs in via Google without an email password. Sign out and use "Forgot password?" on the Login page under this category tab to set a dedicated password.'
          );
        }
        const cred = EmailAuthProvider.credential(user.email, currentPassword);
        try {
          await reauthenticateWithCredential(user, cred);
        } catch {
          throw new Error(
            'Current password is incorrect. Password was not changed.'
          );
        }
        const seedRes = await axios.post(
          `${API_BASE}/api/auth/seed-role-account`,
          { role: err.response.data.role || userProfile?.role, password: currentPassword },
          { headers: { Authorization: `Bearer ${idToken}` } }
        );
        let targetUser = user;
        let activeToken = idToken;
        if (seedRes.data?.customToken) {
          const isoCred = await signInWithCustomToken(auth, seedRes.data.customToken);
          targetUser = isoCred.user;
          activeToken = await targetUser.getIdToken();
          setFirebaseUser(targetUser);
          if (seedRes.data?.profile) {
            setUserProfile(seedRes.data.profile);
          }
        }
        await axios.post(
          `${API_BASE}/api/auth/change-role-password`,
          { currentPassword, newPassword },
          { headers: { Authorization: `Bearer ${activeToken}` } }
        );
        return { ok: true };
      }
      throw unwrapAxiosError(err, 'Failed to change password.');
    }
  };

  const requestRolePasswordReset = async (email, targetRole) => {
    if (!isFirebaseConfigured || !auth) {
      throw new Error('Firebase is not configured.');
    }
    const cleanEmail = String(email || '').trim();
    if (!cleanEmail || !targetRole) {
      throw new Error('Email and account category are required.');
    }

    let data;
    try {
      const res = await axios.post(`${API_BASE}/api/auth/request-role-reset`, {
        email: cleanEmail,
        role: targetRole,
      });
      data = res.data;
    } catch (err) {
      throw unwrapAxiosError(err, 'Could not start password reset.');
    }

    if (data?.verifyPrimaryToken) {
      await dispatchVerificationViaPrimaryToken(data.verifyPrimaryToken);
    }

    return {
      resetSessionToken: data.resetSessionToken,
      email: cleanEmail,
      role: targetRole,
    };
  };

  const completeRolePasswordReset = async ({
    email,
    role: targetRole,
    resetSessionToken,
    newPassword,
  }) => {
    if (!isFirebaseConfigured) {
      throw new Error('Firebase is not configured.');
    }
    try {
      const res = await axios.post(`${API_BASE}/api/auth/complete-role-reset`, {
        email: String(email || '').trim(),
        role: targetRole,
        resetSessionToken,
        newPassword,
      });
      return res.data;
    } catch (err) {
      throw unwrapAxiosError(err, 'Could not complete password reset.');
    }
  };

  const resetPassword = async (email) => {
    if (!isFirebaseConfigured || !auth) {
      throw new Error(
        'Firebase is not configured. Please add your keys to client/.env.'
      );
    }
    const cleanEmail = String(email || '').trim();
    if (!cleanEmail) {
      throw new Error('Please enter your registered email address.');
    }
    await sendPasswordResetEmail(auth, cleanEmail);
    return { sent: true, email: cleanEmail };
  };

  const logout = async () => {
    if (!auth) return;
    await signOut(auth);
    setFirebaseUser(null);
    setUserProfile(null);
    setIsEmailVerified(false);
  };

  const value = {
    firebaseUser,
    userProfile,
    role: userProfile?.role || null,
    isVerified: Boolean(userProfile?.isVerified),
    isEmailVerified,
    loading,
    isFirebaseConfigured,
    login,
    loginWithGoogle,
    completeGoogleRegistration,
    register,
    resendVerificationEmail,
    updateMyProfile,
    changeUserPassword,
    requestRolePasswordReset,
    completeRolePasswordReset,
    resetPassword,
    logout,
    refreshProfile,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside an AuthProvider');
  }
  return ctx;
}

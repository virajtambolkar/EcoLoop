import { Navigate, useLocation } from 'react-router-dom';
import { Loader2, ShieldAlert } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

const ROLE_HOME = {
  donor: '/donor',
  ngo: '/ngo',
  customer: '/marketplace',
  admin: '/admin',
};

export default function ProtectedRoute({
  children,
  allowedRoles,
  loginPath = '/login',
  allowUnauthenticated = false,
}) {
  const { firebaseUser, userProfile, role, isEmailVerified, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3">
        <Loader2 className="h-8 w-8 animate-spin text-eco-emerald" />
        <p className="text-sm font-medium text-slate-500">
          Verifying your EcoLoop session...
        </p>
      </div>
    );
  }

  if (allowUnauthenticated) {
    if (firebaseUser && userProfile && allowedRoles && !allowedRoles.includes(role)) {
      const redirectPath = ROLE_HOME[role] || '/';
      return <Navigate to={redirectPath} replace />;
    }
    return children;
  }

  const verifiedSession = Boolean(
    isEmailVerified !== undefined ? isEmailVerified : firebaseUser?.emailVerified
  );
  if (!firebaseUser || !verifiedSession) {
    return <Navigate to={loginPath} state={{ from: location }} replace />;
  }

  if (!userProfile) {
    return (
      <div className="mx-auto my-16 max-w-md rounded-2xl border border-amber-200 bg-amber-50 p-6 text-center">
        <ShieldAlert className="mx-auto h-8 w-8 text-amber-600" />
        <h2 className="mt-3 text-lg font-bold text-slate-900">
          Profile Not Found
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Your Firebase Auth account is active, but no Firestore profile exists in{' '}
          <code className="rounded bg-amber-100 px-1 py-0.5 text-xs">users</code>.
          Please register or contact an administrator.
        </p>
      </div>
    );
  }

  if (allowedRoles && !allowedRoles.includes(role)) {
    const redirectPath = ROLE_HOME[role] || '/';
    return <Navigate to={redirectPath} replace />;
  }

  return children;
}

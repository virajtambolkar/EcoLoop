import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { MotionConfig } from 'motion/react';
import { AuthProvider } from './context/AuthContext';
import { IslandProvider } from './components/motion/IslandContext';
import DynamicIsland from './components/motion/DynamicIsland';
import PageTransition from './components/motion/PageTransition';
import Navbar from './components/common/Navbar';
import Footer from './components/common/Footer';
import ProtectedRoute from './components/common/ProtectedRoute';
import EcoAssistant from './components/chatbot/EcoAssistant';
import AdminLayout from './components/admin/AdminLayout';

// Public Pages
import Home from './pages/public/Home';
import Marketplace from './pages/public/Marketplace';
import Login from './pages/public/Login';
import Register from './pages/public/Register';
import ProfilePage from './pages/common/ProfilePage';

// Donor Pages
import DonorDashboard from './pages/donor/DonorDashboard';
import DonateDevice from './pages/donor/DonateDevice';
import MyDonations from './pages/donor/MyDonations';

// NGO Pages
import NgoDashboard from './pages/ngo/NgoDashboard';
import PickupRequests from './pages/ngo/PickupRequests';
import RefurbishTracker from './pages/ngo/RefurbishTracker';
import NgoOrders from './pages/ngo/NgoOrders';

// Customer Pages
import ItemDetails from './pages/customer/ItemDetails';
import CustomerOrders from './pages/customer/CustomerOrders';

// Admin Portal Pages (Separate from User Portal)
import AdminLogin from './pages/admin/AdminLogin';
import AdminDashboard from './pages/admin/AdminDashboard';
import AdminStats from './pages/admin/AdminStats';
import VerifyNgos from './pages/admin/VerifyNgos';
import ManageUsers from './pages/admin/ManageUsers';
import AllTransactions from './pages/admin/AllTransactions';

function UserPortalLayout() {
  return (
    <div className="flex min-h-screen flex-col bg-slate-50 pt-12 text-slate-900">
      <Navbar />
      <main className="flex-1">
        <PageTransition />
      </main>
      <Footer />
      <EcoAssistant />
    </div>
  );
}

export default function App() {
  return (
    <MotionConfig
      reducedMotion="user"
      transition={{ type: 'spring', stiffness: 380, damping: 30, mass: 0.8 }}
    >
      <AuthProvider>
        <BrowserRouter>
          <IslandProvider>
            <DynamicIsland />
            <Routes>
          {/* Separate Admin Portal (Own Landing, Auth & Sidebar Shell) */}
          <Route path="/admin/login" element={<AdminLogin defaultTab="login" />} />
          <Route
            path="/admin/register"
            element={<AdminLogin defaultTab="register" />}
          />
          <Route
            path="/admin"
            element={
              <ProtectedRoute allowedRoles={['admin']} loginPath="/admin/login">
                <AdminLayout />
              </ProtectedRoute>
            }
          >
            <Route index element={<AdminDashboard />} />
            <Route path="stats" element={<AdminStats />} />
            <Route path="verify-ngos" element={<VerifyNgos />} />
            <Route path="users" element={<ManageUsers />} />
            <Route path="transactions" element={<AllTransactions />} />
            <Route path="profile" element={<ProfilePage />} />
          </Route>

          {/* User Portal (Public, Donor, NGO, Customer) */}
          <Route element={<UserPortalLayout />}>
            <Route path="/" element={<Home />} />
            <Route
              path="/marketplace"
              element={
                <ProtectedRoute
                  allowUnauthenticated
                  allowedRoles={['customer', 'ngo', 'admin']}
                >
                  <Marketplace />
                </ProtectedRoute>
              }
            />
            <Route
              path="/marketplace/:itemId"
              element={
                <ProtectedRoute
                  allowUnauthenticated
                  allowedRoles={['customer', 'ngo', 'admin']}
                >
                  <ItemDetails />
                </ProtectedRoute>
              }
            />
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />

            {/* Donor Portal */}
            <Route
              path="/donor"
              element={
                <ProtectedRoute allowedRoles={['donor']}>
                  <DonorDashboard />
                </ProtectedRoute>
              }
            />
            <Route
              path="/donor/donate"
              element={
                <ProtectedRoute allowedRoles={['donor']}>
                  <DonateDevice />
                </ProtectedRoute>
              }
            />
            <Route
              path="/donor/donations"
              element={
                <ProtectedRoute allowedRoles={['donor']}>
                  <MyDonations />
                </ProtectedRoute>
              }
            />

            {/* NGO Portal */}
            <Route
              path="/ngo"
              element={
                <ProtectedRoute allowedRoles={['ngo']}>
                  <NgoDashboard />
                </ProtectedRoute>
              }
            />
            <Route
              path="/ngo/pickups"
              element={
                <ProtectedRoute allowedRoles={['ngo']}>
                  <PickupRequests />
                </ProtectedRoute>
              }
            />
            <Route
              path="/ngo/refurbish"
              element={
                <ProtectedRoute allowedRoles={['ngo']}>
                  <RefurbishTracker />
                </ProtectedRoute>
              }
            />
            <Route
              path="/ngo/orders"
              element={
                <ProtectedRoute allowedRoles={['ngo']}>
                  <NgoOrders />
                </ProtectedRoute>
              }
            />

            {/* Customer Portal */}
            <Route
              path="/customer/orders"
              element={
                <ProtectedRoute allowedRoles={['customer']}>
                  <CustomerOrders />
                </ProtectedRoute>
              }
            />

            {/* Shared Profile & Security Tab (Donor, NGO, Customer) */}
            <Route
              path="/profile"
              element={
                <ProtectedRoute allowedRoles={['donor', 'ngo', 'customer']}>
                  <ProfilePage />
                </ProtectedRoute>
              }
            />

            {/* Fallback */}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
          </IslandProvider>
        </BrowserRouter>
      </AuthProvider>
    </MotionConfig>
  );
}

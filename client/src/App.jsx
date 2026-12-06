import React from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { AIControlProvider } from "./context/AIControlContext";
import Navbar from "./components/Navbar";
import AIAssistant from "./components/AIAssistant";
import Home from "./pages/Home";
import MovieDetails from "./pages/MovieDetails";
import MovieShows from "./pages/MovieShows";
import SeatSelection from "./pages/SeatSelection";
import MyBookings from "./pages/MyBookings";
import Favorites from "./pages/Favorites";
import Login from "./pages/Login";
import Register from "./pages/Register";
import AdminDashboard from "./pages/AdminDashboard";
import RegisteredCustomers from "./pages/RegisteredCustomers";
import Canteen from "./pages/Canteen";
import ProfileSettings from "./pages/ProfileSettings";
const ProtectedRoute = ({ children, adminOnly = false }) => {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (adminOnly && user.role !== "admin" && user.role !== "manager") {
    return <Navigate to="/" replace />;
  }
  return children;
};
const AnimatedPage = ({ children }) => (
  <motion.div
    initial={{ opacity: 0, y: 10 }}
    animate={{ opacity: 1, y: 0 }}
    exit={{ opacity: 0, y: -6 }}
    transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
  >
    {children}
  </motion.div>
);
const AppRoutes = () => {
  const location = useLocation();
  return (
    <div className="min-h-screen bg-[#050a0e] text-slate-50 selection:bg-teal-500 selection:text-slate-950">
      <Navbar />
      <main className="pb-20">
        <AnimatePresence mode="wait">
          <Routes location={location} key={location.pathname}>
            <Route path="/" element={<AnimatedPage><Home /></AnimatedPage>} />
            <Route path="/movie/:id" element={<AnimatedPage><MovieDetails /></AnimatedPage>} />
            <Route path="/shows/:movieId" element={<AnimatedPage><MovieShows /></AnimatedPage>} />
            <Route path="/seats/:showId" element={<AnimatedPage><SeatSelection /></AnimatedPage>} />
            <Route path="/login" element={<AnimatedPage><Login /></AnimatedPage>} />
            <Route path="/register" element={<AnimatedPage><Register /></AnimatedPage>} />
            <Route
              path="/bookings"
              element={<ProtectedRoute><AnimatedPage><MyBookings /></AnimatedPage></ProtectedRoute>}
            />
            <Route
              path="/canteen"
              element={<ProtectedRoute><AnimatedPage><Canteen /></AnimatedPage></ProtectedRoute>}
            />
            <Route
              path="/profile"
              element={<ProtectedRoute><AnimatedPage><ProfileSettings /></AnimatedPage></ProtectedRoute>}
            />
            <Route
              path="/favorites"
              element={<ProtectedRoute><AnimatedPage><Favorites /></AnimatedPage></ProtectedRoute>}
            />
            <Route
              path="/admin"
              element={<ProtectedRoute adminOnly><AnimatedPage><AdminDashboard /></AnimatedPage></ProtectedRoute>}
            />
            <Route
              path="/customers"
              element={<ProtectedRoute adminOnly><AnimatedPage><RegisteredCustomers /></AnimatedPage></ProtectedRoute>}
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </AnimatePresence>
      </main>
      <AIAssistant />
    </div>
  );
};
const App = () => (
  <MotionConfig reducedMotion="user">
    <BrowserRouter>
      <AuthProvider>
        <AIControlProvider>
          <AppRoutes />
        </AIControlProvider>
      </AuthProvider>
    </BrowserRouter>
  </MotionConfig>
);
export default App;

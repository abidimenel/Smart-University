import { BrowserRouter, Routes, Route, Navigate, Outlet } from "react-router-dom";
import { AuthProvider, useAuth } from "./auth";
import Layout from "./Layout";
import LoginPage from "./LoginPage";
import ForgotPasswordPage from "./ForgotPasswordPage";
import ChangePasswordPage from "./ChangePasswordPage";
import DashboardPage from "./DashboardPage";
import UsersPage from "./UsersPage";
import AcademicPage from "./AcademicPage";
import ResourcesPage from "./ResourcesPage";
import NeedsPage from "./NeedsPage";
import CalendarPage from "./CalendarPage";
import AuditPage from "./AuditPage";
import SupportsPage from "./SupportsPage";
import MessagesPage from "./MessagesPage";

/** Redirects to /login if not authenticated, or forces password change if required. */
function RequireAuth() {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" />;
  if (user.must_change_password) return <ChangePasswordPage forced />;
  return <Layout />;
}

/** Passes through if user is admin, otherwise redirects home. */
function RequireAdmin() {
  const { user } = useAuth();
  return user?.role === "admin" ? <Outlet /> : <Navigate to="/" />;
}

/** Passes through if user is admin or responsable, otherwise redirects home. */
function RequireStaff() {
  const { user } = useAuth();
  return user && ["admin", "responsable"].includes(user.role) ? <Outlet /> : <Navigate to="/" />;
}

/** Passes through if user is admin, responsable, or enseignant. */
function RequireTeacherOrStaff() {
  const { user } = useAuth();
  return user && ["admin", "responsable", "enseignant"].includes(user.role) ? (
    <Outlet />
  ) : (
    <Navigate to="/" />
  );
}

function AppRoutes() {
  const { user } = useAuth();
  return (
    <Routes>
      <Route
        path="/login"
        element={user ? <Navigate to="/" /> : <LoginPage />}
      />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<ForgotPasswordPage />} />
      <Route element={<RequireAuth />}>
        <Route index element={<DashboardPage />} />
        <Route path="change-password" element={<ChangePasswordPage />} />
        <Route path="calendar" element={<CalendarPage />} />
        <Route path="supports" element={<SupportsPage />} />
        <Route path="messages" element={<MessagesPage />} />
        <Route element={<RequireStaff />}>
          <Route path="academic" element={<AcademicPage />} />
          <Route path="needs" element={<NeedsPage />} />
        </Route>
        <Route element={<RequireTeacherOrStaff />}>
          <Route path="resources" element={<ResourcesPage />} />
        </Route>
        <Route element={<RequireAdmin />}>
          <Route path="users" element={<UsersPage />} />
          <Route path="audit" element={<AuditPage />} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" />} />
    </Routes>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </BrowserRouter>
  );
}

import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { AppLayout, PublicLayout } from './layouts/AppLayout';
import { MarketingLayout } from './layouts/MarketingLayout';
import {
  PermissionRoute,
  ProtectedRoute,
  RoleRoute,
  VerifiedEmailRoute,
} from './components/RouteGuards';
import { useAuth } from './lib/auth';
import {
  AcceptInvitationPage,
  ForgotPasswordPage,
  LoginPage,
  RegisterPage,
  ResetPasswordPage,
  VerifyOtpPage,
} from './features/auth/AuthPages';

import { ProfilePage } from './features/auth/ProfilePage';
import {
  NewTicketPage,
  StudentDashboardPage,
  TicketListPage,
} from './features/tickets/StudentPages';
import { TicketDetailPage } from './features/tickets/TicketDetailPage';
import {
  DepartmentMetricsPage,
  StaffDashboardPage,
  StaffQueuePage,
} from './features/staff/StaffPages';
import {
  AdminAcademicPeriodsPage,
  AdminAuditPage,
  AdminCategoriesPage,
  AdminDashboardPage,
  AdminDepartmentsPage,
  AdminHomeRedirect,
  AdminReportsPage,
  AdminSettingsPage,
  AdminUsersPage,
} from './features/admin/AdminPages';
import { AdminBackupsPage } from './features/admin/AdminBackupsPage';
import { HelpPage, HomePage } from './pages/PublicPages';
import { PrivacyNoticePage, UsageTermsPage } from './pages/LegalPages';
import { ErrorPage } from './pages/ErrorPage';
import { LoadingState } from './components/ui';
import { useVisitTracking } from './lib/visits';

// The visitors dashboard pulls in the charting library; load it on demand.
const AdminVisitorsPage = lazy(() =>
  import('./features/admin/AdminVisitorsPage').then((module) => ({
    default: module.AdminVisitorsPage,
  })),
);

export default function App() {
  // One anonymous page view per navigation, for the admin visitor analytics.
  useVisitTracking();

  return (
    <Routes>
      {/* Marketing homepage */}
      <Route element={<MarketingLayout />}>
        <Route path="/" element={<HomePage />} />
        <Route path="/privacy" element={<PrivacyNoticePage />} />
        <Route path="/terms" element={<UsageTermsPage />} />
        <Route path="/error" element={<ErrorPage status={404} />} />
        <Route path="/error/:code" element={<ErrorPage />} />
        <Route path="*" element={<ErrorPage status={404} />} />
      </Route>

      {/* Auth pages own their full-screen layout and theme control. */}
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route path="/verify-otp" element={<VerifyOtpPage />} />

      {/* Public routes */}
      <Route element={<PublicLayout />}>
        <Route path="/staff-invitation" element={<AcceptInvitationPage />} />
        <Route path="/help" element={<HelpPage />} />
      </Route>

      {/* Authenticated routes */}
      <Route element={<ProtectedRoute />}>
        <Route element={<AppLayout />}>
          <Route path="/profile" element={<ProfilePage />} />

          {/* Student area */}
          <Route element={<RoleRoute roles={['STUDENT']} />}>
            <Route path="/dashboard" element={<StudentDashboardPage />} />
            <Route path="/tickets" element={<TicketListPage />} />
          </Route>

          <Route element={<VerifiedEmailRoute />}>
            <Route path="/tickets/new" element={<NewTicketPage />} />
            <Route path="/tickets/:id" element={<TicketDetailPage />} />
          </Route>

          {/* Staff area */}
          <Route
            element={<RoleRoute roles={['OFFICER', 'DEPARTMENT_HEAD', 'ADMIN', 'SUPER_ADMIN']} />}
          >
            <Route path="/staff" element={<StaffDashboardPage />} />
            <Route path="/staff/queue" element={<StaffQueuePage />} />
            <Route path="/staff/departments/:departmentId" element={<DepartmentMetricsPage />} />
          </Route>

          {/* Administration */}
          <Route element={<RoleRoute roles={['ADMIN', 'SUPER_ADMIN']} />}>
            <Route path="/admin" element={<AdminHomeRedirect />} />
            <Route path="/admin/dashboard" element={<AdminDashboardPage />} />
            <Route path="/admin/departments" element={<AdminDepartmentsPage />} />
            <Route path="/admin/categories" element={<AdminCategoriesPage />} />
            <Route path="/admin/users" element={<AdminUsersPage />} />
            <Route path="/admin/audit" element={<AdminAuditPage />} />
            <Route path="/admin/reports" element={<AdminReportsPage />} />
            <Route path="/admin/settings" element={<AdminSettingsPage />} />
            <Route
              path="/admin/visitors"
              element={
                <Suspense fallback={<LoadingState label="Loading visitors…" />}>
                  <AdminVisitorsPage />
                </Suspense>
              }
            />
          </Route>

          <Route element={<PermissionRoute permission="settings:institution" />}>
            <Route path="/admin/academic" element={<AdminAcademicPeriodsPage />} />
          </Route>

          <Route element={<PermissionRoute permission="system:backup" />}>
            <Route path="/admin/backups" element={<AdminBackupsPage />} />
          </Route>

          <Route element={<PermissionRoute permission="analytics:global" />}>
            <Route path="/analytics" element={<AdminDashboardPage />} />
          </Route>

          <Route path="/home" element={<HomeRedirect />} />
        </Route>
      </Route>
    </Routes>
  );
}

function HomeRedirect() {
  const auth = useAuth();
  if (auth.isLoading) return <LoadingState label="Checking your session…" />;
  if (!auth.isAuthenticated) return <Navigate to="/login" replace />;
  if (auth.hasRole('SUPER_ADMIN') || auth.hasRole('ADMIN')) return <Navigate to="/admin/dashboard" replace />;
  if (auth.isStaff) return <Navigate to="/staff" replace />;
  return <Navigate to="/dashboard" replace />;
}

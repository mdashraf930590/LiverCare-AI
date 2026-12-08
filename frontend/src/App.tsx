import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/layout/AppShell';
import { AuthProvider, useAuth } from './context/AuthContext';
import { DepartmentProvider } from './context/DepartmentContext';
import { ToastProvider } from './context/ToastContext';
import { AICommandCentrePage } from './pages/AICommandCentrePage';
import { AgentMonitorPage } from './pages/AgentMonitorPage';
import { ApprovalCentrePage } from './pages/ApprovalCentrePage';
import { AuditLogsPage } from './pages/AuditLogsPage';
import { BiopsyPage } from './pages/BiopsyPage';
import { ClinicalRecordsPage } from './pages/ClinicalRecordsPage';
import { DocumentManagementPage } from './pages/DocumentManagementPage';
import { EndoscopyPage } from './pages/EndoscopyPage';
import { FollowUpPage } from './pages/FollowUpPage';
import { KnowledgeBasePage } from './pages/KnowledgeBasePage';
import { LoginPage } from './pages/LoginPage';
import { OpdSchedulingPage } from './pages/OpdSchedulingPage';
import { OverviewDashboardPage } from './pages/OverviewDashboardPage';
import { Patient360Page } from './pages/Patient360Page';
import { SettingsPage } from './pages/SettingsPage';
import { TransplantPage } from './pages/TransplantPage';
import { UserManagementPage } from './pages/UserManagementPage';

function ProtectedShell({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
        Verifying LiverCare AI clinical session...
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  return <AppShell>{children}</AppShell>;
}

function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        path="/dashboard"
        element={
          <ProtectedShell>
            <OverviewDashboardPage />
          </ProtectedShell>
        }
      />
      <Route
        path="/clinical-records"
        element={
          <ProtectedShell>
            <ClinicalRecordsPage />
          </ProtectedShell>
        }
      />
      <Route
        path="/users"
        element={
          <ProtectedShell>
            <UserManagementPage />
          </ProtectedShell>
        }
      />
      <Route
        path="/audit-logs"
        element={
          <ProtectedShell>
            <AuditLogsPage />
          </ProtectedShell>
        }
      />
      <Route
        path="/settings"
        element={
          <ProtectedShell>
            <SettingsPage />
          </ProtectedShell>
        }
      />
      <Route
        path="/patient-360"
        element={
          <ProtectedShell>
            <Patient360Page />
          </ProtectedShell>
        }
      />
      <Route
        path="/knowledge-base"
        element={
          <ProtectedShell>
            <KnowledgeBasePage />
          </ProtectedShell>
        }
      />
      <Route
        path="/documents"
        element={
          <ProtectedShell>
            <DocumentManagementPage />
          </ProtectedShell>
        }
      />
      <Route
        path="/ai-command-centre"
        element={
          <ProtectedShell>
            <AICommandCentrePage />
          </ProtectedShell>
        }
      />
      <Route
        path="/agent-monitor"
        element={
          <ProtectedShell>
            <AgentMonitorPage />
          </ProtectedShell>
        }
      />
      <Route
        path="/transplant"
        element={
          <ProtectedShell>
            <TransplantPage />
          </ProtectedShell>
        }
      />
      <Route
        path="/biopsy"
        element={
          <ProtectedShell>
            <BiopsyPage />
          </ProtectedShell>
        }
      />
      <Route
        path="/endoscopy"
        element={
          <ProtectedShell>
            <EndoscopyPage />
          </ProtectedShell>
        }
      />
      <Route
        path="/opd-scheduling"
        element={
          <ProtectedShell>
            <OpdSchedulingPage />
          </ProtectedShell>
        }
      />
      <Route
        path="/follow-up"
        element={
          <ProtectedShell>
            <FollowUpPage />
          </ProtectedShell>
        }
      />
      <Route
        path="/approvals"
        element={
          <ProtectedShell>
            <ApprovalCentrePage />
          </ProtectedShell>
        }
      />
      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <DepartmentProvider>
            <AppRoutes />
          </DepartmentProvider>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  );
}

export default App;

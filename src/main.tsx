import { useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { DemoRoleSelector } from './components/DemoRoleSelector.tsx';
import { DemoWorkspace } from './components/DemoWorkspace.tsx';
import { LoginScreen } from './components/LoginScreen.tsx';
import { AuthProvider, useAuth } from './contexts/AuthContext.tsx';
import { DemoProvider, useDemo } from './contexts/DemoContext.tsx';
import './index.css';

function AuthenticatedEntryGate() {
  const { status, user } = useAuth();
  const {
    mode: demoMode,
    selectedRole,
    sessionId,
    openRoleSelector,
    startDemo,
    exitDemo,
  } = useDemo();

  const isAuthenticated = status === 'authenticated' && Boolean(user);

  useEffect(() => {
    if (isAuthenticated && demoMode !== 'inactive') {
      exitDemo();
    }
  }, [isAuthenticated, demoMode, exitDemo]);

  if (isAuthenticated && user) {
    return <App key={user.firebaseUid} />;
  }

  if (demoMode === 'selecting_role') {
    return (
      <DemoRoleSelector
        onSelectRole={startDemo}
        onBackToLogin={exitDemo}
      />
    );
  }

  if (demoMode === 'active' && selectedRole) {
    return <DemoWorkspace key={`demo-${sessionId}`} />;
  }

  return <LoginScreen onExploreDemo={openRoleSelector} />;
}

createRoot(document.getElementById('root')!).render(
  <DemoProvider>
    <AuthProvider>
      <AuthenticatedEntryGate />
    </AuthProvider>
  </DemoProvider>
);

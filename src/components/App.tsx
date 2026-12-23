import { lazy, useState, useEffect, useCallback } from 'react';
import Login from './Login';
import Sidebar from './Sidebar';
import TopBar from './TopBar';
import PatientSearch from './PatientSearch';
import LogoMark from './LogoMark';
import PatientsPage from './PatientsPage';
import LoginTransition from './LoginTransition';
import ToastContainer from './ToastContainer';
import LazyBoundary from './LazyBoundary';
import IdleSignOut from './IdleSignOut';
import { toast } from '../hooks/useToast';
import { useTodayQueue } from '../hooks/useTodayQueue';
import { api } from '../lib/api';
import { currentIdleState, recordActivity, signOutIdle } from '../lib/idle';
import type { Patient } from '../types/index';
import {
  PreferencesContext,
  defaultPreferences,
  applyPreferences,
  getSmartDefaults,
  type Preferences,
} from '../hooks/usePreferences';

// Loaded when first opened, so the login screen and directory start fast on slow PCs
const SignupPage = lazy(() => import('./SignupPage'));
const DetailPanel = lazy(() => import('./DetailPanel'));
const AddPatientModal = lazy(() => import('./AddPatientModal'));
const QueuePage = lazy(() => import('./QueuePage'));
const DashboardPage = lazy(() => import('./DashboardPage'));
const ChatPage = lazy(() => import('./ChatPage'));
const AuditPage = lazy(() => import('./AuditPage'));
const SettingsPanel = lazy(() => import('./SettingsPanel'));
const AdminPanel = lazy(() => import('./AdminPanel'));
const CalendarPage = lazy(() => import('./CalendarPage'));
const ForceChangePassword = lazy(() => import('./ForceChangePassword'));

export default function App() {
  const [token, setToken] = useState<string | null>(null);
  const [role, setRole] = useState<string | null>(null);
  const [displayName, setDisplayName] = useState<string | null>(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [activeTab, setActiveTab] = useState('directory');
  const [patients, setPatients] = useState<Patient[]>([]);
  const [patientsLoading, setPatientsLoading] = useState(true);
  const [patientsFailed, setPatientsFailed] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [isExpanded, setIsExpanded] = useState(false);
  const [isAddingPatient, setIsAddingPatient] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const [showAdminPanel, setShowAdminPanel] = useState(false);
  const [preferences, setPreferences] = useState<Preferences>(defaultPreferences);
  const [showSignup, setShowSignup] = useState(false);
  const [mustChangePassword, setMustChangePassword] = useState(false);
  const [pendingChangeToken, setPendingChangeToken] = useState<string | null>(null);

  // Apply preferences to DOM whenever they change
  useEffect(() => { applyPreferences(preferences); }, [preferences]);

  // Validate stored token on mount
  useEffect(() => {
    const stored = localStorage.getItem('mediflow_auth_token');
    if (!stored) { setIsLoading(false); return; }
    // The browser was closed or the PC was off for longer than the limit
    if (currentIdleState().status === 'expired') { signOutIdle(); return; }
    fetch('/api/auth/me', { headers: { Authorization: `Bearer ${stored}` } })
      .then(r => r.ok ? r.json() : Promise.reject())
      .then(data => {
        setToken(stored);
        setRole(data.user.role);
        setDisplayName(data.user.display_name || data.user.name || null);
        setIsAuthenticated(true);
        // Load saved preferences
        if (data.user.preferences && Object.keys(data.user.preferences).length > 0) {
          const prefs = { ...defaultPreferences, ...data.user.preferences };
          setPreferences(prefs);
          setActiveTab(prefs.defaultTab);
        } else {
          // First login — apply smart role-based defaults
          const smart = getSmartDefaults(data.user.role);
          const prefs = { ...defaultPreferences, ...smart };
          setPreferences(prefs);
          setActiveTab(prefs.defaultTab);
        }
      })
      .catch(() => localStorage.removeItem('mediflow_auth_token'))
      .finally(() => setIsLoading(false));
  }, []);

  const updatePreferences = useCallback(async (patch: Partial<Preferences>, tok: string) => {
    const updated = { ...preferences, ...patch };
    setPreferences(updated);
    try {
      await fetch('/api/auth/preferences', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` },
        body: JSON.stringify({ preferences: updated }),
      });
    } catch { /* preference save failure is non-critical */ }
  }, [preferences]);

  const handleLoginSuccess = async (newToken: string, opts?: { mustChangePassword?: boolean }) => {
    // First-login forced password change
    if (opts?.mustChangePassword) {
      setPendingChangeToken(newToken);
      setMustChangePassword(true);
      return;
    }
    recordActivity(); // before the token, so other tabs do not see an old time
    localStorage.setItem('mediflow_auth_token', newToken);
    setToken(newToken);
    try {
      const payload = JSON.parse(atob(newToken.split('.')[1]));
      setRole(payload.role || 'staff');
    } catch { setRole('staff'); }
    setIsAuthenticated(true);
    setIsTransitioning(true); // show the loading transition screen
    // Load preferences from /api/auth/me
    try {
      const meData = await api('/api/auth/me', {}, newToken);
      setDisplayName(meData.user.display_name || meData.user.name || null);
      if (meData.user.preferences && Object.keys(meData.user.preferences).length > 0) {
        const prefs = { ...defaultPreferences, ...meData.user.preferences };
        setPreferences(prefs);
        setActiveTab(prefs.defaultTab);
      } else {
        const smart = getSmartDefaults(meData.user.role);
        const prefs = { ...defaultPreferences, ...smart };
        setPreferences(prefs);
        setActiveTab(prefs.defaultTab);
      }
    } catch { /* use defaults */ }
    try { const data = await api('/api/patients', {}, newToken); setPatients(data); }
    catch { /* directory load failure is non-blocking on login */ }
  };

  const handleLogout = () => {
    fetch('/api/auth/logout', { method: 'POST' }).catch(() => { /* the cookie expires with the session */ });
    localStorage.removeItem('mediflow_auth_token');
    setToken(null); setRole(null); setDisplayName(null); setIsAuthenticated(false);
    setPatients([]); setSelectedId(null); setIsExpanded(false); setShowSearch(false);
    setPreferences(defaultPreferences);
  };

  const fetchPatients = useCallback(async () => {
    if (!token) return;
    setPatientsLoading(true);
    try { const data = await api('/api/patients', {}, token); setPatients(data); setPatientsFailed(false); }
    catch { setPatientsFailed(true); toast.error('Could not load the patient list.'); }
    finally { setPatientsLoading(false); }
  }, [token, role]);

  useEffect(() => { if (isAuthenticated && token) fetchPatients(); }, [isAuthenticated, token, fetchPatients]);

  const { queue, refreshQueue } = useTodayQueue(token, activeTab);
  const selectedPatient = patients.find(p => p.id === selectedId) ?? null;

  const openSearch = useCallback(() => {
    setShowSearch(true);
    // Picks up patients added since the list was loaded
    api('/api/patients', {}, token).then(setPatients).catch(() => { /* searches the list already loaded */ });
  }, [token]);

  // Ctrl+K opens the patient search, unless another dialog is open
  useEffect(() => {
    if (!isAuthenticated) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== 'k') return;
      e.preventDefault();
      if (!document.querySelector('[aria-modal="true"], .fixed.inset-0')) openSearch();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isAuthenticated, openSearch]);

  const openPage = (tab: string) => { setActiveTab(tab); setSelectedId(null); setIsExpanded(false); };
  const openPatient = (id: string) => { setActiveTab('directory'); setSelectedId(id); setIsExpanded(false); };

  if (isLoading) return (
    <div role="status" className="flex min-h-screen flex-col items-center justify-center gap-3 bg-bg">
      <LogoMark className="animate-pulse" />
      <span className="text-15 font-semibold text-text">ABCare</span>
      <span className="sr-only">Loading</span>
    </div>
  );

  if (!isAuthenticated) return showSignup
    ? <LazyBoundary><SignupPage onBack={() => setShowSignup(false)} onSignupSuccess={() => { setShowSignup(false); }} /></LazyBoundary>
    : mustChangePassword && pendingChangeToken
      ? <LazyBoundary><ForceChangePassword
          token={pendingChangeToken}
          onChanged={newToken => {
            setMustChangePassword(false);
            handleLoginSuccess(newToken);
            setPendingChangeToken(null);
          }}
        /></LazyBoundary>
      : <Login onLoginSuccess={handleLoginSuccess} onShowSignup={() => setShowSignup(true)} />;

  return (
    <PreferencesContext.Provider value={{ preferences, updatePreferences }}>
      {/* Post-login transition screen — shown for ~1.4s after successful login */}
      {isTransitioning && (
        <LoginTransition
          userName={displayName}
          role={role}
          onDone={() => setIsTransitioning(false)}
        />
      )}
      <div className="flex h-screen overflow-hidden bg-bg text-14 text-text">
        <Sidebar
          activeTab={activeTab}
          setActiveTab={openPage}
          onLogout={handleLogout}
          role={role}
          displayName={displayName}
          sidebarCompact={preferences.sidebarCompact}
          queueCount={queue && queue.filter(q => q.status !== 'done').length}
          onOpenSettings={() => setShowSettings(true)}
          onOpenAdmin={role === 'superadmin' ? () => setShowAdminPanel(true) : undefined}
        />

        {/* Main content */}
        <main className="flex min-w-0 flex-1 flex-col overflow-hidden pb-[88px] md:pb-0">
          <TopBar activeTab={activeTab} onSearch={openSearch} />
          {activeTab === 'directory' && (
            <div className="relative flex min-h-0 flex-1">
              {/* Only hidden while the record is expanded, so its filters and page stay */}
              <div className={isExpanded && selectedPatient ? 'hidden' : 'contents'}>
                <PatientsPage token={token!} role={role} patients={patients} queue={queue} loading={patientsLoading} failed={patientsFailed}
                  selectedId={selectedId} onSelect={p => setSelectedId(p.id)} onAdd={() => setIsAddingPatient(true)} onRefresh={fetchPatients} />
              </div>
              {selectedPatient && (
                // Beside the table on wide screens, over it on small ones
                <div className={`slide-in absolute inset-0 z-10 bg-surface lg:static lg:shrink-0 lg:border-l lg:border-border ${isExpanded ? 'lg:w-full' : 'lg:w-[440px]'}`}>
                  <LazyBoundary><DetailPanel
                    key={selectedPatient.id}
                    patient={selectedPatient}
                    token={token!}
                    role={role}
                    onClose={() => { setSelectedId(null); setIsExpanded(false); }}
                    onRefresh={fetchPatients}
                    isExpanded={isExpanded}
                    onToggleExpand={() => setIsExpanded(e => !e)}
                  /></LazyBoundary>
                </div>
              )}
            </div>
          )}

          {/* key: a page that failed to load must not block the other pages */}
          {activeTab !== 'directory' && <LazyBoundary key={activeTab}>
            {activeTab === 'queue' && token && <QueuePage token={token} role={role} onQueueChanged={refreshQueue} onPatientsChanged={fetchPatients} />}
            {activeTab === 'calendar' && token && <CalendarPage token={token} role={role} />}
            {activeTab === 'dashboard' && token && <DashboardPage token={token} role={role} displayName={displayName} queue={queue} onQueueChanged={refreshQueue} onOpenPage={openPage} onOpenPatient={openPatient} />}
            {activeTab === 'chat' && token && <ChatPage token={token} />}
            {activeTab === 'audit' && token && <AuditPage token={token} />}
          </LazyBoundary>}
        </main>

        {isAddingPatient && token && (
          <LazyBoundary><AddPatientModal token={token} onClose={() => setIsAddingPatient(false)} onSaved={fetchPatients} /></LazyBoundary>
        )}

        {showSearch && (
          <PatientSearch patients={patients} onClose={() => setShowSearch(false)}
            onSelect={p => { setShowSearch(false); openPatient(p.id); }} />
        )}

        {showSettings && token && (
          <LazyBoundary><SettingsPanel token={token} displayName={displayName} onNameChanged={setDisplayName} onClose={() => setShowSettings(false)} /></LazyBoundary>
        )}

        {showAdminPanel && token && role === 'superadmin' && (
          <LazyBoundary><AdminPanel token={token} onPatientsChanged={fetchPatients} onClose={() => setShowAdminPanel(false)} /></LazyBoundary>
        )}

        {token && <IdleSignOut token={token} />}

        {/* Global toast notifications */}
        <ToastContainer />
      </div>
    </PreferencesContext.Provider>
  );
}

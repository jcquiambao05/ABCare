import { lazy, useState, useEffect, useCallback } from 'react';
import Login from './Login';
import Sidebar from './Sidebar';
import TopBar from './TopBar';
import PatientSearch from './PatientSearch';
import LogoMark from './LogoMark';
import PatientsPage from './PatientsPage';
import LoginTransition from './LoginTransition';
import ToastContainer from './ToastContainer';
import UnsavedDialog from './UnsavedDialog';
import LazyBoundary from './LazyBoundary';
import IdleSignOut from './IdleSignOut';
import { toast } from '../hooks/useToast';
import { useTodayQueue } from '../hooks/useTodayQueue';
import { api } from '../lib/api';
import { currentIdleState, currentSession, endSession, signOutIdle, startSession } from '../lib/idle';
import { askUnsaved } from '../lib/unsaved';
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
  const [session, setSession] = useState<string | null>(null);
  const [role, setRole] = useState<string | null>(null);
  const [displayName, setDisplayName] = useState<string | null>(null);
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

  // The Super Admin has its own accent color, see index.css
  useEffect(() => { document.documentElement.setAttribute('data-role', role ?? ''); }, [role]);

  // Continue the session of this browser, if there is one
  useEffect(() => {
    localStorage.removeItem('mediflow_auth_token'); // earlier versions kept the sign in token here
    const stored = currentSession();
    if (!stored) { setIsLoading(false); return; }
    // The browser was closed or the PC was off for longer than the limit
    if (currentIdleState().status === 'expired') { signOutIdle(); return; }
    fetch('/api/auth/me')
      .then(r => r.ok ? r.json() : Promise.reject())
      .then(data => {
        setSession(stored);
        setRole(data.user.role);
        setDisplayName(data.user.display_name || data.user.name || null);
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
      .catch(endSession)
      .finally(() => setIsLoading(false));
  }, []);

  const updatePreferences = useCallback(async (patch: Partial<Preferences>) => {
    const updated = { ...preferences, ...patch };
    setPreferences(updated);
    try {
      const res = await fetch('/api/auth/preferences', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ preferences: updated }),
      });
      if (!res.ok) throw new Error();
    } catch {
      setPreferences(preferences);
      toast.error('The setting was not saved. Try again.');
    }
  }, [preferences]);

  // The answer of the last sign in step
  const handleLoginSuccess = async (data: { user: { id: string; role: string }; mustChangePassword?: boolean; token?: string }) => {
    // First-login forced password change
    if (data.mustChangePassword) {
      setPendingChangeToken(data.token!);
      setMustChangePassword(true);
      return;
    }
    setRole(data.user.role);
    setSession(startSession(data.user.id));
    setIsTransitioning(true); // show the loading transition screen
    // Load preferences from /api/auth/me
    try {
      const meData = await api('/api/auth/me');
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
    try { const data = await api('/api/patients'); setPatients(data); }
    catch { /* directory load failure is non-blocking on login */ }
  };

  const handleLogout = () => {
    endSession();
    setSession(null); setRole(null); setDisplayName(null);
    setPatients([]); setSelectedId(null); setIsExpanded(false); setShowSearch(false);
    setPreferences(defaultPreferences);
  };

  const fetchPatients = useCallback(async () => {
    if (!session) return;
    setPatientsLoading(true);
    try { const data = await api('/api/patients'); setPatients(data); setPatientsFailed(false); }
    catch { setPatientsFailed(true); toast.error('Could not load the patient list.'); }
    finally { setPatientsLoading(false); }
  }, [session, role]);

  useEffect(() => { if (session) fetchPatients(); }, [session, fetchPatients]);

  // Accounts waiting for approval. Counted again on each page change and after the Admin panel closes.
  const [waitingAccounts, setWaitingAccounts] = useState(0);
  useEffect(() => {
    if (!session || role !== 'superadmin' || showAdminPanel) return;
    api('/api/auth/users')
      .then((users: { approved: boolean; disabled: boolean }[]) => setWaitingAccounts(users.filter(u => !u.approved && !u.disabled).length))
      .catch(() => { /* the Admin panel shows the error */ });
  }, [session, role, showAdminPanel, activeTab]);

  const { queue, refreshQueue } = useTodayQueue(session !== null, activeTab);
  const selectedPatient = patients.find(p => p.id === selectedId) ?? null;

  const openSearch = useCallback(() => {
    setShowSearch(true);
    // Picks up patients added since the list was loaded
    api('/api/patients').then(setPatients).catch(() => { /* searches the list already loaded */ });
  }, []);

  // Ctrl+K opens the patient search, unless another dialog is open
  useEffect(() => {
    if (!session) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== 'k') return;
      e.preventDefault();
      if (!document.querySelector('[aria-modal="true"], .fixed.inset-0')) openSearch();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [session, openSearch]);

  const openPage = (tab: string) => askUnsaved(() => { setActiveTab(tab); setSelectedId(null); setIsExpanded(false); });
  const openPatient = (id: string) => {
    if (activeTab === 'directory' && id === selectedId) return; // already open
    askUnsaved(() => { setActiveTab('directory'); setSelectedId(id); setIsExpanded(false); });
  };

  if (isLoading) return (
    <div role="status" className="flex min-h-screen flex-col items-center justify-center gap-3 bg-bg">
      <LogoMark className="animate-pulse" />
      <span className="text-15 font-semibold text-text">ABCare</span>
      <span className="sr-only">Loading</span>
    </div>
  );

  if (!session) return showSignup
    ? <LazyBoundary><SignupPage onBack={() => setShowSignup(false)} onSignupSuccess={() => { setShowSignup(false); }} /></LazyBoundary>
    : mustChangePassword && pendingChangeToken
      ? <LazyBoundary><ForceChangePassword
          token={pendingChangeToken}
          onChanged={data => {
            setMustChangePassword(false);
            handleLoginSuccess(data);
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
          onLogout={() => askUnsaved(handleLogout)}
          role={role}
          displayName={displayName}
          sidebarCompact={preferences.sidebarCompact}
          queueCount={queue && queue.filter(q => q.status !== 'done').length}
          waitingAccounts={waitingAccounts}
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
                <PatientsPage role={role} patients={patients} queue={queue} loading={patientsLoading} failed={patientsFailed}
                  selectedId={selectedId} onSelect={p => { if (p.id !== selectedId) askUnsaved(() => setSelectedId(p.id)); }} onAdd={() => setIsAddingPatient(true)} onRefresh={fetchPatients} />
              </div>
              {selectedPatient && (
                // Beside the table on wide screens, over it on small ones
                <div className={`slide-in absolute inset-0 z-10 bg-surface lg:static lg:shrink-0 lg:border-l lg:border-border ${isExpanded ? 'lg:w-full' : 'lg:w-[464px]'}`}>
                  <LazyBoundary><DetailPanel
                    key={selectedPatient.id}
                    patient={selectedPatient}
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
            {activeTab === 'queue' && <QueuePage role={role} onQueueChanged={refreshQueue} onPatientsChanged={fetchPatients} />}
            {activeTab === 'calendar' && <CalendarPage role={role} />}
            {activeTab === 'dashboard' && <DashboardPage role={role} displayName={displayName} queue={queue} onQueueChanged={refreshQueue} onOpenPage={openPage} onOpenPatient={openPatient} />}
            {activeTab === 'chat' && <ChatPage />}
            {activeTab === 'audit' && <AuditPage />}
          </LazyBoundary>}
        </main>

        {isAddingPatient && (
          <LazyBoundary><AddPatientModal onClose={() => setIsAddingPatient(false)} onSaved={fetchPatients} onOpenExisting={p => openPatient(p.id)} /></LazyBoundary>
        )}

        {showSearch && (
          <PatientSearch patients={patients} onClose={() => setShowSearch(false)}
            onSelect={p => { setShowSearch(false); openPatient(p.id); }} />
        )}

        {showSettings && (
          <LazyBoundary><SettingsPanel displayName={displayName} onNameChanged={setDisplayName} onClose={() => setShowSettings(false)} /></LazyBoundary>
        )}

        {showAdminPanel && role === 'superadmin' && (
          <LazyBoundary><AdminPanel onPatientsChanged={fetchPatients} onClose={() => setShowAdminPanel(false)} /></LazyBoundary>
        )}

        <UnsavedDialog />
        <IdleSignOut session={session} />

        {/* Global toast notifications */}
        <ToastContainer />
      </div>
    </PreferencesContext.Provider>
  );
}

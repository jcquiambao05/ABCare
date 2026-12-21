import React, { lazy, useState, useEffect, useCallback } from 'react';
import { Users, UserPlus, Search } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import Login from './Login';
import Sidebar from './Sidebar';
import TopBar from './TopBar';
import PatientSearch from './PatientSearch';
import LogoMark from './LogoMark';
import PatientCard from './PatientCard';
import LoginTransition from './LoginTransition';
import ToastContainer from './ToastContainer';
import LazyBoundary from './LazyBoundary';
import { CabinetSkeleton } from './Skeleton';
import { toast } from '../hooks/useToast';
import { useQueueCount } from '../hooks/useQueueCount';
import { api } from '../lib/api';
import { cabinetOf, compareNames } from '../lib/format';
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
  const [patientsLoading, setPatientsLoading] = useState(false);
  const [selectedPatient, setSelectedPatient] = useState<Patient | null>(null);
  const [isExpanded, setIsExpanded] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [isAddingPatient, setIsAddingPatient] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const [showAdminPanel, setShowAdminPanel] = useState(false);
  const [preferences, setPreferences] = useState<Preferences>(defaultPreferences);
  const [showSignup, setShowSignup] = useState(false);
  const [mustChangePassword, setMustChangePassword] = useState(false);
  const [pendingChangeToken, setPendingChangeToken] = useState<string | null>(null);

  // Listen for signup trigger from Login's SignupLink sub-component
  useEffect(() => {
    const handler = () => setShowSignup(true);
    window.addEventListener('abccare:show-signup', handler);
    return () => window.removeEventListener('abccare:show-signup', handler);
  }, []);

  // Apply preferences to DOM whenever they change
  useEffect(() => { applyPreferences(preferences); }, [preferences]);

  // Validate stored token on mount
  useEffect(() => {
    const stored = localStorage.getItem('mediflow_auth_token');
    if (!stored) { setIsLoading(false); return; }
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
    setSelectedPatient(null); setIsExpanded(false); setShowSearch(false);
    setPreferences(defaultPreferences);
  };

  const fetchPatients = useCallback(async () => {
    if (!token) return;
    setPatientsLoading(true);
    try { const data = await api('/api/patients', {}, token); setPatients(data); }
    catch (err) { toast.error('Failed to load patient directory.'); }
    finally { setPatientsLoading(false); }
  }, [token, role]);

  useEffect(() => { if (isAuthenticated && token) fetchPatients(); }, [isAuthenticated, token, fetchPatients]);

  const queueCount = useQueueCount(token, activeTab);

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

  const filtered = patients.filter(p => p.full_name.toLowerCase().includes(searchQuery.toLowerCase()));
  // Cabinet = first letter of the surname, patients inside it A to Z by surname
  const grouped = [...filtered].sort((a, b) => compareNames(a.full_name, b.full_name)).reduce((acc, p) => {
    (acc[cabinetOf(p.full_name)] ??= []).push(p);
    return acc;
  }, {} as Record<string, Patient[]>);
  const cabinets = Object.keys(grouped).sort();

  if (isLoading) return (
    <div role="status" className="flex min-h-screen flex-col items-center justify-center gap-3 bg-bg">
      <LogoMark className="animate-pulse" />
      <span className="text-15 font-semibold text-text">ABCare OmniFlow</span>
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
          setActiveTab={t => { setActiveTab(t); setSelectedPatient(null); setIsExpanded(false); }}
          onLogout={handleLogout}
          role={role}
          displayName={displayName}
          sidebarCompact={preferences.sidebarCompact}
          queueCount={queueCount}
          onOpenSettings={() => setShowSettings(true)}
          onOpenAdmin={role === 'superadmin' ? () => setShowAdminPanel(true) : undefined}
        />

        {/* Main content */}
        <main className="flex min-w-0 flex-1 flex-col overflow-hidden pb-[88px] md:pb-0">
          <TopBar activeTab={activeTab} onSearch={openSearch} />
          {activeTab === 'directory' && (
            <div className="flex-1 flex overflow-hidden relative">
              {/* Patient list — hidden on mobile when a patient is selected */}
              <motion.div
                animate={{ width: isExpanded ? 0 : (selectedPatient ? '40%' : '100%'), opacity: isExpanded ? 0 : 1 }}
                transition={{ duration: 0.35, ease: 'easeInOut' }}
                className={`flex flex-col bg-zinc-100 overflow-hidden ${selectedPatient ? 'hidden md:flex' : 'flex'}`}
                style={{ minWidth: 0 }}
              >
                {/* Header card */}
                <div className="px-3 md:px-4 pt-3 md:pt-4 pb-2">
                  <div className="bg-white rounded-2xl border border-zinc-200 shadow-sm px-4 md:px-5 py-3 flex items-center justify-between">
                    <div>
                      <h1 className="text-xl md:text-2xl font-bold tracking-tight">Patient Directory</h1>
                      <p className="text-sm text-zinc-500">Organized A–Z</p>
                    </div>
                    <div className="flex gap-2">
                      {role === 'staff' && (
                        <>
                          <button onClick={() => setIsAddingPatient(true)}
                            className="bg-emerald-500 hover:bg-emerald-600 text-white px-2 md:px-3 py-2 rounded-xl flex items-center gap-1.5 text-sm font-medium">
                            <UserPlus className="w-4 h-4" />
                            <span className="hidden sm:inline">New Entry</span>
                          </button>
                        </>
                      )}
                      {role === 'superadmin' && (
                        <span className="text-xs text-amber-600 bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-xl font-medium">
                          Read-only view
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Search card */}
                <div className="px-3 md:px-4 pb-2">
                  <div className="bg-white rounded-2xl border border-zinc-200 shadow-sm px-4 py-2.5">
                    <div className="relative">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-400" />
                      <input value={searchQuery} onChange={e => setSearchQuery(e.target.value)} placeholder="Search patients..."
                        className="w-full pl-10 pr-4 py-2 bg-zinc-50 rounded-xl text-base outline-none focus:ring-2 focus:ring-emerald-500/20 border border-zinc-100" />
                    </div>
                  </div>
                </div>

                {/* Patient list */}
                <div className="flex-1 overflow-y-auto px-3 md:px-4 pb-3 md:pb-4 space-y-1.5">
                  {patientsLoading ? (
                    <>
                      <CabinetSkeleton />
                      <CabinetSkeleton />
                    </>
                  ) : cabinets.length === 0 ? (
                    <div className="bg-white rounded-2xl border border-zinc-200 shadow-sm text-center py-16 text-zinc-400">
                      <Users className="w-12 h-12 mx-auto mb-3 opacity-30" />
                      <p>No patients found</p>
                    </div>
                  ) : cabinets.map(cab => (
                    <div key={cab}>
                      {/* Cabinet label */}
                      <div className="flex items-center gap-2 px-1 py-1.5">
                        <div className="w-5 h-5 bg-zinc-500 text-white rounded flex items-center justify-center text-[10px] font-bold">{cab}</div>
                        <span className="text-xs font-bold text-zinc-400 uppercase tracking-widest">Cabinet {cab}</span>
                      </div>
                      {/* Cabinet card */}
                      <div className="bg-white rounded-2xl border border-zinc-200 shadow-sm overflow-hidden divide-y divide-zinc-100">
                        {grouped[cab].map(p => (
                          <PatientCard key={p.id} patient={p} isSelected={selectedPatient?.id === p.id}
                            onClick={() => { setSelectedPatient(p); setIsExpanded(false); }} />
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </motion.div>

              <AnimatePresence>
                {selectedPatient && (
                  <motion.div
                    key={selectedPatient.id}
                    initial={{ x: '100%', opacity: 0 }}
                    animate={{ x: 0, opacity: 1, width: isExpanded ? '100%' : '60%' }}
                    exit={{ x: '100%', opacity: 0 }}
                    transition={{ duration: 0.35, ease: 'easeInOut' }}
                    className="absolute right-0 top-0 h-full bg-white shadow-xl z-10 w-full md:w-auto"
                    style={{ minWidth: 0 }}
                  >
                    <LazyBoundary><DetailPanel
                      patient={selectedPatient}
                      token={token!}
                      role={role}
                      onClose={() => { setSelectedPatient(null); setIsExpanded(false); }}
                      onRefresh={fetchPatients}
                      isExpanded={isExpanded}
                      onToggleExpand={() => setIsExpanded(e => !e)}
                    /></LazyBoundary>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )}

          {/* key: a page that failed to load must not block the other pages */}
          {activeTab !== 'directory' && <LazyBoundary key={activeTab}>
            {activeTab === 'queue' && token && <QueuePage token={token} role={role} />}
            {activeTab === 'calendar' && token && <CalendarPage token={token} role={role} />}
            {activeTab === 'dashboard' && token && <DashboardPage token={token} />}
            {activeTab === 'chat' && token && <ChatPage token={token} />}
            {activeTab === 'audit' && token && <AuditPage token={token} />}
          </LazyBoundary>}
        </main>

        {isAddingPatient && token && (
          <LazyBoundary><AddPatientModal token={token} onClose={() => setIsAddingPatient(false)} onSaved={fetchPatients} /></LazyBoundary>
        )}

        {showSearch && (
          <PatientSearch patients={patients} onClose={() => setShowSearch(false)}
            onSelect={p => { setShowSearch(false); setActiveTab('directory'); setSelectedPatient(p); setIsExpanded(false); }} />
        )}

        {showSettings && token && (
          <LazyBoundary><SettingsPanel token={token} onClose={() => setShowSettings(false)} /></LazyBoundary>
        )}

        {showAdminPanel && token && role === 'superadmin' && (
          <LazyBoundary><AdminPanel token={token} onClose={() => setShowAdminPanel(false)} /></LazyBoundary>
        )}

        {/* Global toast notifications */}
        <ToastContainer />
      </div>
    </PreferencesContext.Provider>
  );
}

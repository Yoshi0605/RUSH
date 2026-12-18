import React, { Component, useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import {
  Ambulance,
  Bell,
  Building2,
  Check,
  CheckCircle2,
  ChevronLeft,
  CornerUpLeft,
  FilePlus2,
  GitCommitHorizontal,
  HelpCircle,
  Home,
  Loader2,
  MessageSquare,
  Settings,
  UserPlus,
  Users,
  AlertCircle,
} from 'lucide-react';
import {
  auth,
  authFetch,
  getAuthToken,
  logOut,
  setCustomSessionToken,
  signInWithGoogle,
} from './lib/firebase.ts';
import { DataPrivacyDisclaimer, RushLogo } from './components/RushBrand.tsx';
import { LoginView, RegisterView } from './components/AuthViews.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import { FacilityDirectoryView } from './components/FacilityDirectoryView.tsx';
import { ReferralsView } from './components/ReferralsView.tsx';
import { TrackingView } from './components/TrackingView.tsx';
import { BackReferralsView } from './components/BackReferralsView.tsx';
import { UsersRolesView } from './components/UsersRolesView.tsx';
import { SettingsView } from './components/SettingsView.tsx';
import {
  canAccessUsersRoles,
  formatRelativeTime,
  getPrimaryDisplayRole,
  isFacilityAdminUser,
  type BootstrapPayload,
  type PublicFacilityOption,
  type ReferralMessageRecord,
} from './types/rush.ts';
import { formatNotificationBadge } from './lib/validation.ts';

type ActiveTab =
  | 'dashboard'
  | 'directory'
  | 'referrals'
  | 'tracking'
  | 'back-referrals'
  | 'users'
  | 'settings';

class ErrorBoundary extends Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error.message };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#EDF3FB] flex items-center justify-center p-6">
          <div className="bg-white rounded-2xl p-6 max-w-md w-full border border-slate-200 shadow-sm space-y-3">
            <div className="flex items-center gap-2 text-[#CC0000] font-bold text-sm">
              <AlertCircle className="w-5 h-5" />
              <span>Application Error</span>
            </div>
            <p className="text-xs text-slate-600">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-full bg-[#1C75B4] text-white text-xs font-semibold cursor-pointer"
            >
              Reload RUSH
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [customSessionActive, setCustomSessionActive] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [publicFacilities, setPublicFacilities] = useState<PublicFacilityOption[]>([]);
  const [facilitiesLoading, setFacilitiesLoading] = useState(true);
  const [facilitiesError, setFacilitiesError] = useState<string | null>(null);
  const [loginFacilityId, setLoginFacilityId] = useState('');

  const [appData, setAppData] = useState<BootstrapPayload | null>(null);
  const [dataLoading, setDataLoading] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [referralsInitialSubTab, setReferralsInitialSubTab] = useState<
    'incoming' | 'sent' | 'new'
  >('incoming');
  const [preselectedDestId, setPreselectedDestId] = useState<number | null>(null);
  const [trackedReferralId, setTrackedReferralId] = useState<number | null>(null);

  const [toast, setToast] = useState<string | null>(null);
  const triggerToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3200);
  }, []);

  // Notifications popover state
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifFilter, setNotifFilter] = useState<'all' | 'unread'>('all');
  const notifRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Fetch public facility list for Login/Registration dropdowns
  const fetchPublicFacilities = useCallback(async () => {
    setFacilitiesLoading(true);
    setFacilitiesError(null);
    try {
      const res = await fetch('/api/public/facilities');
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Unable to load facility list from database.');
      }
      if (Array.isArray(data.facilities)) {
        setPublicFacilities(data.facilities);
      }
    } catch (err) {
      console.error('Failed to load public facilities:', err);
      setFacilitiesError(
        err instanceof Error ? err.message : 'Unable to load facility list from database.'
      );
    } finally {
      setFacilitiesLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchPublicFacilities();
  }, [fetchPublicFacilities]);

  const loginFacilityIdRef = useRef(loginFacilityId);
  loginFacilityIdRef.current = loginFacilityId;

  const customSessionActiveRef = useRef(customSessionActive);
  customSessionActiveRef.current = customSessionActive;

  const syncInFlightRef = useRef(false);
  const pendingResyncRef = useRef(false);
  const syncChannelRef = useRef<BroadcastChannel | null>(null);

  const notifySameBrowserTabs = useCallback((payload: Record<string, unknown>) => {
    try {
      syncChannelRef.current?.postMessage(payload);
    } catch {
      // BroadcastChannel unsupported or closed
    }
  }, []);

  const appendMessageToAppData = useCallback(
    (referralId: number, incomingMsg: ReferralMessageRecord, replaceTempId?: number) => {
      setAppData((prev) => {
        if (!prev) return prev;
        let changed = false;
        const nextReferrals = prev.referrals.map((ref) => {
          if (ref.referralId !== referralId) return ref;
          const withoutTemp =
            replaceTempId !== undefined
              ? ref.messages.filter((m) => m.messageId !== replaceTempId)
              : ref.messages;
          const alreadyExists = withoutTemp.some((m) => m.messageId === incomingMsg.messageId);
          if (alreadyExists && withoutTemp.length === ref.messages.length) {
            return ref;
          }
          changed = true;
          return {
            ...ref,
            messages: alreadyExists ? withoutTemp : [...withoutTemp, incomingMsg],
          };
        });
        return changed ? { ...prev, referrals: nextReferrals } : prev;
      });
    },
    []
  );

  const removeTempMessageFromAppData = useCallback((referralId: number, tempId: number) => {
    setAppData((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        referrals: prev.referrals.map((ref) =>
          ref.referralId === referralId
            ? { ...ref, messages: ref.messages.filter((m) => m.messageId !== tempId) }
            : ref
        ),
      };
    });
  }, []);

  const loadBootstrap = useCallback(async (facilityIdOverride?: string, silent = false) => {
    if (syncInFlightRef.current) {
      if (silent) {
        pendingResyncRef.current = true;
        return;
      }
    }
    syncInFlightRef.current = true;
    if (!silent) {
      setDataLoading(true);
      setDataError(null);
    }
    try {
      const qs = facilityIdOverride ? `?facilityId=${encodeURIComponent(facilityIdOverride)}` : '';
      const res = await authFetch(`/api/bootstrap${qs}`);
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Failed to load RUSH workspace');
      }
      const payload = (await res.json()) as BootstrapPayload;
      setAppData(payload);
      setDataError(null);
    } catch (err) {
      if (!silent) {
        setDataError(err instanceof Error ? err.message : 'Unable to connect to database');
      }
    } finally {
      syncInFlightRef.current = false;
      if (pendingResyncRef.current) {
        pendingResyncRef.current = false;
        void loadBootstrap(undefined, true);
      }
      if (!silent) {
        setDataLoading(false);
      }
    }
  }, []);

  const isAuthenticated = Boolean(firebaseUser || customSessionActive);

  // Firebase Auth state listener (subscribe once)
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (user) {
        loadBootstrap(loginFacilityIdRef.current);
      } else if (!customSessionActiveRef.current) {
        setAppData(null);
      }
    });
    return unsub;
  }, [loadBootstrap]);

  // Cross-device & multi-tab real-time sync:
  // 1) WebSocket (/ws) instant delta push + heartbeat keep-alive
  // 2) BroadcastChannel instant (<1ms) same-browser multi-tab sync
  // 3) Fast 2s visible-tab polling fallback whenever WS is disconnected (e.g. serverless Netlify)
  useEffect(() => {
    if (!isAuthenticated) return;
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let pollTimer: ReturnType<typeof setInterval> | null = null;
    let pingTimer: ReturnType<typeof setInterval> | null = null;
    let disposed = false;
    let attempts = 0;

    const silentSync = () => {
      if (!disposed) {
        void loadBootstrap(undefined, true);
      }
    };

    const channel =
      typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('rush_live_sync') : null;
    syncChannelRef.current = channel;
    if (channel) {
      channel.onmessage = (event) => {
        const msg = event.data;
        if (!msg || msg.type !== 'state:sync') return;
        if (msg.reason === 'message:created' && msg.referralId && msg.message) {
          appendMessageToAppData(Number(msg.referralId), msg.message as ReferralMessageRecord);
        }
        silentSync();
      };
    }

    const startPollingFallback = () => {
      if (pollTimer || disposed) return;
      pollTimer = setInterval(() => {
        if (document.visibilityState === 'visible') {
          silentSync();
        }
      }, 2000);
    };

    const stopPollingFallback = () => {
      if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
    };

    const connectWs = async () => {
      if (disposed) return;
      if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
        return;
      }
      try {
        const token = await getAuthToken();
        if (disposed) return;
        const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        ws = new WebSocket(`${proto}//${window.location.host}/ws?token=${encodeURIComponent(token)}`);

        ws.onopen = () => {
          attempts = 0;
          stopPollingFallback();
          if (pingTimer) clearInterval(pingTimer);
          pingTimer = setInterval(() => {
            if (ws && ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ type: 'ping' }));
            }
          }, 20_000);
          silentSync();
        };

        ws.onmessage = (event) => {
          try {
            const msg = JSON.parse(event.data);
            if (msg.type === 'state:sync') {
              if (msg.reason === 'message:created' && msg.referralId && msg.message) {
                appendMessageToAppData(
                  Number(msg.referralId),
                  msg.message as ReferralMessageRecord
                );
              }
              silentSync();
            }
          } catch {
            // ignore non-json frames
          }
        };

        ws.onclose = () => {
          if (pingTimer) {
            clearInterval(pingTimer);
            pingTimer = null;
          }
          if (disposed) return;
          startPollingFallback();
          attempts += 1;
          const delay = Math.min(15_000, 1200 * Math.pow(1.5, Math.min(attempts, 6)));
          reconnectTimer = setTimeout(connectWs, delay);
        };
      } catch {
        startPollingFallback();
        if (!disposed) {
          attempts += 1;
          const delay = Math.min(15_000, 2000 * Math.pow(1.5, Math.min(attempts, 5)));
          reconnectTimer = setTimeout(connectWs, delay);
        }
      }
    };

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        silentSync();
        if (!ws || ws.readyState === WebSocket.CLOSED) {
          if (reconnectTimer) {
            clearTimeout(reconnectTimer);
            reconnectTimer = null;
          }
          void connectWs();
        }
      }
    };

    const handleOnline = () => {
      silentSync();
      if (!ws || ws.readyState === WebSocket.CLOSED) {
        attempts = 0;
        if (reconnectTimer) {
          clearTimeout(reconnectTimer);
          reconnectTimer = null;
        }
        void connectWs();
      }
    };

    window.addEventListener('focus', handleVisibilityOrFocus);
    window.addEventListener('online', handleOnline);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    void connectWs();

    return () => {
      disposed = true;
      window.removeEventListener('focus', handleVisibilityOrFocus);
      window.removeEventListener('online', handleOnline);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (pingTimer) clearInterval(pingTimer);
      stopPollingFallback();
      if (ws) ws.close();
      if (channel) {
        channel.close();
        syncChannelRef.current = null;
      }
    };
  }, [appendMessageToAppData, isAuthenticated, loadBootstrap]);

  const handleCredentialLogin = async (payload: {
    facilityId: number;
    identifier: string;
    password: string;
  }) => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body.error || 'Unable to log in.');
      }
      setCustomSessionToken(body.token);
      setCustomSessionActive(true);
      await loadBootstrap();
      triggerToast(`Signed in to RUSH as ${body.user?.fullName || payload.identifier}`);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to log in.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleForgotPassword = async (payload: {
    facilityId?: number;
    identifier: string;
  }): Promise<string> => {
    const res = await fetch('/api/auth/forgot-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(body.error || 'Unable to process reset request.');
    }
    return body.message || 'Password reset notice sent to your Facility Administrator.';
  };

  const formatGoogleAuthError = (err: unknown, fallback: string) => {
    const msg = err instanceof Error ? err.message : fallback;
    if (msg.includes('auth/unauthorized-domain')) {
      const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
      return `Google Sign-In is not yet authorized for ${host}. Add "${host}" under Firebase Console → Authentication → Settings → Authorized domains, or sign in using your Facility & Work Email above.`;
    }
    if (msg.includes('auth/popup-blocked')) {
      return 'Sign-in popup was blocked by your browser. Allow popups for this site or sign in with your Facility & Work Email.';
    }
    if (msg.includes('auth/popup-closed-by-user')) {
      return 'Google Sign-In was cancelled before completing.';
    }
    return msg;
  };

  const handleGoogleLogin = async () => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      setCustomSessionToken(null);
      setCustomSessionActive(false);
      await signInWithGoogle();
    } catch (err) {
      setAuthError(formatGoogleAuthError(err, 'Google sign-in could not be completed.'));
    } finally {
      setAuthLoading(false);
    }
  };

  const handleCredentialRegister = async (payload: {
    accountType: 'phc' | 'specialized';
    fullName: string;
    position: string;
    facilityId: number;
    email: string;
    phone: string;
    password: string;
    confirmPassword: string;
    idDocumentName: string;
    prcLicense: string;
  }) => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      const res = await fetch('/api/auth/register-credentials', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body.error || 'Registration failed.');
      }
      triggerToast('Registration submitted for Facility Administrator approval.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Registration failed.';
      setAuthError(msg);
      throw err;
    } finally {
      setAuthLoading(false);
    }
  };

  const handleGoogleRegister = async (payload: {
    accountType: 'phc' | 'specialized';
    fullName: string;
    position: string;
    facilityId: number;
    phone: string;
    idDocumentName: string;
    prcLicense: string;
  }) => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      setCustomSessionToken(null);
      setCustomSessionActive(false);
      await signInWithGoogle();
      const res = await authFetch('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Registration failed');
      }
      const regBody = await res.json().catch(() => ({}));
      if (regBody?.pendingApproval) {
        await logOut();
        setAuthMode('login');
        triggerToast('Account submitted for Facility Administrator approval.');
        return;
      }
      await loadBootstrap();
      triggerToast('Welcome to RUSH! Your facility account is ready.');
    } catch (err) {
      setAuthError(formatGoogleAuthError(err, 'Registration failed'));
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = async () => {
    setCustomSessionToken(null);
    setCustomSessionActive(false);
    await logOut();
    setAppData(null);
    setDataError(null);
    setAuthMode('login');
  };

  const mutateApi = async (
    url: string,
    method: 'POST' | 'PATCH',
    body: Record<string, unknown>,
    successMsg?: string
  ) => {
    const res = await authFetch(url, {
      method,
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const errBody = await res.json().catch(() => ({}));
      const msg = errBody.error || 'Operation failed';
      triggerToast(msg);
      throw new Error(msg);
    }
    const json = await res.json();
    await loadBootstrap(undefined, true);
    notifySameBrowserTabs({ type: 'state:sync', reason: 'local:mutation' });
    if (successMsg) triggerToast(successMsg);
    return json;
  };

  // Loading gate while Firebase Auth initializes
  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#EDF3FB] flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="w-7 h-7 animate-spin text-[#1C75B4]" />
          <p className="text-xs font-semibold text-slate-600">Initializing RUSH...</p>
        </div>
      </div>
    );
  }

  // Unauthenticated Auth Views
  if (!isAuthenticated) {
    if (authMode === 'register') {
      return (
        <ErrorBoundary>
          <RegisterView
            facilities={publicFacilities}
            facilitiesLoading={facilitiesLoading}
            facilitiesError={facilitiesError}
            onRetryFacilities={fetchPublicFacilities}
            onSubmitCredentialRegistration={handleCredentialRegister}
            onGoogleRegister={handleGoogleRegister}
            onSwitchToLogin={() => {
              setAuthError(null);
              setAuthMode('login');
            }}
            authLoading={authLoading}
            authError={authError}
          />
        </ErrorBoundary>
      );
    }
    return (
      <ErrorBoundary>
        <LoginView
          facilities={publicFacilities}
          facilitiesLoading={facilitiesLoading}
          facilitiesError={facilitiesError}
          onRetryFacilities={fetchPublicFacilities}
          selectedFacilityId={loginFacilityId}
          onSelectFacilityId={setLoginFacilityId}
          onCredentialLogin={handleCredentialLogin}
          onForgotPassword={handleForgotPassword}
          onGoogleLogin={handleGoogleLogin}
          onSwitchToRegister={() => {
            setAuthError(null);
            setAuthMode('register');
          }}
          authLoading={authLoading}
          authError={authError}
        />
      </ErrorBoundary>
    );
  }

  // Authenticated loading / error state before bootstrap arrives
  if (!appData) {
    return (
      <div className="min-h-screen bg-[#EDF3FB] flex items-center justify-center p-6">
        {dataError ? (
          <div className="bg-white rounded-2xl p-6 max-w-md w-full border border-slate-200 shadow-sm space-y-3 text-center">
            <AlertCircle
              className={`w-8 h-8 mx-auto ${
                dataError.toLowerCase().includes('pending')
                  ? 'text-amber-500'
                  : 'text-[#CC0000]'
              }`}
            />
            <h2 className="text-sm font-bold text-slate-900">
              {dataError.toLowerCase().includes('pending')
                ? 'Account Pending Administrator Approval'
                : 'Unable to load RUSH workspace'}
            </h2>
            <p className="text-xs text-slate-500">
              {dataError.toLowerCase().includes('pending')
                ? 'Your account has been submitted and your Facility Administrator has been notified in Users & roles. Once approved, click below to enter RUSH.'
                : dataError}
            </p>
            <div className="flex justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => loadBootstrap()}
                className="px-4 py-2 rounded-full bg-[#1C75B4] text-white text-xs font-semibold cursor-pointer"
              >
                {dataError.toLowerCase().includes('pending') ? 'Check Approval Status' : 'Retry'}
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="px-4 py-2 rounded-full border border-slate-200 text-xs font-semibold text-slate-600 cursor-pointer"
              >
                Log out
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-3">
            <Loader2 className="w-7 h-7 animate-spin text-[#1C75B4]" />
            <p className="text-xs font-semibold text-slate-600">
              {dataLoading ? 'Syncing live facility and referral records...' : 'Connecting...'}
            </p>
          </div>
        )}
      </div>
    );
  }

  const { currentUser, facilities, referrals, users, notifications, roleAuditLogs } = appData;
  const canOpenUsersRoles = canAccessUsersRoles(currentUser);

  const visibleNotifications = canOpenUsersRoles
    ? notifications
    : notifications.filter((n) => n.type !== 'user_request' && n.targetTab !== 'users');
  const unreadCount = visibleNotifications.filter((n) => !n.isRead).length;
  const unreadBadge = formatNotificationBadge(unreadCount);

  const navItems: Array<{
    id: ActiveTab;
    label: string;
    mobileLabel: string;
    icon: typeof Home;
  }> = [
    { id: 'dashboard', label: 'Dashboard', mobileLabel: 'Home', icon: Home },
    { id: 'directory', label: 'Facility directory', mobileLabel: 'Directory', icon: Building2 },
    { id: 'referrals', label: 'Referrals', mobileLabel: 'Referrals', icon: FilePlus2 },
    {
      id: 'tracking',
      label: 'Referral tracking',
      mobileLabel: 'Tracking',
      icon: GitCommitHorizontal,
    },
    {
      id: 'back-referrals',
      label: 'Back-referrals',
      mobileLabel: 'Back-ref',
      icon: CornerUpLeft,
    },
  ];

  const getNotifIcon = (type: string) => {
    switch (type) {
      case 'incoming':
        return (
          <div className="w-8 h-8 rounded-lg bg-orange-50 text-orange-600 flex items-center justify-center shrink-0">
            <FilePlus2 className="w-4 h-4" />
          </div>
        );
      case 'message':
        return (
          <div className="w-8 h-8 rounded-lg bg-blue-50 text-[#1C75B4] flex items-center justify-center shrink-0">
            <MessageSquare className="w-4 h-4" />
          </div>
        );
      case 'ambulance':
        return (
          <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
            <Ambulance className="w-4 h-4" />
          </div>
        );
      case 'accepted':
        return (
          <div className="w-8 h-8 rounded-lg bg-green-50 text-green-600 flex items-center justify-center shrink-0">
            <Check className="w-4 h-4" />
          </div>
        );
      case 'info':
        return (
          <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
            <HelpCircle className="w-4 h-4" />
          </div>
        );
      case 'user_request':
        return (
          <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
            <UserPlus className="w-4 h-4" />
          </div>
        );
      default:
        return (
          <div className="w-8 h-8 rounded-lg bg-purple-50 text-purple-600 flex items-center justify-center shrink-0">
            <CornerUpLeft className="w-4 h-4" />
          </div>
        );
    }
  };

  const displayedNotifs =
    notifFilter === 'unread' ? visibleNotifications.filter((n) => !n.isRead) : visibleNotifications;

  const notificationBellNode = (
    <div className="relative" ref={notifRef}>
      {/* Desktop Button */}
      <button
        type="button"
        onClick={() => setNotifOpen((o) => !o)}
        className="hidden sm:inline-flex items-center gap-2 bg-white hover:bg-slate-50 text-[#1C75B4] border border-slate-200/90 px-3.5 py-2 rounded-full text-xs font-semibold shadow-xs transition whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Bell className="w-3.5 h-3.5" />
        <span>Notifications</span>
        {unreadCount > 0 && (
          <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-[#CC0000] text-white text-[10px] font-bold tabular-nums">
            {unreadBadge}
          </span>
        )}
      </button>

      {/* Mobile Icon Button */}
      <button
        type="button"
        onClick={() => setNotifOpen((o) => !o)}
        className="sm:hidden relative w-9 h-9 rounded-xl bg-white/15 hover:bg-white/25 flex items-center justify-center text-white transition cursor-pointer"
        aria-label="Notifications"
      >
        <Bell className="w-4 h-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-[#CC0000] text-white text-[9px] font-bold flex items-center justify-center tabular-nums">
            {unreadBadge}
          </span>
        )}
      </button>

      {/* Notifications Popover */}
      {notifOpen && (
        <div className="fixed inset-x-3 top-16 sm:absolute sm:inset-auto sm:right-0 sm:top-12 sm:w-[370px] bg-white rounded-2xl shadow-2xl border border-slate-200/80 z-50 overflow-hidden text-slate-900">
          <div className="p-4 pb-3 border-b border-slate-100">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setNotifOpen(false)}
                  className="sm:hidden text-slate-500 hover:text-slate-800"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <h3 className="text-[15px] font-bold text-slate-900">Notifications</h3>
              </div>
              <button
                type="button"
                onClick={() =>
                  mutateApi('/api/notifications/read', 'PATCH', {}, 'All notifications marked as read')
                }
                className="text-xs font-semibold text-[#1C75B4] hover:underline cursor-pointer"
              >
                Mark all as read
              </button>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setNotifFilter('all')}
                className={`px-3 py-1 rounded-full text-xs font-semibold transition cursor-pointer ${
                  notifFilter === 'all'
                    ? 'bg-[#1C75B4] text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                All
              </button>
              <button
                type="button"
                onClick={() => setNotifFilter('unread')}
                className={`px-3 py-1 rounded-full text-xs font-semibold transition cursor-pointer ${
                  notifFilter === 'unread'
                    ? 'bg-[#1C75B4] text-white'
                    : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                Unread ({unreadBadge})
              </button>
            </div>
          </div>

          <div className="max-h-[380px] overflow-y-auto divide-y divide-slate-100">
            {displayedNotifs.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">
                No notifications in this view.
              </div>
            ) : (
              displayedNotifs.map((n) => (
                <div
                  key={n.notificationId}
                  onClick={async () => {
                    if (!n.isRead) {
                      await mutateApi('/api/notifications/read', 'PATCH', {
                        notificationId: n.notificationId,
                      });
                    }
                    if (n.referralId) {
                      setTrackedReferralId(n.referralId);
                    }
                    const validTab = (n.targetTab as ActiveTab) || 'referrals';
                    setActiveTab(validTab);
                    setNotifOpen(false);
                  }}
                  className={`p-3.5 flex items-start gap-3 hover:bg-slate-50 transition cursor-pointer ${
                    !n.isRead ? 'bg-[#F4F8FE]' : 'bg-white'
                  }`}
                >
                  {getNotifIcon(n.type)}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs font-bold text-slate-900 leading-snug">{n.title}</p>
                      {!n.isRead && (
                        <span className="w-2 h-2 rounded-full bg-[#CC0000] shrink-0 mt-1" />
                      )}
                    </div>
                    <p className="text-[11px] text-slate-600 mt-0.5 leading-snug">
                      {n.description}
                    </p>
                    <p className="text-[10px] text-slate-400 mt-1">
                      {formatRelativeTime(n.createdAt)}
                    </p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );

  const userInitial = currentUser.fullName.trim()[0]?.toUpperCase() || 'U';

  return (
    <ErrorBoundary>
      <div className="min-h-screen bg-[#EDF3FB] text-slate-900 flex flex-col lg:flex-row">
        {/* Toast Feedback Banner */}
        {toast && (
          <div className="fixed bottom-20 lg:bottom-6 right-4 lg:right-6 z-50 bg-slate-900 text-white text-xs font-semibold px-4 py-3 rounded-xl shadow-lg flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{toast}</span>
          </div>
        )}

        {/* DESKTOP LEFT SIDEBAR (#1C75B4) */}
        <aside className="hidden lg:flex lg:w-[250px] xl:w-[265px] bg-[#1C75B4] text-white flex-col justify-between p-5 shrink-0 sticky top-0 h-screen">
          <div>
            <div className="px-1 pt-1 pb-7">
              <RushLogo variant="sidebar" />
            </div>

            <nav className="space-y-1.5">
              {navItems.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      if (item.id === 'referrals') setReferralsInitialSubTab('incoming');
                      setActiveTab(item.id);
                    }}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-[13px] font-semibold transition cursor-pointer ${
                      isActive
                        ? 'bg-white text-[#1C75B4] shadow-xs'
                        : 'text-white/90 hover:bg-white/10'
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 ${isActive ? 'text-[#1C75B4]' : 'text-white/85'}`}
                    />
                    <span className="whitespace-nowrap">{item.label}</span>
                  </button>
                );
              })}
            </nav>

            {canOpenUsersRoles && (
              <div className="mt-7 pt-4 border-t border-white/15">
                <div className="px-3.5 mb-2 text-[10px] font-semibold tracking-wider text-white/75 uppercase">
                  {isFacilityAdminUser(currentUser)
                    ? 'Admin · facility admins only'
                    : 'Admin · unit head access'}
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('users')}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-[13px] font-semibold transition cursor-pointer ${
                    activeTab === 'users'
                      ? 'bg-white text-[#1C75B4] shadow-xs'
                      : 'text-white/90 hover:bg-white/10'
                  }`}
                >
                  <Users
                    className={`w-4 h-4 ${
                      activeTab === 'users' ? 'text-[#1C75B4]' : 'text-white/85'
                    }`}
                  />
                  <span>Users &amp; roles</span>
                </button>
              </div>
            )}
          </div>

          {/* Bottom User Profile Card */}
          <div className="pt-4 space-y-3">
            <div className="bg-white/10 border border-white/15 rounded-2xl p-3 flex items-center justify-between gap-2">
              <div
                onClick={() => setActiveTab('settings')}
                className="flex items-center gap-2.5 min-w-0 cursor-pointer"
              >
                <div className="w-8 h-8 rounded-full bg-white text-[#1C75B4] font-bold text-xs flex items-center justify-center shrink-0">
                  {userInitial}
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white truncate">
                    {currentUser.fullName}
                  </div>
                  <div className="text-[10px] text-white/80 truncate">
                    {getPrimaryDisplayRole(currentUser)} · {currentUser.facilityName}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('settings')}
                title="Settings"
                className={`p-1.5 rounded-lg transition cursor-pointer ${
                  activeTab === 'settings'
                    ? 'bg-white text-[#1C75B4]'
                    : 'text-white/80 hover:bg-white/15 hover:text-white'
                }`}
              >
                <Settings className="w-4 h-4" />
              </button>
            </div>

            <DataPrivacyDisclaimer variant="sidebar" className="px-1 text-[10px]" />
          </div>
        </aside>

        {/* MOBILE TOP BAR (#1C75B4) */}
        <header className="lg:hidden bg-[#1C75B4] text-white px-4 py-3 flex items-center justify-between sticky top-0 z-40 shadow-xs">
          <RushLogo variant="mobile-header" />
          <div className="flex items-center gap-2">{notificationBellNode}</div>
        </header>

        {/* MAIN CONTENT AREA */}
        <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 pb-24 lg:pb-10 max-w-[1380px] mx-auto w-full">
          {activeTab === 'dashboard' && (
            <DashboardView
              currentUser={currentUser}
              facilities={facilities}
              referrals={referrals}
              notificationButton={notificationBellNode}
              onNewReferral={() => {
                setReferralsInitialSubTab('new');
                setActiveTab('referrals');
              }}
              onViewAllReferrals={() => {
                setReferralsInitialSubTab('incoming');
                setActiveTab('referrals');
              }}
              onOpenDirectory={() => setActiveTab('directory')}
              onTrackReferral={(id) => {
                setTrackedReferralId(id);
                setActiveTab('tracking');
              }}
            />
          )}

          {activeTab === 'directory' && (
            <FacilityDirectoryView
              currentUser={currentUser}
              facilities={facilities}
              notificationButton={notificationBellNode}
              onReferToFacility={(facId) => {
                setPreselectedDestId(facId);
                setReferralsInitialSubTab('new');
                setActiveTab('referrals');
              }}
              onSaveFacilityServices={async (facId, services) => {
                await mutateApi(
                  `/api/facilities/${facId}/services`,
                  'PATCH',
                  { services },
                  "Facility service availability updated"
                );
              }}
            />
          )}

          {activeTab === 'referrals' && (
            <ReferralsView
              currentUser={currentUser}
              facilities={facilities}
              referrals={referrals}
              initialSubTab={referralsInitialSubTab}
              preselectedDestinationId={preselectedDestId}
              notificationButton={notificationBellNode}
              onCreateReferral={async (payload) => {
                await mutateApi(
                  '/api/referrals',
                  'POST',
                  payload,
                  payload.isDraft ? 'Referral saved as draft' : 'Referral submitted!'
                );
              }}
              onRespondReferral={async (referralId, payload) => {
                await mutateApi(
                  `/api/referrals/${referralId}/respond`,
                  'PATCH',
                  payload,
                  payload.action === 'accept'
                    ? 'Referral accepted'
                    : payload.action === 'request_info'
                    ? 'Information request sent'
                    : 'Referral updated'
                );
              }}
              onOpenTracking={(id) => {
                setTrackedReferralId(id);
                setActiveTab('tracking');
              }}
              onOpenDirectory={() => setActiveTab('directory')}
            />
          )}

          {activeTab === 'tracking' && (
            <TrackingView
              currentUser={currentUser}
              facilities={facilities}
              referrals={referrals}
              selectedReferralId={trackedReferralId}
              onSelectReferral={setTrackedReferralId}
              notificationButton={notificationBellNode}
              onAdvanceTransport={async (referralId, payload) => {
                await mutateApi(
                  `/api/referrals/${referralId}/transport`,
                  'PATCH',
                  payload,
                  'Live transport status updated'
                );
              }}
              onSendMessage={async (referralId, messageText) => {
                const tempId = -Date.now();
                appendMessageToAppData(referralId, {
                  messageId: tempId,
                  referralId,
                  senderFacilityId: currentUser.facilityId,
                  senderUserId: currentUser.userId,
                  senderName: currentUser.fullName,
                  messageText,
                  createdAt: new Date().toISOString(),
                });

                try {
                  const res = await authFetch(`/api/referrals/${referralId}/messages`, {
                    method: 'POST',
                    body: JSON.stringify({ messageText }),
                  });
                  if (!res.ok) {
                    const errBody = await res.json().catch(() => ({}));
                    throw new Error(errBody.error || 'Failed to send message');
                  }
                  const json = await res.json();
                  if (json?.message) {
                    appendMessageToAppData(
                      referralId,
                      json.message as ReferralMessageRecord,
                      tempId
                    );
                    notifySameBrowserTabs({
                      type: 'state:sync',
                      reason: 'message:created',
                      referralId,
                      message: json.message,
                    });
                  }
                  void loadBootstrap(undefined, true);
                } catch (err) {
                  removeTempMessageFromAppData(referralId, tempId);
                  triggerToast(err instanceof Error ? err.message : 'Failed to send message');
                }
              }}
              onCancelReferral={async (referralId) => {
                await mutateApi(
                  `/api/referrals/${referralId}/respond`,
                  'PATCH',
                  { action: 'cancel' },
                  'Referral cancelled'
                );
              }}
            />
          )}

          {activeTab === 'back-referrals' && (
            <BackReferralsView
              currentUser={currentUser}
              referrals={referrals}
              notificationButton={notificationBellNode}
              onSaveOrSendBackReferral={async (referralId, payload) => {
                await mutateApi(
                  `/api/referrals/${referralId}/back-referral`,
                  'POST',
                  payload,
                  payload.submit
                    ? 'Back-referral sent to PHC'
                    : 'Back-referral report saved as draft'
                );
              }}
              onAcknowledgeBackReferral={async (referralId) => {
                await mutateApi(
                  `/api/referrals/${referralId}/back-referral/acknowledge`,
                  'PATCH',
                  {},
                  'Back-referral receipt acknowledged'
                );
              }}
            />
          )}

          {activeTab === 'users' && canOpenUsersRoles && (
            <UsersRolesView
              currentUser={currentUser}
              users={users}
              roleAuditLogs={roleAuditLogs}
              notificationButton={notificationBellNode}
              onApproveOrReject={async (targetUserId, decision) => {
                await mutateApi(
                  `/api/users/${targetUserId}/approval`,
                  'PATCH',
                  { decision },
                  decision === 'approve' ? 'Staff account approved' : 'Sign-up rejected'
                );
              }}
              onUpdateRoles={async (targetUserId, payload) => {
                await mutateApi(
                  `/api/users/${targetUserId}/roles`,
                  'PATCH',
                  payload,
                  'Staff roles updated'
                );
              }}
              onInviteStaff={async (payload) => {
                await mutateApi(
                  '/api/users/invite',
                  'POST',
                  payload,
                  `Invitation created for ${payload.fullName}`
                );
              }}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              currentUser={currentUser}
              facilities={facilities}
              authMethodLabel={
                firebaseUser
                  ? 'Google Account verified'
                  : 'Facility Email & Password verified'
              }
              notificationButton={notificationBellNode}
              onSaveProfile={async (payload) => {
                await mutateApi('/api/me/profile', 'PATCH', payload, 'Profile settings saved');
              }}
              onSaveFacilityDetails={async (facilityId, payload) => {
                await mutateApi(
                  `/api/facilities/${facilityId}/details`,
                  'PATCH',
                  payload,
                  'Facility details updated'
                );
              }}
              onSwitchFacility={async (facilityId) => {
                await mutateApi(
                  '/api/me/facility',
                  'PATCH',
                  { facilityId },
                  'Switched active facility view'
                );
              }}
              onOpenUsersRoles={() => setActiveTab('users')}
              onOpenDirectory={() => setActiveTab('directory')}
              onLogout={handleLogout}
            />
          )}

          <footer className="mt-8 pt-4 border-t border-slate-200/70 flex flex-col sm:flex-row items-center justify-between gap-2">
            <DataPrivacyDisclaimer />
            <span className="text-[11px] text-slate-400">
              RUSH · Referral Update &amp; Status Hub
            </span>
          </footer>
        </main>

        {/* MOBILE BOTTOM NAVIGATION BAR */}
        <nav className="lg:hidden fixed bottom-0 inset-x-0 bg-white border-t border-slate-200 px-2 py-1.5 flex items-center justify-around z-40">
          {[
            ...navItems,
            {
              id: 'settings' as ActiveTab,
              label: 'Settings',
              mobileLabel: 'Settings',
              icon: Settings,
            },
          ].map((item) => {
            const Icon = item.icon;
            const isActive =
              activeTab === item.id || (item.id === 'settings' && activeTab === 'users');
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex flex-col items-center justify-center py-1 px-2 rounded-lg transition cursor-pointer ${
                  isActive ? 'text-[#1C75B4]' : 'text-slate-500'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span className="text-[10px] font-semibold mt-0.5">{item.mobileLabel}</span>
              </button>
            );
          })}
        </nav>
      </div>
    </ErrorBoundary>
  );
}

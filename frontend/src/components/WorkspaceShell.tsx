import React, { useState } from 'react';
import {
  Activity,
  Bell,
  Bot,
  Compass,
  FileWarning,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  Radar,
  Settings,
  ShieldCheck,
  Truck,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { AppPage } from '../types/lifegrid';
import { EmptyStatePanel, ErrorStatePanel, LoadingSkeletonRows } from './SharedUi';

interface NavGroup {
  label: string;
  items: {
    page: AppPage;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Role Consoles',
    items: [
      { page: 'citizen', label: 'Citizen Portal', icon: Compass },
      { page: 'volunteer', label: 'Volunteer Ops', icon: Users },
      { page: 'admin', label: 'Admin Command', icon: ShieldCheck },
    ],
  },
  {
    label: 'Field & Spatial',
    items: [
      { page: 'incidents', label: 'Incidents & Tracking', icon: FileWarning },
      { page: 'map', label: 'Incident Map', icon: MapPin },
      { page: 'radar', label: 'Relief Gap Radar', icon: Radar },
      { page: 'coordination', label: 'Resources & Units', icon: Truck },
    ],
  },
  {
    label: 'Intelligence & Account',
    items: [
      { page: 'ai', label: 'AI Intelligence', icon: Bot },
      { page: 'notifications', label: 'Notification Centre', icon: Bell },
      { page: 'profile', label: 'Profile & API Settings', icon: Settings },
    ],
  },
];

const PAGE_TITLES: Record<AppPage, string> = {
  landing: 'Overview',
  auth: 'Sign In',
  citizen: 'Citizen Portal',
  volunteer: 'Volunteer Operations',
  admin: 'Admin Command Centre',
  incidents: 'Incident Reporting & Tracking',
  map: 'Interactive Incident Map',
  ai: 'AI Intelligence Hub',
  radar: 'Relief Gap Radar',
  coordination: 'Volunteer & Resource Coordination',
  notifications: 'Notification Centre',
  profile: 'User Profile & Flask API Settings',
};

export const WorkspaceShell: React.FC<{
  children: React.ReactNode;
  primaryAction?: { label: string; onClick: () => void };
}> = ({ children, primaryAction }) => {
  const {
    page,
    navigate,
    user,
    isHydratingAuth,
    logout,
    apiConfig,
    notifications,
    viewStateOverride,
    setViewStateOverride,
    isLoadingData,
    dataError,
    refreshWorkspaceData,
    switchDataMode,
  } = useApp();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const unreadCount = notifications.filter((n) => !n.read).length;

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full bg-[linear-gradient(180deg,#071629_0%,#0b1f38_55%,#08172a_100%)] text-slate-100">
      <div className="px-5 py-5 border-b border-white/10 flex items-center justify-between">
        <button
          type="button"
          onClick={() => navigate('landing')}
          className="text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-400 rounded"
        >
          <span className="font-display text-lg font-extrabold tracking-tight text-white whitespace-nowrap">
            LIFEGRID AI
          </span>
        </button>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1.5 text-slate-300 hover:text-white rounded"
          aria-label="Close navigation menu"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
        {NAV_GROUPS.map((group) => (
          <div key={group.label}>
            <p className="px-3 mb-2 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500">
              {group.label}
            </p>
            <nav className="space-y-1" aria-label={group.label}>
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = page === item.page;
                return (
                  <button
                    key={item.page}
                    type="button"
                    onClick={() => {
                      navigate(item.page);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-teal-400 text-navy-950 shadow-lg shadow-teal-950/20'
                        : 'text-slate-300 hover:bg-white/8 hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 truncate">
                      <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.page === 'notifications' && unreadCount > 0 && (
                      <span className="text-xs font-mono tabular-nums text-teal-200">
                        {unreadCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>
        ))}
      </div>

      <div className="p-4 border-t border-white/10 space-y-3">
        <div className="text-xs text-slate-300 space-y-0.5">
          <p className="font-medium text-white truncate">
            {user?.fullName || 'Guest Coordinator'}
          </p>
          <p className="text-slate-400 truncate">
            {user?.role ? `${user.role.charAt(0).toUpperCase()}${user.role.slice(1)}` : 'Preview'} ·{' '}
            {user?.district || 'Karnataka'}
          </p>
        </div>
        <div className="flex items-center justify-between gap-2 pt-1">
          <button
            type="button"
            onClick={() => navigate('profile')}
            className="text-xs font-medium text-teal-300 hover:text-teal-200 whitespace-nowrap"
          >
            API Settings
          </button>
          <button
            type="button"
            onClick={logout}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300 hover:text-white whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            Sign Out
          </button>
        </div>
      </div>
    </div>
  );

  const renderMainBody = () => {
    if (isHydratingAuth || isLoadingData || viewStateOverride === 'loading') {
      return (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-sm text-slate-600">
              {apiConfig.mode === 'live_flask'
                ? `Fetching live records from ${apiConfig.baseUrl}...`
                : 'Simulating workspace loading state...'}
            </p>
            {viewStateOverride === 'loading' && (
              <button
                type="button"
                onClick={() => setViewStateOverride('populated')}
                className="text-xs font-medium text-teal-700 hover:underline"
              >
                Restore Populated View
              </button>
            )}
          </div>
          <LoadingSkeletonRows rows={5} />
        </div>
      );
    }

    if (apiConfig.mode === 'live_flask' && !user && page !== 'profile') {
      return (
        <EmptyStatePanel
          title="Sign in required for Live Flask API mode"
          description="Authenticate with your Flask account to load incidents, volunteers, supply depots, and AI advisory modules, or switch to Demonstration Mode."
          actionLabel="Sign In to Flask API"
          onAction={() => navigate('auth')}
        />
      );
    }

    if (dataError || viewStateOverride === 'error') {
      return (
        <ErrorStatePanel
          errorMessage={
            dataError ||
            `Simulated connection timeout waiting for Flask REST API at ${apiConfig.baseUrl}.`
          }
          onRetry={() => {
            setViewStateOverride('populated');
            void refreshWorkspaceData();
          }}
          onSwitchToDemo={() => {
            setViewStateOverride('populated');
            switchDataMode('demo');
          }}
        />
      );
    }

    if (viewStateOverride === 'empty') {
      return (
        <EmptyStatePanel
          title="No active emergency records in this workspace view"
          description="When connected to your Python Flask and MySQL backend, reported incidents, dispatched units, and relief depot balances will appear here."
          actionLabel="Restore Demonstration Records"
          onAction={() => setViewStateOverride('populated')}
        />
      );
    }

    return children;
  };

  return (
    <div className="min-h-screen bg-[#f3f6fa] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 border-r border-navy-900">
        <div className="sticky top-0 h-screen">{renderSidebarContent()}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-navy-950/60"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-72 max-w-[85vw] h-full z-10">
            {renderSidebarContent()}
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-xl border-b border-slate-200/80 px-4 sm:px-6 lg:px-8 h-[72px] flex items-center justify-between gap-4 shadow-sm shadow-slate-900/[0.02]">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-navy-900 hover:bg-slate-100 rounded-lg"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs text-slate-500 whitespace-nowrap">
                <LayoutDashboard className="w-3.5 h-3.5 text-teal-700 shrink-0" aria-hidden="true" />
                <span>LIFEGRID AI</span>
                <span aria-hidden="true">/</span>
                <span className="text-navy-900 font-medium truncate">
                  {PAGE_TITLES[page]}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5 truncate">
                {apiConfig.mode === 'demo' ? (
                  <span>
                    Demonstration Data · Local preview without live Flask/MySQL server
                  </span>
                ) : (
                  <span className="text-teal-700 font-medium">
                    Live Flask API · {apiConfig.baseUrl}
                  </span>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => navigate('profile')}
              className="hidden sm:inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-navy-900 whitespace-nowrap"
            >
              <Activity className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
              {apiConfig.mode === 'demo' ? 'Demo Mode' : 'Flask Live'}
            </button>

            {primaryAction ? (
              <button
                type="button"
                onClick={primaryAction.onClick}
                className="px-4 py-2 text-xs font-semibold bg-navy-900 text-white rounded-lg hover:bg-navy-800 transition-colors whitespace-nowrap shrink-0"
              >
                {primaryAction.label}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => navigate('incidents')}
                className="px-4 py-2 text-xs font-semibold bg-teal-700 text-white rounded-lg hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0"
              >
                Report Incident
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-7 max-w-[1500px] w-full mx-auto">
          {renderMainBody()}
        </main>
      </div>
    </div>
  );
};

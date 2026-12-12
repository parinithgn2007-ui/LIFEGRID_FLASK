import React, { useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Database,
  RefreshCw,
  Server,
  User,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { MediaUploadControl } from '../components/MediaUploadControl';
import { WorkspaceShell } from '../components/WorkspaceShell';
import { ResilientImage } from '../components/SharedUi';
import { UserRole, ViewStateOverride } from '../types/lifegrid';

export const ProfileSettingsPage: React.FC = () => {
  const {
    user,
    updateCurrentUser,
    refreshCurrentUser,
    loginWithDemoRole,
    apiConfig,
    updateApiConfig,
    switchDataMode,
    healthStatus,
    testFlaskHealth,
    viewStateOverride,
    setViewStateOverride,
  } = useApp();

  const [fullName, setFullName] = useState(user?.fullName || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [district, setDistrict] = useState(user?.district || 'Bengaluru Urban');
  const [preferredLanguage, setPreferredLanguage] = useState<'en' | 'kn' | 'bilingual'>(
    user?.preferredLanguage || 'bilingual'
  );
  const [profileSaved, setProfileSaved] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  const [baseUrlInput, setBaseUrlInput] = useState(apiConfig.baseUrl);
  const [timeoutInput, setTimeoutInput] = useState(String(apiConfig.timeoutMs));
  const [testingHealth, setTestingHealth] = useState(false);

  useEffect(() => {
    if (user) {
      setFullName(user.fullName);
      setPhone(user.phone);
      setDistrict(user.district);
      setPreferredLanguage(user.preferredLanguage);
    }
  }, [user]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileError(null);
    setProfileSaved(false);
    try {
      await updateCurrentUser({
        fullName: fullName.trim(),
        phone: phone.trim(),
        district,
        preferredLanguage,
      });
      setProfileSaved(true);
      window.setTimeout(() => setProfileSaved(false), 3000);
    } catch (err) {
      setProfileError(
        err instanceof Error ? err.message : 'Failed to save profile preferences.'
      );
    }
  };

  const handleSaveApiConfig = (e: React.FormEvent) => {
    e.preventDefault();
    updateApiConfig({
      baseUrl: baseUrlInput.trim(),
      timeoutMs: Math.max(1000, Number(timeoutInput) || 8000),
    });
  };

  const handleRunHealthCheck = async () => {
    updateApiConfig({
      baseUrl: baseUrlInput.trim(),
      timeoutMs: Math.max(1000, Number(timeoutInput) || 8000),
    });
    setTestingHealth(true);
    try {
      await testFlaskHealth();
    } finally {
      setTestingHealth(false);
    }
  };

  return (
    <WorkspaceShell>
      <div className="space-y-6">
        <div>
          <h1 className="font-display text-2xl font-bold text-navy-950">
            User Profile & Flask API Settings
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Configure your account language, switch demonstration roles, and connect your external
            Python Flask + MySQL REST backend.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: User Profile Form */}
          <section className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6">
            <div className="flex items-center gap-2.5 pb-4 border-b border-slate-100">
              <User className="w-5 h-5 text-teal-700" aria-hidden="true" />
              <h2 className="font-display text-base font-bold text-navy-950">
                Responder / Citizen Profile
              </h2>
            </div>

            {user && (
              <div className="mt-5 p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center gap-4">
                <div className="w-16 h-16 rounded-full overflow-hidden border border-slate-200 bg-navy-900 text-white flex items-center justify-center shrink-0 font-display font-bold text-lg">
                  {user.avatarUrl ? (
                    <ResilientImage
                      src={user.avatarUrl}
                      alt={user.fullName}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    user.fullName
                      .split(' ')
                      .map((p) => p[0])
                      .slice(0, 2)
                      .join('')
                      .toUpperCase()
                  )}
                </div>
                <div className="flex-1 min-w-0 space-y-2">
                  <div>
                    <p className="text-xs font-semibold text-navy-950">Profile Photograph</p>
                    <p className="text-[11px] text-slate-500">
                      Stored in Cloudinary under{' '}
                      <span className="font-mono">
                        {user.role === 'volunteer' ? 'volunteers/' : 'profiles/'}
                      </span>
                    </p>
                  </div>
                  <MediaUploadControl
                    apiConfig={apiConfig}
                    category={user.role === 'volunteer' ? 'volunteers' : 'profiles'}
                    entityType="profile"
                    entityId={user.id}
                    existingAssetId={user.avatarAssetId}
                    uploadLabel="Upload Avatar"
                    replaceLabel="Replace Avatar"
                    onUploaded={(asset) => {
                      if (apiConfig.mode === 'live_flask') {
                        void refreshCurrentUser();
                      } else {
                        void updateCurrentUser({ avatarUrl: asset.secureUrl });
                      }
                    }}
                    onDeleted={() => {
                      void refreshCurrentUser();
                    }}
                    onDemoFileSelected={(file) => {
                      const reader = new FileReader();
                      reader.onload = () => {
                        if (typeof reader.result === 'string') {
                          void updateCurrentUser({ avatarUrl: reader.result });
                        }
                      };
                      reader.readAsDataURL(file);
                    }}
                  />
                </div>
              </div>
            )}

            <form onSubmit={handleSaveProfile} className="mt-5 space-y-4 text-xs">
              {profileError && (
                <p className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {profileError}
                </p>
              )}
              <div>
                <label className="block font-medium text-slate-700 mb-1">Full Name</label>
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Mobile Number
                  </label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Assigned District
                  </label>
                  <select
                    value={district}
                    onChange={(e) => setDistrict(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Bengaluru Urban">Bengaluru Urban</option>
                    <option value="Kodagu">Kodagu</option>
                    <option value="Dakshina Kannada">Dakshina Kannada</option>
                    <option value="Mysuru">Mysuru</option>
                    <option value="Hassan">Hassan</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Interface & Alert Language
                </label>
                <select
                  value={preferredLanguage}
                  onChange={(e) =>
                    setPreferredLanguage(e.target.value as 'en' | 'kn' | 'bilingual')
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="bilingual">Bilingual (English + ಕನ್ನಡ)</option>
                  <option value="en">English</option>
                  <option value="kn">ಕನ್ನಡ (Kannada)</option>
                </select>
              </div>

              <div className="flex items-center justify-between pt-2">
                {profileSaved ? (
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700">
                    <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                    Profile Preferences Saved
                  </span>
                ) : (
                  <span className="text-slate-500">
                    Current Role: {user?.role || 'Demo Preview'}
                  </span>
                )}
                <button
                  type="submit"
                  className="px-4 py-2 font-semibold bg-navy-900 text-white rounded-lg hover:bg-navy-800"
                >
                  Save Profile
                </button>
              </div>
            </form>

            {/* Quick Role Switcher in Demo Mode */}
            <div className="mt-6 pt-5 border-t border-slate-200">
              <p className="text-xs font-semibold text-navy-900">
                Switch Demonstration Role Console
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {(['citizen', 'volunteer', 'admin'] as UserRole[]).map((roleOption) => (
                  <button
                    key={roleOption}
                    type="button"
                    onClick={() => loginWithDemoRole(roleOption, 'profile')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors capitalize ${
                      user?.role === roleOption
                        ? 'bg-teal-700 border-teal-700 text-white'
                        : 'bg-white border-slate-200 text-navy-900 hover:border-teal-600'
                    }`}
                  >
                    {roleOption}
                  </button>
                ))}
              </div>
            </div>
          </section>

          {/* Right: Flask REST API Connector & UI State Simulator */}
          <div className="lg:col-span-6 space-y-6">
            <section className="bg-white border border-slate-200 rounded-xl p-6">
              <div className="flex items-center justify-between pb-4 border-b border-slate-100">
                <div className="flex items-center gap-2.5">
                  <Server className="w-5 h-5 text-teal-700" aria-hidden="true" />
                  <h2 className="font-display text-base font-bold text-navy-950">
                    Python Flask + MySQL REST Connector
                  </h2>
                </div>
                <Database className="w-4 h-4 text-slate-400" aria-hidden="true" />
              </div>

              <div className="mt-4 flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
                <button
                  type="button"
                  onClick={() => switchDataMode('demo')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                    apiConfig.mode === 'demo'
                      ? 'bg-white text-navy-950 shadow-sm'
                      : 'text-slate-600 hover:text-navy-900'
                  }`}
                >
                  Demonstration Data
                </button>
                <button
                  type="button"
                  onClick={() => switchDataMode('live_flask')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                    apiConfig.mode === 'live_flask'
                      ? 'bg-navy-900 text-white shadow-sm'
                      : 'text-slate-600 hover:text-navy-900'
                  }`}
                >
                  Live Flask API
                </button>
              </div>

              <form onSubmit={handleSaveApiConfig} className="mt-4 space-y-4 text-xs">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Flask API Base URL
                  </label>
                  <input
                    type="url"
                    value={baseUrlInput}
                    onChange={(e) => setBaseUrlInput(e.target.value)}
                    placeholder="http://localhost:5000/api/v1"
                    className="w-full px-3.5 py-2 font-mono text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Request Timeout (ms)
                  </label>
                  <input
                    type="number"
                    min={1000}
                    max={30000}
                    value={timeoutInput}
                    onChange={(e) => setTimeoutInput(e.target.value)}
                    className="w-36 px-3.5 py-2 font-mono text-xs border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="submit"
                    className="px-4 py-2 font-semibold bg-navy-900 text-white rounded-lg hover:bg-navy-800"
                  >
                    Save API URL
                  </button>
                  <button
                    type="button"
                    onClick={handleRunHealthCheck}
                    disabled={testingHealth}
                    className="inline-flex items-center gap-1.5 px-4 py-2 font-semibold bg-white border border-slate-300 text-navy-900 rounded-lg hover:bg-slate-50"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${testingHealth ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                    {testingHealth ? 'Checking /health...' : 'Test Connection (/health)'}
                  </button>
                </div>
              </form>

              {healthStatus && (
                <div
                  className={`mt-4 p-3.5 rounded-lg border text-xs ${
                    healthStatus.reachable
                      ? 'bg-teal-50 border-teal-200 text-teal-900'
                      : 'bg-red-50 border-red-200 text-red-900'
                  }`}
                >
                  <p className="font-semibold">
                    {healthStatus.reachable
                      ? `Connected to Flask (${healthStatus.databaseEngine}) · ${healthStatus.latencyMs} ms`
                      : 'Flask Endpoint Unreachable'}
                  </p>
                  {healthStatus.errorMessage && (
                    <p className="mt-1 leading-relaxed">{healthStatus.errorMessage}</p>
                  )}
                </div>
              )}
            </section>

            {/* UI State Resilience Preview */}
            <section className="bg-white border border-slate-200 rounded-xl p-6">
              <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
                <Activity className="w-4 h-4 text-teal-700" aria-hidden="true" />
                <h2 className="font-display text-sm font-bold text-navy-950">
                  Workspace State Preview (Loading / Empty / Error)
                </h2>
              </div>
              <p className="text-xs text-slate-600 mt-2">
                Inspect how every workspace page behaves under loading, empty database, or HTTP
                failure states.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {(
                  [
                    ['populated', 'Populated Data'],
                    ['loading', 'Loading Skeleton'],
                    ['empty', 'Empty State'],
                    ['error', 'Error / Retry'],
                  ] as [ViewStateOverride, string][]
                ).map(([stateKey, label]) => (
                  <button
                    key={stateKey}
                    type="button"
                    onClick={() => setViewStateOverride(stateKey)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                      viewStateOverride === stateKey
                        ? 'bg-navy-900 border-navy-900 text-white'
                        : 'bg-white border-slate-200 text-slate-700 hover:border-teal-600'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </section>
          </div>
        </div>
      </div>
    </WorkspaceShell>
  );
};

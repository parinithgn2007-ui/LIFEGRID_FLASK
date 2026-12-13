import React, { useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  PhoneCall,
  RefreshCw,
  ShieldCheck,
  User,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { DISTRICT_NAMES, INDIA_STATES_AND_UTS } from '../data/districts';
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
    switchDataMode,
    healthStatus,
    testFlaskHealth,
    viewStateOverride,
    setViewStateOverride,
  } = useApp();

  const [fullName, setFullName] = useState(user?.fullName || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [stateName, setStateName] = useState(user?.state || 'Karnataka');
  const [district, setDistrict] = useState(user?.district || 'Bengaluru Urban');
  const [preferredLanguage, setPreferredLanguage] = useState<'en' | 'kn' | 'bilingual'>(
    user?.preferredLanguage || 'bilingual'
  );
  const [profileSaved, setProfileSaved] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [testingHealth, setTestingHealth] = useState(false);

  const isAdmin = user?.role === 'admin';
  const showDevTools = import.meta.env.DEV && isAdmin;

  useEffect(() => {
    if (user) {
      setFullName(user.fullName);
      setPhone(user.phone);
      setStateName(user.state || 'Karnataka');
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
        state: stateName.trim() || 'Karnataka',
        district: district.trim() || 'Bengaluru Urban',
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

  const handleRunHealthCheck = async () => {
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
          <h1 className="font-display text-xl sm:text-2xl font-bold text-navy-950">
            Profile & Account Settings
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Manage your responder or citizen contact information, district assignment, and alert language preferences.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: User Profile Form */}
          <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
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
                    <p className="text-xs text-slate-500">
                      Upload a clear PNG, JPG, or WEBP portrait (max 5 MB).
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
                    onUploaded={async (asset) => {
                      if (apiConfig.mode === 'live_flask') {
                        await refreshCurrentUser();
                      } else {
                        await updateCurrentUser({ avatarUrl: asset.secureUrl });
                      }
                    }}
                    onDeleted={async () => {
                      await refreshCurrentUser();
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

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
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
                    State / UT
                  </label>
                  <input
                    type="text"
                    list="profile-india-states"
                    value={stateName}
                    onChange={(e) => setStateName(e.target.value)}
                    placeholder="Any Indian State / UT"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  />
                  <datalist id="profile-india-states">
                    {INDIA_STATES_AND_UTS.map((s) => (
                      <option key={s} value={s} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Assigned District
                  </label>
                  <input
                    type="text"
                    list="profile-india-districts"
                    value={district}
                    onChange={(e) => setDistrict(e.target.value)}
                    placeholder="Any Indian District"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  />
                  <datalist id="profile-india-districts">
                    {DISTRICT_NAMES.map((d) => (
                      <option key={d} value={d} />
                    ))}
                  </datalist>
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
                  <span className="text-slate-500 capitalize">
                    Account Role: {user?.role || 'Member'}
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
          </section>

          {/* Right: Role & Account Governance + Admin/Dev Diagnostics */}
          <div className="lg:col-span-5 space-y-6">
            <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
                <ShieldCheck className="w-5 h-5 text-teal-700" aria-hidden="true" />
                <h2 className="font-display text-base font-bold text-navy-950">
                  Account & Role Access
                </h2>
              </div>

              <dl className="space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <dt className="text-slate-500">Signed-in Email</dt>
                  <dd className="font-medium text-navy-950">{user?.email || '—'}</dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-slate-500">Assigned Role</dt>
                  <dd className="font-semibold text-teal-700 capitalize">
                    {user?.role || '—'}
                  </dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-slate-500">State / Region</dt>
                  <dd className="font-medium text-navy-950">
                    {user?.district || 'Bengaluru Urban'}, {user?.state || 'Karnataka'}
                  </dd>
                </div>
                {user?.badgeNumber && (
                  <div className="flex items-center justify-between">
                    <dt className="text-slate-500">Responder Badge</dt>
                    <dd className="font-mono font-semibold text-navy-900">
                      {user.badgeNumber}
                    </dd>
                  </div>
                )}
              </dl>

              <div className="pt-3 border-t border-slate-100 flex items-start gap-2.5 text-xs text-slate-600">
                <PhoneCall className="w-4 h-4 text-red-700 shrink-0 mt-0.5" aria-hidden="true" />
                <p>
                  For immediate life-safety emergencies dial <strong className="text-navy-950">112</strong>, medical ambulance <strong className="text-navy-950">108</strong>, or State EOC <strong className="text-navy-950">1070</strong>.
                </p>
              </div>
            </section>

            {/* Authorized Administrators: Read-only Service Health Status */}
            {isAdmin && (
              <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                  <div className="flex items-center gap-2">
                    <Activity className="w-4 h-4 text-teal-700" aria-hidden="true" />
                    <h2 className="font-display text-sm font-bold text-navy-950">
                      System Health Diagnostics
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleRunHealthCheck()}
                    disabled={testingHealth}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-white border border-slate-300 text-navy-900 rounded-lg hover:bg-slate-50 disabled:opacity-60"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${testingHealth ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                    {testingHealth ? 'Checking...' : 'Check Service Health'}
                  </button>
                </div>

                {healthStatus ? (
                  <div
                    className={`p-3.5 rounded-lg border text-xs ${
                      healthStatus.reachable
                        ? 'bg-teal-50 border-teal-200 text-teal-900'
                        : 'bg-red-50 border-red-200 text-red-900'
                    }`}
                  >
                    <p className="font-semibold">
                      {healthStatus.reachable
                        ? `Operational (${healthStatus.databaseEngine}) · ${healthStatus.latencyMs} ms`
                        : 'Service Unreachable'}
                    </p>
                    {healthStatus.errorMessage && (
                      <p className="mt-1 leading-relaxed">{healthStatus.errorMessage}</p>
                    )}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">
                    Run a live health check to verify API and database connectivity.
                  </p>
                )}
              </section>
            )}

            {/* Development Mode Only: Role Preview & State Diagnostics for Authorized Admins */}
            {showDevTools && (
              <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                <div className="pb-3 border-b border-slate-100">
                  <h2 className="font-display text-sm font-bold text-navy-950">
                    Development Diagnostics
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Available only in local development builds for administrator testing.
                  </p>
                </div>

                <div>
                  <p className="text-xs font-semibold text-navy-900 mb-2">Data Mode</p>
                  <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
                    <button
                      type="button"
                      onClick={() => switchDataMode('live_flask')}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                        apiConfig.mode === 'live_flask'
                          ? 'bg-navy-900 text-white shadow-sm'
                          : 'text-slate-600 hover:text-navy-900'
                      }`}
                    >
                      Live Backend
                    </button>
                    <button
                      type="button"
                      onClick={() => switchDataMode('demo')}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                        apiConfig.mode === 'demo'
                          ? 'bg-white text-navy-950 shadow-sm'
                          : 'text-slate-600 hover:text-navy-900'
                      }`}
                    >
                      Demo Preview
                    </button>
                  </div>
                </div>

                <div>
                  <p className="text-xs font-semibold text-navy-900 mb-2">
                    Switch Demo Role
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {(['citizen', 'volunteer', 'admin'] as UserRole[]).map((roleOption) => (
                      <button
                        key={roleOption}
                        type="button"
                        onClick={() => loginWithDemoRole(roleOption, 'profile')}
                        className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 bg-white text-navy-900 hover:border-teal-600 capitalize"
                      >
                        {roleOption}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="text-xs font-semibold text-navy-900 mb-2">
                    UI State Preview
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {(
                      [
                        ['populated', 'Populated'],
                        ['loading', 'Loading'],
                        ['empty', 'Empty'],
                        ['error', 'Error'],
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
                </div>
              </section>
            )}
          </div>
        </div>
      </div>
    </WorkspaceShell>
  );
};

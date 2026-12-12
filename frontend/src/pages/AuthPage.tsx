import React, { useState } from 'react';
import { ArrowLeft, AlertCircle, CheckCircle2, Lock, Server } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { DEMO_IMAGES } from '../data/demoData';
import { UserRole } from '../types/lifegrid';
import { ResilientImage } from '../components/SharedUi';

const DISTRICTS = [
  'Bengaluru Urban',
  'Kodagu',
  'Dakshina Kannada',
  'Mysuru',
  'Hassan',
  'Udupi',
  'Belagavi',
  'Mumbai Suburban',
  'Chennai',
];

export const AuthPage: React.FC = () => {
  const {
    navigate,
    apiConfig,
    switchDataMode,
    loginViaFlask,
    registerViaFlask,
    loginWithDemoRole,
  } = useApp();

  const [authTab, setAuthTab] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('+91 ');
  const [role, setRole] = useState<UserRole>('citizen');
  const [district, setDistrict] = useState('Bengaluru Urban');
  const [preferredLanguage, setPreferredLanguage] = useState<'en' | 'kn' | 'bilingual'>(
    'bilingual'
  );

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formNotice, setFormNotice] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormNotice(null);

    if (!email.trim() || !email.includes('@')) {
      setFormError('Enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setFormError('Password must be at least 6 characters.');
      return;
    }

    if (authTab === 'register') {
      if (fullName.trim().length < 2) {
        setFormError('Enter your full name.');
        return;
      }
      if (phone.replace(/\D/g, '').length < 10) {
        setFormError('Enter a valid 10-digit Indian mobile number.');
        return;
      }
    }

    setSubmitting(true);
    try {
      if (authTab === 'login') {
        await loginViaFlask(email.trim(), password);
      } else {
        await registerViaFlask({
          fullName: fullName.trim(),
          email: email.trim(),
          phone: phone.trim(),
          password,
          role,
          district,
          preferredLanguage,
        });
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Authentication request failed against Flask backend.';
      setFormError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="bg-white border-b border-slate-200 px-4 sm:px-8 h-16 flex items-center justify-between">
        <button
          type="button"
          onClick={() => navigate('landing')}
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-navy-900 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          Back to LIFEGRID AI
        </button>
        <span className="text-xs text-slate-500">
          {apiConfig.mode === 'demo'
            ? 'Demonstration Mode · Local Session'
            : `Live Flask API · ${apiConfig.baseUrl}`}
        </span>
      </header>

      <div className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 lg:py-12 grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        {/* Left Editorial Panel */}
        <div className="lg:col-span-5 hidden lg:flex flex-col rounded-xl overflow-hidden border border-slate-200 bg-navy-950 text-white">
          <div className="relative flex-1 min-h-[320px]">
            <ResilientImage
              src={DEMO_IMAGES.fieldFlood}
              alt="Indian state disaster volunteers assisting coastal residents"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-navy-950 via-navy-950/40 to-transparent" />
            <div className="absolute bottom-0 inset-x-0 p-7">
              <p className="text-xs font-medium text-teal-300">
                Role-Separated Access Control
              </p>
              <h2 className="font-display text-2xl font-bold text-white mt-2">
                One platform for citizens, verified responders, and SEOC administrators.
              </h2>
              <p className="text-sm text-slate-300 mt-3 leading-relaxed">
                When connected to your Python Flask API, sign-in issues JWT Bearer tokens backed by
                your MySQL user registry. In Demonstration Mode, preview any role instantly.
              </p>
            </div>
          </div>
        </div>

        {/* Right Form Panel */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 sm:p-8 flex flex-col justify-between">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-slate-200">
              <div>
                <h1 className="font-display text-2xl font-bold text-navy-950">
                  {authTab === 'login' ? 'Sign in to LIFEGRID AI' : 'Create responder or citizen account'}
                </h1>
                <p className="text-sm text-slate-600 mt-1">
                  Access district incident reporting, volunteer dispatch, and Relief Gap Radar.
                </p>
              </div>

              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('login');
                    setFormError(null);
                  }}
                  className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    authTab === 'login'
                      ? 'bg-white text-navy-950 shadow-sm'
                      : 'text-slate-600 hover:text-navy-900'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('register');
                    setFormError(null);
                  }}
                  className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    authTab === 'register'
                      ? 'bg-white text-navy-950 shadow-sm'
                      : 'text-slate-600 hover:text-navy-900'
                  }`}
                >
                  Register
                </button>
              </div>
            </div>

            {/* Mode Switch Banner */}
            <div className="mt-5 p-4 rounded-lg bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <Server className="w-4 h-4 text-teal-700 mt-0.5 shrink-0" aria-hidden="true" />
                <div className="text-xs text-slate-600">
                  <p className="font-semibold text-navy-900">
                    Backend Connection:{' '}
                    {apiConfig.mode === 'demo' ? 'Demonstration Mode' : 'Live Flask API'}
                  </p>
                  <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                    {apiConfig.mode === 'demo'
                      ? 'Uses local demonstration records; no MySQL write occurs.'
                      : apiConfig.baseUrl}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  switchDataMode(apiConfig.mode === 'demo' ? 'live_flask' : 'demo')
                }
                className="text-xs font-semibold text-teal-700 hover:text-teal-800 whitespace-nowrap"
              >
                {apiConfig.mode === 'demo' ? 'Switch to Live Flask' : 'Use Demo Mode'}
              </button>
            </div>

            {formError && (
              <div
                role="alert"
                className="mt-5 p-3.5 rounded-lg bg-red-50 border border-red-200 flex items-start gap-2.5 text-xs text-red-800"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{formError}</span>
              </div>
            )}

            {formNotice && (
              <div className="mt-5 p-3.5 rounded-lg bg-teal-50 border border-teal-200 flex items-start gap-2.5 text-xs text-teal-900">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{formNotice}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              {authTab === 'register' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="auth-fullname"
                      className="block text-xs font-medium text-slate-700 mb-1.5"
                    >
                      Full Name
                    </label>
                    <input
                      id="auth-fullname"
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="e.g. Rohan Deshmukh"
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600 focus:border-teal-600"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="auth-phone"
                      className="block text-xs font-medium text-slate-700 mb-1.5"
                    >
                      Mobile Number
                    </label>
                    <input
                      id="auth-phone"
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+91 98450 00000"
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600 focus:border-teal-600"
                    />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="auth-email"
                    className="block text-xs font-medium text-slate-700 mb-1.5"
                  >
                    Email Address
                  </label>
                  <input
                    id="auth-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@district.gov.in"
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600 focus:border-teal-600"
                  />
                </div>
                <div>
                  <label
                    htmlFor="auth-password"
                    className="block text-xs font-medium text-slate-700 mb-1.5"
                  >
                    Password
                  </label>
                  <input
                    id="auth-password"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600 focus:border-teal-600"
                  />
                </div>
              </div>

              {authTab === 'register' && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label
                      htmlFor="auth-role"
                      className="block text-xs font-medium text-slate-700 mb-1.5"
                    >
                      Account Role
                    </label>
                    <select
                      id="auth-role"
                      value={role}
                      onChange={(e) => setRole(e.target.value as UserRole)}
                      className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
                    >
                      <option value="citizen">Citizen</option>
                      <option value="volunteer">Verified Volunteer</option>
                      <option value="admin">Admin Coordinator</option>
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="auth-district"
                      className="block text-xs font-medium text-slate-700 mb-1.5"
                    >
                      Primary District
                    </label>
                    <select
                      id="auth-district"
                      value={district}
                      onChange={(e) => setDistrict(e.target.value)}
                      className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
                    >
                      {DISTRICTS.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="auth-lang"
                      className="block text-xs font-medium text-slate-700 mb-1.5"
                    >
                      Language
                    </label>
                    <select
                      id="auth-lang"
                      value={preferredLanguage}
                      onChange={(e) =>
                        setPreferredLanguage(e.target.value as 'en' | 'kn' | 'bilingual')
                      }
                      className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
                    >
                      <option value="bilingual">English + ಕನ್ನಡ</option>
                      <option value="en">English Only</option>
                      <option value="kn">ಕನ್ನಡ (Kannada)</option>
                    </select>
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold bg-navy-900 text-white rounded-lg hover:bg-navy-800 disabled:opacity-60 transition-colors"
              >
                <Lock className="w-4 h-4" aria-hidden="true" />
                {submitting
                  ? 'Connecting to Flask Auth...'
                  : authTab === 'login'
                  ? apiConfig.mode === 'demo'
                    ? 'Sign In (Demonstration Session)'
                    : 'Sign In via Flask API'
                  : apiConfig.mode === 'demo'
                  ? 'Create Demonstration Account'
                  : 'Register via Flask API'}
              </button>
            </form>
          </div>

          {/* Instant Demonstration Role Entry */}
          <div className="mt-8 pt-6 border-t border-slate-200">
            <p className="text-xs font-semibold text-navy-900">
              Instant Demonstration Access (Preview UI without Flask server)
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Loads labeled demonstration data locally to inspect all 12 role views and workflows.
            </p>
            <div className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-3">
              <button
                type="button"
                onClick={() => loginWithDemoRole('citizen')}
                className="px-3.5 py-2.5 text-left border border-slate-200 rounded-lg hover:border-teal-600 hover:bg-teal-50/40 transition-colors"
              >
                <span className="block text-xs font-semibold text-navy-950">Citizen Demo</span>
                <span className="block text-[11px] text-slate-500 mt-0.5">
                  Ananya Rao · Bengaluru
                </span>
              </button>
              <button
                type="button"
                onClick={() => loginWithDemoRole('volunteer')}
                className="px-3.5 py-2.5 text-left border border-slate-200 rounded-lg hover:border-teal-600 hover:bg-teal-50/40 transition-colors"
              >
                <span className="block text-xs font-semibold text-navy-950">Volunteer Demo</span>
                <span className="block text-[11px] text-slate-500 mt-0.5">
                  Karthik Hegde · Kodagu
                </span>
              </button>
              <button
                type="button"
                onClick={() => loginWithDemoRole('admin')}
                className="px-3.5 py-2.5 text-left border border-slate-200 rounded-lg hover:border-teal-600 hover:bg-teal-50/40 transition-colors"
              >
                <span className="block text-xs font-semibold text-navy-950">Admin SEOC Demo</span>
                <span className="block text-[11px] text-slate-500 mt-0.5">
                  Dr. Meenakshi Nair · SEOC
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  ShieldCheck,
  UserCheck,
  Users,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { DEMO_IMAGES } from '../data/demoData';
import { DISTRICT_NAMES, INDIA_STATES_AND_UTS } from '../data/districts';
import { UserRole } from '../types/lifegrid';
import { ResilientImage } from '../components/SharedUi';

const LOGIN_PORTALS: { role: UserRole; label: string; hint: string }[] = [
  { role: 'citizen', label: 'Citizen Portal', hint: 'Report hazards & track local incidents' },
  { role: 'volunteer', label: 'Volunteer Ops', hint: 'Manage duty status & field missions' },
  { role: 'admin', label: 'Admin SEOC', hint: 'Verify reports, dispatch & supply hubs' },
];

export const AuthPage: React.FC = () => {
  const {
    user,
    navigate,
    logout,
    loginViaFlask,
    registerViaFlask,
    loginWithDemoRole,
  } = useApp();

  const [authTab, setAuthTab] = useState<'login' | 'register'>('login');
  const [loginPortal, setLoginPortal] = useState<UserRole>('citizen');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('+91 ');
  const [role, setRole] = useState<UserRole>('citizen');
  const [stateName, setStateName] = useState('Karnataka');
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

    if (!email.trim() || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) {
      setFormError('Enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setFormError('Password must be at least 6 characters.');
      return;
    }

    if (authTab === 'register') {
      if (password !== confirmPassword) {
        setFormError('Password confirmation does not match.');
        return;
      }
      if (fullName.trim().length < 2) {
        setFormError('Enter your full name (at least 2 characters).');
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
          role: role === 'volunteer' ? 'volunteer' : 'citizen',
          district: district.trim() || 'Bengaluru Urban',
          state: stateName.trim() || 'Karnataka',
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
          Emergency Response & Coordination Portal
        </span>
      </header>

      <div className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 lg:py-12 grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        {/* Left Editorial Panel */}
        <div className="lg:col-span-5 hidden lg:flex flex-col rounded-xl overflow-hidden border border-slate-200 bg-navy-950 text-white">
          <div className="relative flex-1 min-h-[320px] flex flex-col">
            <div className="flex-1 overflow-hidden">
              <ResilientImage
                src={DEMO_IMAGES.fieldFlood}
                alt="Indian state disaster volunteers assisting coastal residents"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="bg-navy-950 border-t border-navy-800 p-6">
              <p className="text-xs font-medium text-teal-300">
                Role-Separated Access Control
              </p>
              <h2 className="font-display text-xl font-bold text-white mt-2">
                One platform for citizens, verified responders, and SEOC administrators.
              </h2>
              <p className="text-sm text-slate-300 mt-2.5 leading-relaxed">
                Sign in with your district or citizen credentials to report hazards, coordinate field teams, and monitor relief depot readiness.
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

            {user && (
              <div className="mt-5 p-4 rounded-xl bg-teal-50/70 border border-teal-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="text-xs text-teal-950">
                  <p className="font-semibold">
                    Signed in as {user.fullName} ({user.role})
                  </p>
                  <p className="text-teal-800 mt-0.5">
                    Your session is active. Continue to your workspace or sign out to switch accounts.
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => navigate(user.role)}
                    className="px-3.5 py-1.5 text-xs font-semibold bg-navy-900 text-white rounded-lg hover:bg-navy-800"
                  >
                    Open {user.role.charAt(0).toUpperCase() + user.role.slice(1)} Console
                  </button>
                  <button
                    type="button"
                    onClick={logout}
                    className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50"
                  >
                    Sign Out
                  </button>
                </div>
              </div>
            )}

            {authTab === 'login' && (
              <div className="mt-5 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {LOGIN_PORTALS.map((portal) => {
                  const Icon =
                    portal.role === 'admin'
                      ? ShieldCheck
                      : portal.role === 'volunteer'
                      ? Users
                      : UserCheck;
                  const active = loginPortal === portal.role;
                  return (
                    <button
                      key={portal.role}
                      type="button"
                      onClick={() => {
                        setLoginPortal(portal.role);
                        setFormError(null);
                      }}
                      className={`p-3 rounded-lg border text-left transition-colors ${
                        active
                          ? 'border-teal-600 bg-teal-50/60'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <Icon
                          className={`w-4 h-4 ${active ? 'text-teal-700' : 'text-slate-500'}`}
                          aria-hidden="true"
                        />
                        <span className="text-xs font-semibold text-navy-950">{portal.label}</span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-1">{portal.hint}</p>
                    </button>
                  );
                })}
              </div>
            )}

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
                  <div className="relative">
                    <input
                      id="auth-password"
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Minimum 6 characters"
                      className="w-full pl-3.5 pr-10 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600 focus:border-teal-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-navy-900"
                    >
                      {showPassword ? (
                        <EyeOff className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <Eye className="w-4 h-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>
              </div>

              {authTab === 'register' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
                  <div>
                    <label
                      htmlFor="auth-confirm-password"
                      className="block text-xs font-medium text-slate-700 mb-1.5"
                    >
                      Confirm Password
                    </label>
                    <input
                      id="auth-confirm-password"
                      type={showPassword ? 'text' : 'password'}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter password"
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600 focus:border-teal-600"
                    />
                  </div>
                  <div className="sm:pt-7 text-xs space-y-1">
                    <p className={password.length >= 6 ? 'text-teal-700 font-medium' : 'text-slate-500'}>
                      {password.length >= 6 ? '✓' : '•'} At least 6 characters
                    </p>
                    <p
                      className={
                        confirmPassword && password === confirmPassword
                          ? 'text-teal-700 font-medium'
                          : 'text-slate-500'
                      }
                    >
                      {confirmPassword && password === confirmPassword ? '✓' : '•'} Passwords match
                    </p>
                  </div>
                </div>
              )}

              {authTab === 'register' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label
                      htmlFor="auth-role"
                      className="block text-xs font-medium text-slate-700 mb-1.5"
                    >
                      Account Role
                    </label>
                    <select
                      id="auth-role"
                      value={role === 'volunteer' ? 'volunteer' : 'citizen'}
                      onChange={(e) => setRole(e.target.value as UserRole)}
                      className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
                    >
                      <option value="citizen">Citizen</option>
                      <option value="volunteer">Verified Volunteer</option>
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="auth-state"
                      className="block text-xs font-medium text-slate-700 mb-1.5"
                    >
                      State / UT
                    </label>
                    <input
                      id="auth-state"
                      type="text"
                      list="auth-india-states"
                      value={stateName}
                      onChange={(e) => setStateName(e.target.value)}
                      placeholder="Any Indian State"
                      className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                    <datalist id="auth-india-states">
                      {INDIA_STATES_AND_UTS.map((s) => (
                        <option key={s} value={s} />
                      ))}
                    </datalist>
                  </div>
                  <div>
                    <label
                      htmlFor="auth-district"
                      className="block text-xs font-medium text-slate-700 mb-1.5"
                    >
                      Primary District
                    </label>
                    <input
                      id="auth-district"
                      type="text"
                      list="auth-india-districts"
                      value={district}
                      onChange={(e) => setDistrict(e.target.value)}
                      placeholder="Enter any Indian district"
                      className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                    <datalist id="auth-india-districts">
                      {DISTRICT_NAMES.map((d) => (
                        <option key={d} value={d} />
                      ))}
                    </datalist>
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
                  ? authTab === 'login'
                    ? 'Signing In...'
                    : 'Creating Account...'
                  : authTab === 'login'
                  ? 'Sign In'
                  : 'Create Account'}
              </button>
            </form>
          </div>

          {/* Development-only Instant Demonstration Role Entry */}
          {import.meta.env.DEV && (
            <div className="mt-8 pt-6 border-t border-slate-200">
              <p className="text-xs font-semibold text-navy-900">
                Development Mode · Instant Demonstration Access
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Available in local development only to preview role workspaces with sample data.
              </p>
              <div className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-3">
                <button
                  type="button"
                  onClick={() => loginWithDemoRole('citizen')}
                  className="px-3.5 py-2.5 text-left border border-slate-200 rounded-lg hover:border-teal-600 hover:bg-teal-50/40 transition-colors"
                >
                  <span className="block text-xs font-semibold text-navy-950">Citizen Demo</span>
                  <span className="block text-xs text-slate-500 mt-0.5">
                    Ananya Rao · Bengaluru
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => loginWithDemoRole('volunteer')}
                  className="px-3.5 py-2.5 text-left border border-slate-200 rounded-lg hover:border-teal-600 hover:bg-teal-50/40 transition-colors"
                >
                  <span className="block text-xs font-semibold text-navy-950">Volunteer Demo</span>
                  <span className="block text-xs text-slate-500 mt-0.5">
                    Karthik Hegde · Kodagu
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => loginWithDemoRole('admin')}
                  className="px-3.5 py-2.5 text-left border border-slate-200 rounded-lg hover:border-teal-600 hover:bg-teal-50/40 transition-colors"
                >
                  <span className="block text-xs font-semibold text-navy-950">Admin SEOC Demo</span>
                  <span className="block text-xs text-slate-500 mt-0.5">
                    Dr. Meenakshi Nair · SEOC
                  </span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Award,
  Compass,
  Languages,
  MapPin,
  Package,
  PhoneCall,
  Plus,
  ShieldAlert,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { WorkspaceShell } from '../components/WorkspaceShell';
import {
  SeverityText,
  StatusText,
  VerificationBadge,
  formatCategoryLabel,
  formatTimeAgo,
} from '../components/SharedUi';

const CITIZEN_ADVISORIES = [
  {
    id: 'adv-1',
    district: 'Bengaluru Urban',
    en: 'Avoid Bellandur ORR Service Road near EcoSpace until tree clearance completes. Emergency bypass lane open for ambulances.',
    kn: 'ಬೆಳ್ಳಂದೂರು ಓಆರ್‌ಆರ್ ಸರ್ವಿಸ್ ರಸ್ತೆಯಲ್ಲಿ ಮರ ತೆರವು ಪೂರ್ಣಗೊಳ್ಳುವವರೆಗೆ ಸಂಚಾರ ತಪ್ಪಿಸಿ. ಆಂಬ್ಯುಲೆನ್ಸ್ ಮಾರ್ಗ ತೆರೆದಿದೆ.',
    updated: '04:45 IST',
  },
  {
    id: 'adv-2',
    district: 'Kodagu & Coastal Belt',
    en: 'Boil drinking water or collect sealed 20L canisters from nearest Gram Panchayat relief depot.',
    kn: 'ಕುಡಿಯುವ ನೀರನ್ನು ಕುದಿಸಿ ಕುಡಿಯಿರಿ ಅಥವಾ ಹತ್ತಿರದ ಗ್ರಾಮ ಪಂಚಾಯಿತಿ ಪರಿಹಾರ ಕೇಂದ್ರದಿಂದ 20 ಲೀ. ನೀರು ಪಡೆಯಿರಿ.',
    updated: '04:10 IST',
  },
];

export const CitizenDashboard: React.FC = () => {
  const { user, apiConfig, incidents, supplyHubs, notifications, navigate, setSelectedIncidentId } = useApp();
  const [advisoryLang, setAdvisoryLang] = useState<'bilingual' | 'en' | 'kn'>('bilingual');

  const activeIncidents = incidents.filter((inc) => inc.status !== 'resolved');
  const citizenDistrict = user?.district || 'Bengaluru Urban';

  return (
    <WorkspaceShell
      primaryAction={{
        label: 'Report New Incident',
        onClick: () => navigate('incidents'),
      }}
    >
      <div className="space-y-6">
        {/* Top Citizen Orientation Banner */}
        <section className="relative overflow-hidden bg-[radial-gradient(circle_at_90%_10%,rgba(45,212,191,0.2),transparent_32%),linear-gradient(120deg,#071629_0%,#102d4b_100%)] text-white rounded-2xl p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6 shadow-xl shadow-navy-950/10">
          <div className="max-w-2xl">
            <p className="text-xs font-medium text-teal-300">
              Citizen Emergency Portal · {citizenDistrict}
            </p>
            <h1 className="font-display text-xl sm:text-2xl font-bold mt-1.5">
              Report hazards, track response teams, and locate verified relief camps.
            </h1>
            <p className="text-sm text-slate-300 mt-2 leading-relaxed">
              For life-threatening medical, fire, or rescue emergencies dial 112 immediately. Use
              LIFEGRID AI to submit geotagged reports in English or Kannada.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => navigate('incidents')}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold bg-teal-600 text-white rounded-lg hover:bg-teal-500 transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              Submit Incident Report
            </button>
            <button
              type="button"
              onClick={() => navigate('coordination')}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium bg-navy-800 text-white rounded-lg hover:bg-navy-700 transition-colors whitespace-nowrap"
            >
              <Package className="w-4 h-4" aria-hidden="true" />
              Request Supplies
            </button>
            <button
              type="button"
              onClick={() => navigate('ai')}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium bg-navy-800 text-white rounded-lg hover:bg-navy-700 transition-colors whitespace-nowrap"
            >
              <Languages className="w-4 h-4" aria-hidden="true" />
              Kannada Assistant
            </button>
            <button
              type="button"
              onClick={() => navigate('stories')}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium bg-navy-800 text-white rounded-lg hover:bg-navy-700 transition-colors whitespace-nowrap"
            >
              Community Stories
            </button>
            <button
              type="button"
              onClick={() => navigate('recognition')}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium bg-navy-800 text-white rounded-lg hover:bg-navy-700 transition-colors whitespace-nowrap"
            >
              <Award className="w-4 h-4" aria-hidden="true" />
              Appreciate Volunteers
            </button>
          </div>
        </section>

        {/* Quick Helpline & Regional Metrics Strip */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200/80 rounded-2xl shadow-sm divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
          <div className="p-5">
            <p className="text-xs text-slate-500">National Emergency</p>
            <p className="font-display text-2xl font-bold text-navy-950 mt-1 tabular-nums flex items-center gap-2">
              <PhoneCall className="w-5 h-5 text-red-700" aria-hidden="true" />
              112 / 108
            </p>
            <p className="text-xs text-slate-600 mt-1">Police · Fire · 108 Ambulance</p>
          </div>
          <div className="p-5">
            <p className="text-xs text-slate-500">State SDMA Helpline</p>
            <p className="font-display text-2xl font-bold text-navy-950 mt-1 tabular-nums">
              1070 / 1077
            </p>
            <p className="text-xs text-slate-600 mt-1">State & District Control Room</p>
          </div>
          <div className="p-5">
            <p className="text-xs text-slate-500">Active Regional Alerts</p>
            <p className="font-display text-2xl font-bold text-navy-950 mt-1 tabular-nums">
              {activeIncidents.length}
            </p>
            <p className="text-xs text-slate-600 mt-1">Tracked across connected districts</p>
          </div>
          <div className="p-5">
            <p className="text-xs text-slate-500">Open Relief Depots</p>
            <p className="font-display text-2xl font-bold text-navy-950 mt-1 tabular-nums">
              {supplyHubs.length}
            </p>
            <p className="text-xs text-slate-600 mt-1">Water, ORS & dry ration centres</p>
          </div>
        </section>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: Tracked Citizen Incidents */}
          <section className="lg:col-span-7 bg-white border border-slate-200/80 rounded-2xl shadow-sm overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-base font-bold text-navy-950">
                  Community Incident Tracker
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Live dispatch progress for reported hazards in your corridor
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate('map')}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700 hover:text-teal-800 whitespace-nowrap"
              >
                <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                View on Map
              </button>
            </div>

            <div className="divide-y divide-slate-100">
              {incidents.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  No incidents reported yet. Use Report New Incident to submit a hazard report.
                </div>
              ) : (
                incidents.slice(0, 4).map((inc) => (
                <div
                  key={inc.id}
                  className="p-5 hover:bg-slate-50/70 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="font-mono text-navy-800 font-medium">
                        {inc.referenceCode}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{inc.district}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatCategoryLabel(inc.category)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatTimeAgo(inc.reportedAt)}</span>
                    </div>
                    <h3 className="text-sm font-semibold text-navy-950 mt-1.5">
                      {inc.title}
                    </h3>
                    {inc.assignedUnitName && (
                      <p className="text-xs text-teal-700 mt-1">
                        Assigned: {inc.assignedUnitName}
                      </p>
                    )}
                  </div>

                  <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <VerificationBadge status={inc.verificationStatus} />
                      <SeverityText severity={inc.severity} />
                      <StatusText status={inc.status} />
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedIncidentId(inc.id);
                        navigate('incidents');
                      }}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-navy-900 hover:text-teal-700 whitespace-nowrap"
                    >
                      Track Timeline
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))
              )}
            </div>
          </section>

          {/* Right: Bilingual Advisories + Nearby Supply Hubs */}
          <div className="lg:col-span-5 space-y-6">
            <section className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-sm">
              <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-100">
                <h2 className="font-display text-base font-bold text-navy-950">
                  Public Safety Advisories
                </h2>
                <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-md">
                  {(['bilingual', 'en', 'kn'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setAdvisoryLang(mode)}
                      className={`px-2.5 py-1 text-xs font-medium rounded transition-colors ${
                        advisoryLang === mode
                          ? 'bg-white text-navy-950 shadow-sm'
                          : 'text-slate-600 hover:text-navy-900'
                      }`}
                    >
                      {mode === 'bilingual' ? 'Both' : mode === 'en' ? 'EN' : 'ಕನ್ನಡ'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="divide-y divide-slate-100 mt-2">
                {apiConfig.mode === 'live_flask' ? (
                  notifications.length === 0 ? (
                    <p className="py-4 text-xs text-slate-500">
                      No live alerts issued for your account yet.
                    </p>
                  ) : (
                    notifications.slice(0, 3).map((n) => (
                      <div key={n.id} className="py-3.5 first:pt-2 last:pb-0">
                        <div className="flex items-center justify-between text-xs text-slate-500">
                          <span className="font-semibold text-navy-900">{n.title}</span>
                          <span className="tabular-nums">{formatTimeAgo(n.createdAt)}</span>
                        </div>
                        <p className="text-xs text-slate-700 mt-1.5 leading-relaxed">{n.message}</p>
                      </div>
                    ))
                  )
                ) : (
                  CITIZEN_ADVISORIES.map((adv) => (
                    <div key={adv.id} className="py-3.5 first:pt-2 last:pb-0">
                      <div className="flex items-center justify-between text-xs text-slate-500">
                        <span className="font-semibold text-navy-900">{adv.district}</span>
                        <span className="tabular-nums">{adv.updated}</span>
                      </div>
                      {(advisoryLang === 'bilingual' || advisoryLang === 'en') && (
                        <p className="text-xs text-slate-700 mt-1.5 leading-relaxed">
                          {adv.en}
                        </p>
                      )}
                      {(advisoryLang === 'bilingual' || advisoryLang === 'kn') && (
                        <p className="text-xs text-navy-800 mt-1.5 leading-relaxed">
                          {adv.kn}
                        </p>
                      )}
                    </div>
                  ))
                )}
              </div>
            </section>

            <section className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-sm">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <h2 className="font-display text-base font-bold text-navy-950">
                  Verified Relief Supply Depots
                </h2>
                <button
                  type="button"
                  onClick={() => navigate('map')}
                  className="text-xs font-semibold text-teal-700 hover:text-teal-800"
                >
                  Map Pins
                </button>
              </div>
              <div className="divide-y divide-slate-100 mt-2">
                {supplyHubs.length === 0 ? (
                  <p className="py-4 text-xs text-slate-500">
                    No supply depots registered yet.
                  </p>
                ) : (
                  supplyHubs.slice(0, 3).map((hub) => (
                    <div key={hub.id} className="py-3 last:pb-0">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-semibold text-navy-950">{hub.name}</p>
                        <span className="text-xs font-medium text-teal-700 whitespace-nowrap">
                          {hub.district}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 mt-0.5">{hub.address}</p>
                      <p className="text-xs text-slate-500 mt-1 font-mono">
                        Contact: {hub.contactPhone}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </section>
          </div>
        </div>
      </div>
    </WorkspaceShell>
  );
};

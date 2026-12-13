import React from 'react';
import {
  ArrowRight,
  Bot,
  Languages,
  MapPin,
  Radar,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { DEMO_IMAGES } from '../data/demoData';
import { AppPage } from '../types/lifegrid';
import { ResilientImage } from '../components/SharedUi';

export const LandingPage: React.FC = () => {
  const { navigate, user } = useApp();

  const openModule = (target: AppPage) => {
    if (user) {
      navigate(target);
    } else {
      navigate('auth');
    }
  };

  return (
    <div className="min-h-screen bg-white text-slate-900">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => navigate('landing')}
            className="font-display text-lg font-bold tracking-tight text-navy-950 whitespace-nowrap shrink-0"
          >
            LIFEGRID AI
          </button>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
            <a
              href="#capabilities"
              className="hover:text-navy-900 transition-colors whitespace-nowrap shrink-0"
            >
              Capabilities
            </a>
            <a
              href="#field-operations"
              className="hover:text-navy-900 transition-colors whitespace-nowrap shrink-0"
            >
              Field Operations
            </a>
            <a
              href="#relief-radar"
              className="hover:text-navy-900 transition-colors whitespace-nowrap shrink-0"
            >
              Relief Radar
            </a>
            <a
              href="#governance"
              className="hover:text-navy-900 transition-colors whitespace-nowrap shrink-0"
            >
              Governance
            </a>
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => (user ? navigate(user.role) : navigate('auth'))}
              className="px-4 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors whitespace-nowrap shrink-0"
            >
              {user ? 'Open Console' : 'Sign In'}
            </button>
          </div>
        </div>
      </header>

      {/* Hero Split */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 pb-14 lg:pt-14 lg:pb-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center py-2">
            <p className="text-xs font-medium text-teal-700 mb-3">
              India Disaster Response · Citizen, Volunteer & District SEOC Coordination
            </p>
            <h1
              className="font-display font-bold tracking-tight text-navy-950 leading-[1.08] max-w-xl"
              style={{
                fontSize: 'clamp(2.25rem, 4vw, 3.5rem)',
                textWrap: 'balance',
              }}
            >
              Coordinate emergency response and relief supplies across every district.
            </h1>
            <p className="mt-5 text-base text-slate-600 leading-relaxed max-w-xl">
              LIFEGRID AI connects citizens, verified field volunteers, and district command
              centres in real time. Report incidents with geotagged photos, surface underserved
              wards through Relief Gap Radar, and triage requests in Kannada and English.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={() => (user ? navigate(user.role) : navigate('auth'))}
                className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors whitespace-nowrap"
              >
                {user ? 'Open Operations Console' : 'Launch Operations Console'}
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => openModule('map')}
                className="px-4 py-3 text-sm font-semibold text-teal-700 hover:text-teal-800 transition-colors whitespace-nowrap"
              >
                Explore Incident Map
              </button>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative h-72 sm:h-96 lg:h-full min-h-[360px] rounded-xl overflow-hidden border border-slate-200 bg-navy-950">
              <ResilientImage
                src={DEMO_IMAGES.heroCommand}
                alt="Indian emergency operations coordinators reviewing district incident maps and supply tables"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-x-0 bottom-0 bg-navy-950/90 border-t border-navy-800 p-5 sm:p-6">
                <p className="text-xs text-teal-300 font-medium">
                  District Emergency Operations Centre · Multi-Agency Dispatch
                </p>
                <p className="text-sm text-white font-medium mt-1">
                  Unified situational awareness across civil defence, 108 medical units, and depot inventory.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Full-Width 4-Column Operational Strip Below Hero */}
        <div className="mt-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border border-slate-200 rounded-xl bg-slate-50 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
          <div className="p-5">
            <p className="text-xs text-slate-500">Unified Dispatch Roles</p>
            <p className="font-display text-xl font-bold text-navy-950 mt-1 tabular-nums">
              3 Operational Consoles
            </p>
            <p className="text-xs text-slate-600 mt-1">
              Citizen, Volunteer, and Admin SEOC views
            </p>
          </div>
          <div className="p-5">
            <p className="text-xs text-slate-500">Bilingual Intake</p>
            <p className="font-display text-xl font-bold text-navy-950 mt-1">
              Kannada & English
            </p>
            <p className="text-xs text-slate-600 mt-1">
              Native script translation and field advisories
            </p>
          </div>
          <div className="p-5">
            <p className="text-xs text-slate-500">Spatial Intelligence</p>
            <p className="font-display text-xl font-bold text-navy-950 mt-1">
              Leaflet & Gap Radar
            </p>
            <p className="text-xs text-slate-600 mt-1">
              Ward-level deficit scoring and depot routing
            </p>
          </div>
          <div className="p-5">
            <p className="text-xs text-slate-500">Accountable Triage</p>
            <p className="font-display text-xl font-bold text-navy-950 mt-1">
              Human-in-the-Loop
            </p>
            <p className="text-xs text-slate-600 mt-1">
              Coordinator approval for verification & dispatch
            </p>
          </div>
        </div>
      </section>

      {/* Capabilities Asymmetric Bento Grid */}
      <section
        id="capabilities"
        className="border-t border-slate-200 bg-slate-50 py-16 lg:py-20"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-medium text-teal-700">Platform Capabilities</p>
            <h2
              className="font-display text-3xl font-bold tracking-tight text-navy-950 mt-2"
              style={{ textWrap: 'balance' }}
            >
              Built for rapid field triage, spatial clarity, and accountable relief delivery.
            </h2>
          </div>

          <div className="mt-10 grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Marquee Card 1 */}
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between gap-4">
                  <span className="font-mono text-xs font-medium text-teal-700">01.</span>
                  <MapPin className="w-5 h-5 text-navy-800" aria-hidden="true" />
                </div>
                <h3 className="font-display text-xl font-bold text-navy-950 mt-4">
                  Interactive Leaflet Incident Mapping & Duplicate Detection
                </h3>
                <p className="text-sm text-slate-600 mt-2.5 leading-relaxed max-w-xl">
                  Plot active flood pockets, road obstructions, and medical shelters on an
                  interactive Leaflet map. Automated duplicate clustering merges overlapping citizen
                  calls from the same ward so dispatchers assign units once with full context.
                </p>
              </div>
              <div className="mt-6 pt-5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-4">
                <span className="text-xs text-slate-500">
                  Spatial Clustering · Ward Coordinates · Live Unit Pins
                </span>
                <button
                  type="button"
                  onClick={() => openModule('map')}
                  className="text-xs font-semibold text-teal-700 hover:text-teal-800 whitespace-nowrap"
                >
                  Open Incident Map
                </button>
              </div>
            </div>

            {/* Card 2 */}
            <div
              id="relief-radar"
              className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between gap-4">
                  <span className="font-mono text-xs font-medium text-teal-700">02.</span>
                  <Radar className="w-5 h-5 text-navy-800" aria-hidden="true" />
                </div>
                <h3 className="font-display text-xl font-bold text-navy-950 mt-4">
                  Relief Gap Radar
                </h3>
                <p className="text-sm text-slate-600 mt-2.5 leading-relaxed">
                  Identify taluks and urban wards where affected population and incident severity
                  exceed local depot stock or volunteer coverage, prompting proactive supply transfers
                  before shortages escalate.
                </p>
              </div>
              <div className="mt-6 pt-5 border-t border-slate-100 flex items-center justify-between gap-4">
                <span className="text-xs text-slate-500">
                  Coverage Index · Response Latency
                </span>
                <button
                  type="button"
                  onClick={() => openModule(user?.role === 'admin' ? 'radar' : user ? user.role : 'auth')}
                  className="text-xs font-semibold text-teal-700 hover:text-teal-800 whitespace-nowrap"
                >
                  View Gap Radar
                </button>
              </div>
            </div>

            {/* Card 3 */}
            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between gap-4">
                  <span className="font-mono text-xs font-medium text-teal-700">03.</span>
                  <Languages className="w-5 h-5 text-navy-800" aria-hidden="true" />
                </div>
                <h3 className="font-display text-xl font-bold text-navy-950 mt-4">
                  Kannada–English Bilingual Assistant
                </h3>
                <p className="text-sm text-slate-600 mt-2.5 leading-relaxed">
                  Translate citizen distress messages from Kannada into structured English triage
                  briefs and broadcast verified safety advisories back in clear regional language.
                </p>
              </div>
              <div className="mt-6 pt-5 border-t border-slate-100 flex items-center justify-between gap-4">
                <span className="text-xs text-slate-500">
                  ಕನ್ನಡ ↔ English · Photo Triage
                </span>
                <button
                  type="button"
                  onClick={() => openModule('ai')}
                  className="text-xs font-semibold text-teal-700 hover:text-teal-800 whitespace-nowrap"
                >
                  Open AI Hub
                </button>
              </div>
            </div>

            {/* Card 4 */}
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between gap-4">
                  <span className="font-mono text-xs font-medium text-teal-700">04.</span>
                  <Bot className="w-5 h-5 text-navy-800" aria-hidden="true" />
                </div>
                <h3 className="font-display text-xl font-bold text-navy-950 mt-4">
                  AI Demand Forecasting & Smart Volunteer Matching
                </h3>
                <p className="text-sm text-slate-600 mt-2.5 leading-relaxed max-w-xl">
                  Project 24-hour and 72-hour requirements for potable water, trauma kits, dry
                  rations, and rescue boats. Pair open incidents with the nearest credentialed
                  volunteer and stocked supply depot for coordinator sign-off.
                </p>
              </div>
              <div className="mt-6 pt-5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-4">
                <span className="text-xs text-slate-500">
                  24h/72h Forecast · Skill Matching · Vision Drafts
                </span>
                <button
                  type="button"
                  onClick={() => openModule('ai')}
                  className="text-xs font-semibold text-teal-700 hover:text-teal-800 whitespace-nowrap"
                >
                  Explore AI Intelligence
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Field Operations Photography Proof Section */}
      <section id="field-operations" className="py-16 lg:py-20 bg-white border-t border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
            <div className="max-w-2xl">
              <p className="text-xs font-medium text-teal-700">Role-Based Field Workflows</p>
              <h2
                className="font-display text-3xl font-bold tracking-tight text-navy-950 mt-2"
                style={{ textWrap: 'balance' }}
              >
                Dedicated workspaces for citizens, responders, and district logistics teams.
              </h2>
            </div>
            <button
              type="button"
              onClick={() => (user ? navigate(user.role) : navigate('auth'))}
              className="text-sm font-semibold text-navy-900 hover:text-teal-700 transition-colors whitespace-nowrap"
            >
              Access Your Role Console →
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <article className="border border-slate-200 rounded-xl overflow-hidden bg-white flex flex-col">
              <div className="aspect-[4/3] bg-slate-100 overflow-hidden">
                <ResilientImage
                  src={DEMO_IMAGES.fieldFlood}
                  alt="Indian disaster response volunteers distributing clean drinking water and medical kits in flood-affected coastal town"
                />
              </div>
              <div className="p-6 flex-1 flex flex-col justify-between">
                <div>
                  <p className="text-xs text-slate-500">
                    Volunteer Operations · Coastal & Monsoon Districts
                  </p>
                  <h3 className="font-display text-lg font-bold text-navy-950 mt-2">
                    Guided Field Dispatch & Check-Ins
                  </h3>
                  <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                    Volunteers toggle availability, receive ward assignments with supply pickup
                    manifests, and update mission milestones directly from the field.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => openModule(user?.role === 'volunteer' || user?.role === 'admin' ? 'volunteer' : 'auth')}
                  className="mt-5 text-left text-xs font-semibold text-teal-700 hover:text-teal-800"
                >
                  Open Volunteer Dashboard →
                </button>
              </div>
            </article>

            <article className="border border-slate-200 rounded-xl overflow-hidden bg-white flex flex-col">
              <div className="aspect-[4/3] bg-slate-100 overflow-hidden">
                <ResilientImage
                  src={DEMO_IMAGES.medicalTriage}
                  alt="Indian mobile medical response unit and 108 ambulance paramedics organizing trauma kits and oxygen"
                />
              </div>
              <div className="p-6 flex-1 flex flex-col justify-between">
                <div>
                  <p className="text-xs text-slate-500">
                    Citizen Intake · 108 Medical & Civic Triage
                  </p>
                  <h3 className="font-display text-lg font-bold text-navy-950 mt-2">
                    Verified Incident Tracking & Shelters
                  </h3>
                  <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                    Citizens submit photo-assisted reports in English or Kannada, track live
                    response timelines, and locate nearest open relief camps.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => openModule(user ? 'citizen' : 'auth')}
                  className="mt-5 text-left text-xs font-semibold text-teal-700 hover:text-teal-800"
                >
                  Open Citizen Dashboard →
                </button>
              </div>
            </article>

            <article className="border border-slate-200 rounded-xl overflow-hidden bg-white flex flex-col">
              <div className="aspect-[4/3] bg-slate-100 overflow-hidden">
                <ResilientImage
                  src={DEMO_IMAGES.supplyHub}
                  alt="District emergency relief warehouse with neatly stacked food rations, water purification boxes, and tarpaulins"
                />
              </div>
              <div className="p-6 flex-1 flex flex-col justify-between">
                <div>
                  <p className="text-xs text-slate-500">
                    Admin Command · Depot Inventory & Rebalancing
                  </p>
                  <h3 className="font-display text-lg font-bold text-navy-950 mt-2">
                    Multi-Hub Supply Allocation
                  </h3>
                  <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                    Command coordinators monitor stock thresholds across regional depots and
                    dispatch water, trauma kits, and generators to deficit zones.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => openModule(user?.role === 'admin' ? 'admin' : 'auth')}
                  className="mt-5 text-left text-xs font-semibold text-teal-700 hover:text-teal-800"
                >
                  Open Admin Command Centre →
                </button>
              </div>
            </article>
          </div>
        </div>
      </section>

      {/* Operational Governance & Accountability Section */}
      <section
        id="governance"
        className="border-t border-slate-200 bg-navy-950 text-slate-100 py-16 lg:py-20"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          <div className="lg:col-span-6">
            <p className="text-xs font-medium text-teal-400">
              Verified Operations & Governance
            </p>
            <h2
              className="font-display text-3xl font-bold tracking-tight text-white mt-2"
              style={{ textWrap: 'balance' }}
            >
              Accountable emergency workflows built for district command centres.
            </h2>
            <p className="mt-4 text-sm text-slate-300 leading-relaxed max-w-xl">
              Every incident verification, responder dispatch, and relief stock allocation is
              authenticated, role-restricted, and logged with a complete audit trail so human
              coordinators remain in full command of critical decisions.
            </p>

            <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="border border-navy-800 rounded-xl p-4 bg-navy-900/60">
                <ShieldCheck className="w-5 h-5 text-teal-400" aria-hidden="true" />
                <h3 className="text-sm font-semibold text-white mt-3">
                  Verified Audit Timelines
                </h3>
                <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">
                  Every citizen report passes through admin verification and timestamped milestone
                  updates before closure.
                </p>
              </div>
              <div className="border border-navy-800 rounded-xl p-4 bg-navy-900/60">
                <Users className="w-5 h-5 text-teal-400" aria-hidden="true" />
                <h3 className="text-sm font-semibold text-white mt-3">
                  Role-Separated Access Control
                </h3>
                <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">
                  Citizens, volunteers, and SEOC administrators access tailored consoles with
                  protected sensitive incident media.
                </p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6 bg-navy-900 border border-navy-800 rounded-xl p-6">
            <div className="flex items-center justify-between pb-4 border-b border-navy-800">
              <span className="text-xs font-medium text-slate-300">
                End-to-End Response Safeguards
              </span>
              <span className="text-xs font-semibold text-teal-400">Human-Approved</span>
            </div>
            <div className="mt-4 space-y-2.5 text-xs">
              {[
                ['01', 'Citizen Intake', 'Geotagged English or Kannada reports with optional restricted media'],
                ['02', 'Advisory Triage', 'AI category, duplicate, and urgency suggestions for coordinator review'],
                ['03', 'SEOC Verification', 'Authorized administrators verify reports before emergency dispatch'],
                ['04', 'Volunteer Dispatch', 'Credentialed field units accept missions and log milestone updates'],
                ['05', 'Supply Accountability', 'Depot stock requests and allocations tracked against minimum thresholds'],
                ['06', 'Spatial Equity', 'Relief Gap Radar highlights underserved taluks and response latency'],
              ].map(([step, title, desc]) => (
                <div
                  key={step}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 py-2 border-b border-navy-800/80 last:border-b-0"
                >
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-teal-400 w-8 shrink-0">{step}</span>
                    <span className="font-semibold text-white">{title}</span>
                  </div>
                  <span className="text-xs text-slate-400">{desc}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Quiet Footer */}
      <footer className="bg-white border-t border-slate-200 py-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div>
            <p className="font-display text-base font-bold text-navy-950">LIFEGRID AI</p>
            <p className="text-xs text-slate-500 mt-1">
              Emergency Response & Community Resource Coordination · India Helplines: 112 (Emergency) · 108 (Medical) · 1070 (SDMA)
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-6 text-xs font-medium text-slate-600">
            <button
              type="button"
              onClick={() => openModule('incidents')}
              className="hover:text-navy-900"
            >
              Incident Reporting
            </button>
            <button
              type="button"
              onClick={() => openModule('map')}
              className="hover:text-navy-900"
            >
              Incident Map
            </button>
            <button
              type="button"
              onClick={() => openModule('ai')}
              className="hover:text-navy-900"
            >
              Bilingual AI Assist
            </button>
            <button
              type="button"
              onClick={() => (user ? navigate(user.role) : navigate('auth'))}
              className="inline-flex items-center gap-1.5 text-teal-700 hover:text-teal-800"
            >
              <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
              {user ? 'Open Console' : 'Sign In'}
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};

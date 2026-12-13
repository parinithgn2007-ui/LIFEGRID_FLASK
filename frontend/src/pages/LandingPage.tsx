import React from 'react';
import {
  ArrowRight,
  Bot,
  CheckCircle2,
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
  const { navigate, user, loginWithDemoRole } = useApp();

  const openModule = (target: AppPage) => {
    if (user) {
      navigate(target);
    } else {
      navigate('auth');
    }
  };

  return (
    <div className="min-h-screen bg-white text-slate-900">
      {/* LIFEGRID navigation */}
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/90 backdrop-blur-xl">
        <div className="mx-auto flex h-[72px] max-w-7xl items-center justify-between gap-5 px-4 sm:px-6 lg:px-8">
          <button
            type="button"
            onClick={() => navigate('landing')}
            className="group flex shrink-0 items-center gap-3 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
            aria-label="LIFEGRID home"
          >
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-navy-900 text-teal-300 shadow-lg shadow-navy-900/15">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </span>
            <span>
              <span className="block font-display text-lg font-extrabold leading-tight tracking-tight text-navy-950">LIFEGRID<span className="text-teal-700">.</span></span>
              <span className="block text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500">Community response network</span>
            </span>
          </button>

          <nav className="hidden items-center gap-7 text-sm font-semibold text-slate-600 lg:flex" aria-label="Main navigation">
            <a href="#capabilities" className="transition-colors hover:text-teal-700">Capabilities</a>
            <a href="#field-operations" className="transition-colors hover:text-teal-700">Field operations</a>
            <a href="#relief-radar" className="transition-colors hover:text-teal-700">Relief radar</a>
            <a href="#governance" className="transition-colors hover:text-teal-700">Governance</a>
          </nav>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => loginWithDemoRole('admin')}
              className="hidden rounded-xl px-4 py-2.5 text-sm font-semibold text-navy-900 transition-colors hover:bg-slate-100 sm:inline-flex"
            >
              Explore demo
            </button>
            <button
              type="button"
              onClick={() => (user ? navigate(user.role) : navigate('auth'))}
              className="inline-flex items-center gap-2 rounded-xl bg-navy-900 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-navy-900/15 transition-all hover:-translate-y-0.5 hover:bg-navy-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 focus-visible:ring-offset-2"
            >
              {user ? 'Open workspace' : 'Sign in'}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      {/* Cinematic full-background hero — no embedded dashboard/map panel */}
      <section className="relative isolate flex min-h-[620px] items-center overflow-hidden bg-navy-950 sm:min-h-[700px] lg:min-h-[760px]">
        <div className="absolute inset-0 -z-20">
          <ResilientImage
            src={DEMO_IMAGES.heroCommand}
            alt=""
            aria-hidden="true"
            className="h-full w-full object-cover object-center"
          />
        </div>
        <div className="absolute inset-0 -z-10 bg-[linear-gradient(90deg,rgba(5,16,31,0.94)_0%,rgba(5,20,39,0.82)_48%,rgba(5,20,39,0.42)_100%)]" />
        <div className="absolute inset-0 -z-10 bg-[linear-gradient(0deg,rgba(5,16,31,0.65)_0%,transparent_45%,rgba(5,16,31,0.18)_100%)]" />
        <div className="pointer-events-none absolute inset-0 -z-10 opacity-[0.12] [background-image:linear-gradient(rgba(255,255,255,0.28)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.28)_1px,transparent_1px)] [background-size:54px_54px]" />
        <div className="mx-auto w-full max-w-7xl px-4 py-24 sm:px-6 sm:py-28 lg:px-8 lg:py-32">
          <div className="max-w-3xl">
            <div className="mb-7 inline-flex items-center gap-2 rounded-full border border-teal-300/25 bg-teal-300/10 px-4 py-2 text-xs font-semibold tracking-wide text-teal-100 shadow-lg shadow-black/10 backdrop-blur-sm">
              <span className="h-2 w-2 rounded-full bg-teal-300 shadow-[0_0_12px_rgba(94,234,212,0.9)]" />
              India disaster response · community-first coordination
            </div>
            <h1 className="max-w-3xl font-display text-[clamp(2.8rem,6.3vw,5.7rem)] font-extrabold leading-[1.02] tracking-[-0.05em] text-white">
              When every moment matters, <span className="text-teal-300">coordinate together.</span>
            </h1>
            <p className="mt-7 max-w-2xl text-base leading-8 text-slate-200 sm:text-lg sm:leading-9">
              LIFEGRID brings citizens, field volunteers and district response teams into one
              shared workspace for incident reports, location context, relief resources and
              field updates—while keeping verification and dispatch under human control.
            </p>

            <div className="mt-9 flex flex-col gap-3 sm:flex-row">
              <button
                type="button"
                onClick={() => (user ? navigate(user.role) : navigate('auth'))}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-teal-400 px-6 py-3.5 text-sm font-bold text-navy-950 shadow-xl shadow-black/20 transition-all hover:-translate-y-0.5 hover:bg-teal-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-navy-950"
              >
                {user ? 'Open LIFEGRID' : 'Enter LIFEGRID'}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => loginWithDemoRole('admin')}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/30 bg-white/10 px-6 py-3.5 text-sm font-semibold text-white shadow-lg backdrop-blur-sm transition-colors hover:bg-white/20"
              >
                Explore demo workspace
                <MapPin className="h-4 w-4 text-teal-300" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-9 flex flex-wrap items-center gap-x-6 gap-y-3 text-xs font-medium text-slate-200">
              <span className="inline-flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-teal-300" /> Human-reviewed reports</span>
              <span className="inline-flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-teal-300" /> GPS-supported field updates</span>
              <span className="inline-flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-teal-300" /> Kannada + English</span>
            </div>
          </div>
        </div>
      </section>

      {/* Retain upstream operational summary strip */}
      <section className="border-b border-slate-200 bg-white">
        <div className="mx-auto grid max-w-7xl grid-cols-1 divide-y divide-slate-200 px-4 sm:grid-cols-2 sm:px-6 sm:divide-y-0 lg:grid-cols-4 lg:px-8">
          <div className="py-6 sm:px-5 lg:border-r lg:border-slate-200">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Unified dispatch roles</p>
            <p className="mt-2 font-display text-lg font-bold text-navy-950">3 operational consoles</p>
            <p className="mt-1 text-xs text-slate-600">Citizen, volunteer and admin SEOC views</p>
          </div>
          <div className="py-6 sm:px-5 lg:border-r lg:border-slate-200">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Bilingual intake</p>
            <p className="mt-2 font-display text-lg font-bold text-navy-950">Kannada & English</p>
            <p className="mt-1 text-xs text-slate-600">Native script translation and field advisories</p>
          </div>
          <div className="py-6 sm:px-5 lg:border-r lg:border-slate-200">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Spatial intelligence</p>
            <p className="mt-2 font-display text-lg font-bold text-navy-950">Leaflet & Gap Radar</p>
            <p className="mt-1 text-xs text-slate-600">Ward-level deficit scoring and depot routing</p>
          </div>
          <div className="py-6 sm:px-5">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Accountable triage</p>
            <p className="mt-2 font-display text-lg font-bold text-navy-950">Human-in-the-loop</p>
            <p className="mt-1 text-xs text-slate-600">Coordinator approval for verification and dispatch</p>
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

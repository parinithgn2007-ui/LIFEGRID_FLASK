import React from 'react';
import {
  ArrowRight,
  Bot,
  CheckCircle2,
  Database,
  Languages,
  MapPin,
  Radar,
  ShieldCheck,
  Siren,
  Users,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { DEMO_IMAGES } from '../data/demoData';
import { ResilientImage } from '../components/SharedUi';

const capabilities = [
  {
    number: '01',
    icon: MapPin,
    title: 'Incident mapping',
    description:
      'Bring reported incidents and location context together on an interactive map. Similar reports can be surfaced for review before teams coordinate a response.',
    action: 'Explore incident map',
    onSelect: (login: (role: 'admin', page?: 'map') => void) => login('admin', 'map'),
  },
  {
    number: '02',
    icon: Radar,
    title: 'Relief Gap Radar',
    description:
      'Spot areas where reported needs may exceed available supplies or volunteer coverage, helping coordinators decide where attention is needed.',
    action: 'View relief radar',
    onSelect: (login: (role: 'admin', page?: 'radar') => void) => login('admin', 'radar'),
  },
  {
    number: '03',
    icon: Languages,
    title: 'Kannada and English',
    description:
      'Support bilingual incident intake and clearer communication between citizens and response coordinators.',
    action: 'Explore AI assistant',
    onSelect: (login: (role: 'citizen', page?: 'ai') => void) => login('citizen', 'ai'),
  },
  {
    number: '04',
    icon: Bot,
    title: 'AI-assisted coordination',
    description:
      'Use classification, duplicate suggestions and resource-matching insights as decision support. People remain responsible for verification and dispatch.',
    action: 'Explore AI intelligence',
    onSelect: (login: (role: 'admin', page?: 'ai') => void) => login('admin', 'ai'),
  },
];

export const LandingPage: React.FC = () => {
  const { navigate, loginWithDemoRole, user } = useApp();

  return (
    <div className="min-h-screen overflow-hidden bg-[#f6f8fb] text-slate-900">
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/90 backdrop-blur-xl">
        <div className="mx-auto flex h-[72px] max-w-7xl items-center justify-between gap-5 px-4 sm:px-6 lg:px-8">
          <button
            type="button"
            onClick={() => navigate('landing')}
            className="group flex shrink-0 items-center gap-3 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
            aria-label="LIFEGRID AI home"
          >
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-navy-900 text-teal-300 shadow-lg shadow-navy-900/15">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </span>
            <span>
              <span className="block font-display text-lg font-extrabold leading-tight tracking-tight text-navy-950">LIFEGRID<span className="text-teal-700">.</span></span>
              <span className="block text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500">Community response network</span>
            </span>
          </button>

          <nav className="hidden items-center gap-8 text-sm font-semibold text-slate-600 lg:flex" aria-label="Main navigation">
            <a href="#how-it-works" className="transition-colors hover:text-teal-700">How it works</a>
            <a href="#capabilities" className="transition-colors hover:text-teal-700">Capabilities</a>
            <a href="#field-operations" className="transition-colors hover:text-teal-700">For responders</a>
            <a href="#about-platform" className="transition-colors hover:text-teal-700">Platform</a>
          </nav>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => loginWithDemoRole('admin', 'map')}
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

      <main>
        <section className="relative isolate bg-navy-950">
          <div className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_15%_15%,rgba(20,184,166,0.18),transparent_38%),linear-gradient(115deg,#071324_0%,#0b1f3a_58%,#102b46_100%)]" />
          <div className="mx-auto grid max-w-7xl items-center gap-12 px-4 py-14 sm:px-6 sm:py-20 lg:grid-cols-12 lg:px-8 lg:py-24">
            <div className="lg:col-span-6">
              <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-teal-300/20 bg-teal-300/10 px-3.5 py-2 text-xs font-semibold tracking-wide text-teal-200">
                <span className="h-2 w-2 rounded-full bg-teal-300" />
                A community-first emergency coordination platform
              </div>
              <h1 className="max-w-2xl font-display text-[clamp(2.65rem,5.4vw,4.6rem)] font-extrabold leading-[1.04] tracking-[-0.045em] text-white">
                When every moment matters, <span className="text-teal-300">coordinate together.</span>
              </h1>
              <p className="mt-6 max-w-xl text-base leading-8 text-slate-300 sm:text-lg">
                LIFEGRID helps citizens, volunteers and response teams bring incident reports,
                local resources and field coordination into one shared workspace.
              </p>

              <div className="mt-9 flex flex-col gap-3 sm:flex-row">
                <button
                  type="button"
                  onClick={() => navigate('auth')}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-teal-400 px-6 py-3.5 text-sm font-bold text-navy-950 shadow-xl shadow-teal-950/20 transition-all hover:-translate-y-0.5 hover:bg-teal-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-navy-950"
                >
                  Enter LIFEGRID
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => loginWithDemoRole('admin', 'map')}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/5 px-6 py-3.5 text-sm font-semibold text-white transition-colors hover:bg-white/10"
                >
                  <MapPin className="h-4 w-4 text-teal-300" aria-hidden="true" />
                  Explore demo workspace
                </button>
              </div>

              <div className="mt-9 flex flex-wrap items-center gap-x-6 gap-y-3 text-xs font-medium text-slate-300">
                <span className="inline-flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-teal-300" /> Human-reviewed reports</span>
                <span className="inline-flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-teal-300" /> Role-based coordination</span>
                <span className="inline-flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-teal-300" /> Kannada + English</span>
              </div>
            </div>

            <div className="relative lg:col-span-6">
              <div className="absolute -inset-4 rounded-[2rem] bg-teal-400/10 blur-2xl" />
              <div className="relative overflow-hidden rounded-[1.6rem] border border-white/15 bg-navy-900 shadow-2xl shadow-black/30">
                <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-[0.16em] text-teal-300">LIFEGRID workspace</p>
                    <p className="mt-1 text-sm font-semibold text-white">Shared situational overview</p>
                  </div>
                  <span className="rounded-full border border-amber-300/25 bg-amber-300/10 px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-amber-200">Illustrative preview</span>
                </div>
                <div className="relative h-[280px] sm:h-[350px]">
                  <ResilientImage
                    src={DEMO_IMAGES.heroCommand}
                    alt="Emergency coordination team reviewing incident information together"
                    className="h-full w-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-navy-950/90 via-navy-950/10 to-transparent" />
                  <div className="absolute inset-x-0 bottom-0 p-5 sm:p-7">
                    <p className="text-xs font-semibold uppercase tracking-[0.16em] text-teal-200">One coordinated picture</p>
                    <p className="mt-2 max-w-md font-display text-xl font-bold leading-snug text-white sm:text-2xl">Connect reports, people and available relief resources.</p>
                  </div>
                </div>
                <div className="grid grid-cols-3 divide-x divide-white/10 bg-white/[0.04]">
                  <div className="p-4"><Users className="h-4 w-4 text-teal-300" /><p className="mt-2 text-xs font-semibold text-white">Citizens</p><p className="mt-1 text-[10px] text-slate-400">Report needs</p></div>
                  <div className="p-4"><ShieldCheck className="h-4 w-4 text-teal-300" /><p className="mt-2 text-xs font-semibold text-white">Responders</p><p className="mt-1 text-[10px] text-slate-400">Verify & act</p></div>
                  <div className="p-4"><Database className="h-4 w-4 text-teal-300" /><p className="mt-2 text-xs font-semibold text-white">Resources</p><p className="mt-1 text-[10px] text-slate-400">Coordinate supply</p></div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="border-b border-slate-200 bg-white">
          <div className="mx-auto grid max-w-7xl grid-cols-1 divide-y divide-slate-200 px-4 sm:grid-cols-2 sm:px-6 sm:divide-y-0 lg:grid-cols-4 lg:px-8">
            <div className="py-6 sm:px-5 lg:border-r lg:border-slate-200"><p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Who it connects</p><p className="mt-2 font-display text-lg font-bold text-navy-950">Citizens · Volunteers · Coordinators</p></div>
            <div className="py-6 sm:px-5 lg:border-r lg:border-slate-200"><p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Incident awareness</p><p className="mt-2 font-display text-lg font-bold text-navy-950">Map-based reporting</p></div>
            <div className="py-6 sm:px-5 lg:border-r lg:border-slate-200"><p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Local communication</p><p className="mt-2 font-display text-lg font-bold text-navy-950">Kannada + English</p></div>
            <div className="py-6 sm:px-5"><p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Technical foundation</p><p className="mt-2 font-display text-lg font-bold text-navy-950">React + Flask + MySQL</p></div>
          </div>
        </section>

        <section id="how-it-works" className="scroll-mt-24 py-16 sm:py-20">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="mx-auto max-w-2xl text-center">
              <p className="text-xs font-bold uppercase tracking-[0.2em] text-teal-700">A clear response flow</p>
              <h2 className="mt-3 font-display text-3xl font-extrabold tracking-tight text-navy-950 sm:text-4xl">From a local report to coordinated action.</h2>
              <p className="mt-4 text-sm leading-7 text-slate-600 sm:text-base">Keep information moving while maintaining human oversight at every critical decision.</p>
            </div>
            <div className="mt-10 grid gap-4 md:grid-cols-4">
              {[
                ['01', 'Report', 'A citizen shares an incident and its location.'],
                ['02', 'Review', 'A coordinator checks the information and verifies the report.'],
                ['03', 'Coordinate', 'Teams review needs, volunteers and available resources.'],
                ['04', 'Track', 'Updates help everyone follow the response progress.'],
              ].map(([number, title, description], index) => (
                <div key={number} className="relative rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                  <div className="flex items-center justify-between"><span className="font-mono text-xs font-bold text-teal-700">{number}</span>{index < 3 && <ArrowRight className="hidden h-4 w-4 text-slate-300 md:block" aria-hidden="true" />}</div>
                  <h3 className="mt-5 font-display text-lg font-bold text-navy-950">{title}</h3>
                  <p className="mt-2 text-sm leading-6 text-slate-600">{description}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="capabilities" className="scroll-mt-24 border-y border-slate-200 bg-white py-16 sm:py-20">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col justify-between gap-5 md:flex-row md:items-end">
              <div className="max-w-2xl">
                <p className="text-xs font-bold uppercase tracking-[0.2em] text-teal-700">Platform capabilities</p>
                <h2 className="mt-3 font-display text-3xl font-extrabold tracking-tight text-navy-950 sm:text-4xl">Useful tools for clearer decisions.</h2>
              </div>
              <p className="max-w-md text-sm leading-6 text-slate-600">A connected set of tools for understanding reports, local needs and response capacity.</p>
            </div>
            <div className="mt-10 grid gap-5 md:grid-cols-2">
              {capabilities.map((item) => {
                const Icon = item.icon;
                return (
                  <article key={item.number} className="group rounded-2xl border border-slate-200 bg-[#fbfcfe] p-6 transition-all hover:-translate-y-1 hover:border-teal-200 hover:bg-white hover:shadow-xl hover:shadow-navy-900/5 sm:p-8">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs font-bold tracking-widest text-teal-700">{item.number}</span>
                      <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-teal-50 text-teal-700 transition-colors group-hover:bg-navy-900 group-hover:text-teal-300"><Icon className="h-5 w-5" aria-hidden="true" /></span>
                    </div>
                    <h3 className="mt-6 font-display text-xl font-bold text-navy-950">{item.title}</h3>
                    <p className="mt-3 max-w-xl text-sm leading-7 text-slate-600">{item.description}</p>
                    <button type="button" onClick={() => item.onSelect(loginWithDemoRole)} className="mt-6 inline-flex items-center gap-2 text-sm font-bold text-teal-700 transition-colors hover:text-navy-900">
                      {item.action}<ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" aria-hidden="true" />
                    </button>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        <section id="field-operations" className="scroll-mt-24 py-16 sm:py-20">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl">
              <p className="text-xs font-bold uppercase tracking-[0.2em] text-teal-700">Designed around people</p>
              <h2 className="mt-3 font-display text-3xl font-extrabold tracking-tight text-navy-950 sm:text-4xl">Different roles. One shared mission.</h2>
              <p className="mt-4 text-sm leading-7 text-slate-600 sm:text-base">Each workspace focuses on the information and actions relevant to that role.</p>
            </div>
            <div className="mt-10 grid gap-6 md:grid-cols-3">
              <article className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                <div className="aspect-[5/3] overflow-hidden bg-slate-100"><ResilientImage src={DEMO_IMAGES.fieldFlood} alt="Community volunteers supporting people in a flood-affected area" className="h-full w-full object-cover transition-transform duration-500 hover:scale-105" /></div>
                <div className="p-6"><p className="text-xs font-bold uppercase tracking-wider text-teal-700">Volunteer workspace</p><h3 className="mt-2 font-display text-lg font-bold text-navy-950">Support field operations</h3><p className="mt-2 text-sm leading-6 text-slate-600">Manage availability, review assigned work and share progress from the field.</p><button type="button" onClick={() => loginWithDemoRole('volunteer')} className="mt-5 text-sm font-bold text-teal-700 hover:text-navy-900">Open volunteer demo <ArrowRight className="ml-1 inline h-4 w-4" /></button></div>
              </article>
              <article className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                <div className="aspect-[5/3] overflow-hidden bg-slate-100"><ResilientImage src={DEMO_IMAGES.medicalTriage} alt="Emergency medical response personnel preparing supplies" className="h-full w-full object-cover transition-transform duration-500 hover:scale-105" /></div>
                <div className="p-6"><p className="text-xs font-bold uppercase tracking-wider text-teal-700">Citizen workspace</p><h3 className="mt-2 font-display text-lg font-bold text-navy-950">Report and follow incidents</h3><p className="mt-2 text-sm leading-6 text-slate-600">Share local information, follow report status and find relevant community updates.</p><button type="button" onClick={() => loginWithDemoRole('citizen')} className="mt-5 text-sm font-bold text-teal-700 hover:text-navy-900">Open citizen demo <ArrowRight className="ml-1 inline h-4 w-4" /></button></div>
              </article>
              <article className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                <div className="aspect-[5/3] overflow-hidden bg-slate-100"><ResilientImage src={DEMO_IMAGES.supplyHub} alt="Organized emergency relief supplies in a distribution hub" className="h-full w-full object-cover transition-transform duration-500 hover:scale-105" /></div>
                <div className="p-6"><p className="text-xs font-bold uppercase tracking-wider text-teal-700">Coordinator workspace</p><h3 className="mt-2 font-display text-lg font-bold text-navy-950">Coordinate resources</h3><p className="mt-2 text-sm leading-6 text-slate-600">Review reports, coordinate volunteers and monitor relief resource requests.</p><button type="button" onClick={() => loginWithDemoRole('admin')} className="mt-5 text-sm font-bold text-teal-700 hover:text-navy-900">Open coordinator demo <ArrowRight className="ml-1 inline h-4 w-4" /></button></div>
              </article>
            </div>
          </div>
        </section>

        <section id="about-platform" className="scroll-mt-24 bg-navy-950 py-16 text-white sm:py-20">
          <div className="mx-auto grid max-w-7xl gap-12 px-4 sm:px-6 lg:grid-cols-2 lg:px-8">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.2em] text-teal-300">Technology and trust</p>
              <h2 className="mt-3 font-display text-3xl font-extrabold tracking-tight sm:text-4xl">Technology should support people—not replace judgement.</h2>
              <p className="mt-5 max-w-xl text-sm leading-7 text-slate-300 sm:text-base">LIFEGRID brings a React interface together with a Python Flask API and MySQL-backed data layer. AI features are intended to assist with information triage and coordination; reports must be reviewed by people before operational action.</p>
              <div className="mt-8 space-y-4">
                <div className="flex gap-3"><ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-teal-300" /><div><p className="text-sm font-bold">Human verification</p><p className="mt-1 text-sm leading-6 text-slate-400">AI suggestions do not independently verify incidents or dispatch responders.</p></div></div>
                <div className="flex gap-3"><Database className="mt-0.5 h-5 w-5 shrink-0 text-teal-300" /><div><p className="text-sm font-bold">Demo and live modes</p><p className="mt-1 text-sm leading-6 text-slate-400">Demonstration records are separate from records retrieved through a configured Flask API.</p></div></div>
                <div className="flex gap-3"><Users className="mt-0.5 h-5 w-5 shrink-0 text-teal-300" /><div><p className="text-sm font-bold">Community-first coordination</p><p className="mt-1 text-sm leading-6 text-slate-400">The platform is designed to complement official emergency services, not replace them.</p></div></div>
              </div>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/[0.05] p-6 sm:p-8">
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-teal-300">Important in an emergency</p>
              <div className="mt-5 flex items-start gap-4">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-red-400/10 text-red-300"><Siren className="h-6 w-6" /></span>
                <div><h3 className="font-display text-xl font-bold">Contact official emergency services</h3><p className="mt-2 text-sm leading-6 text-slate-300">LIFEGRID is a coordination aid and is not an emergency dispatch service. Do not wait for an app response when immediate help is needed.</p></div>
              </div>
              <div className="mt-7 grid grid-cols-2 gap-3">
                <div className="rounded-xl border border-white/10 bg-navy-900/70 p-4"><p className="text-xs text-slate-400">Emergency</p><p className="mt-1 font-display text-3xl font-extrabold text-white">112</p><p className="mt-1 text-xs text-slate-400">India emergency number</p></div>
                <div className="rounded-xl border border-white/10 bg-navy-900/70 p-4"><p className="text-xs text-slate-400">Medical</p><p className="mt-1 font-display text-3xl font-extrabold text-white">108</p><p className="mt-1 text-xs text-slate-400">Ambulance assistance</p></div>
              </div>
              <p className="mt-5 text-xs leading-5 text-slate-400">Use the appropriate official local emergency channel. Availability and coverage may vary by location.</p>
            </div>
          </div>
        </section>

        <section className="bg-white py-14">
          <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-6 rounded-2xl bg-teal-50 px-6 py-8 sm:flex-row sm:items-center sm:px-10">
            <div><p className="text-xs font-bold uppercase tracking-[0.18em] text-teal-800">Ready to explore?</p><h2 className="mt-2 font-display text-2xl font-extrabold tracking-tight text-navy-950">Bring your response workspace together.</h2><p className="mt-2 text-sm text-slate-600">Sign in or explore the clearly labelled demonstration environment.</p></div>
            <button type="button" onClick={() => navigate('auth')} className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-navy-900 px-5 py-3 text-sm font-bold text-white transition-colors hover:bg-navy-800">Get started <ArrowRight className="h-4 w-4" /></button>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-col gap-5 px-4 py-8 sm:px-6 md:flex-row md:items-center md:justify-between lg:px-8">
          <div><p className="font-display text-base font-extrabold text-navy-950">LIFEGRID<span className="text-teal-700">.</span></p><p className="mt-1 text-xs text-slate-500">Community emergency response and resource coordination.</p></div>
          <div className="flex flex-wrap gap-x-6 gap-y-3 text-xs font-semibold text-slate-600"><button type="button" onClick={() => loginWithDemoRole('citizen')} className="hover:text-teal-700">Citizen demo</button><button type="button" onClick={() => loginWithDemoRole('volunteer')} className="hover:text-teal-700">Volunteer demo</button><button type="button" onClick={() => loginWithDemoRole('admin')} className="hover:text-teal-700">Coordinator demo</button><button type="button" onClick={() => navigate('profile')} className="hover:text-teal-700">API settings</button></div>
          <p className="text-xs text-slate-400">LIFEGRID is not a substitute for official emergency services.</p>
        </div>
      </footer>
    </div>
  );
};

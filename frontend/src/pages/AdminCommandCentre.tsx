import React, { useState } from 'react';
import {
  ArrowRight,
  Bot,
  Radar,
  ShieldCheck,
  Truck,
  Users,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { WorkspaceShell } from '../components/WorkspaceShell';
import {
  SeverityText,
  StatusText,
  formatCategoryLabel,
  formatTimeAgo,
} from '../components/SharedUi';

export const AdminCommandCentre: React.FC = () => {
  const {
    incidents,
    volunteers,
    supplyHubs,
    reliefGaps,
    assignVolunteerToIncident,
    navigate,
    setSelectedIncidentId,
  } = useApp();

  const [assigningIncidentId, setAssigningIncidentId] = useState<string | null>(null);
  const [commandError, setCommandError] = useState<string | null>(null);

  const criticalCount = incidents.filter(
    (i) => i.severity === 'critical' && i.status !== 'resolved'
  ).length;
  const openCount = incidents.filter((i) => i.status !== 'resolved').length;
  const availableVolunteers = volunteers.filter((v) => v.availability === 'available');
  const severeGaps = reliefGaps.filter((g) => g.gapSeverity === 'severe').length;

  const avgCoverage =
    reliefGaps.length > 0
      ? Math.round(
          reliefGaps.reduce((acc, g) => acc + g.supplyCoveragePercent, 0) /
            reliefGaps.length
        )
      : 0;

  const handleQuickAssign = async (incidentId: string, volunteerId: string) => {
    if (!volunteerId) return;
    setAssigningIncidentId(incidentId);
    setCommandError(null);
    try {
      await assignVolunteerToIncident(volunteerId, incidentId);
    } catch (err) {
      setCommandError(
        err instanceof Error ? err.message : 'Failed to assign volunteer unit.'
      );
    } finally {
      setAssigningIncidentId(null);
    }
  };

  return (
    <WorkspaceShell
      primaryAction={{
        label: 'Open AI Briefing',
        onClick: () => navigate('ai'),
      }}
    >
      <div className="space-y-6">
        {commandError && (
          <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-xs font-medium text-red-800 flex items-center justify-between gap-3">
            <span>{commandError}</span>
            <button
              type="button"
              onClick={() => setCommandError(null)}
              className="text-red-700 hover:underline shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}
        {/* Command Overview Header */}
        <section className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-teal-700">
              State & District Emergency Operations Centre
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-navy-950 mt-1">
              Admin Command Centre
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => navigate('radar')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-white border border-slate-200 text-navy-900 rounded-lg hover:bg-slate-50 transition-colors"
            >
              <Radar className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
              Relief Gap Radar
            </button>
            <button
              type="button"
              onClick={() => navigate('coordination')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-white border border-slate-200 text-navy-900 rounded-lg hover:bg-slate-50 transition-colors"
            >
              <Truck className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
              Rebalance Depots
            </button>
          </div>
        </section>

        {/* 4-Column Command KPI Grid */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200/80 rounded-2xl shadow-sm divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
          <div className="p-5">
            <p className="text-xs text-slate-500">Critical Active Incidents</p>
            <p className="font-display text-3xl font-bold text-red-700 mt-1 tabular-nums">
              {criticalCount}
            </p>
            <p className="text-xs text-slate-600 mt-1 tabular-nums">
              Out of {openCount} total open incidents
            </p>
          </div>
          <div className="p-5">
            <p className="text-xs text-slate-500">Ready Field Units</p>
            <p className="font-display text-3xl font-bold text-navy-950 mt-1 tabular-nums">
              {availableVolunteers.length} / {volunteers.length}
            </p>
            <p className="text-xs text-slate-600 mt-1">
              Credentialed responders available now
            </p>
          </div>
          <div className="p-5">
            <p className="text-xs text-slate-500">Mean Supply Coverage</p>
            <p className="font-display text-3xl font-bold text-teal-700 mt-1 tabular-nums">
              {avgCoverage}%
            </p>
            <p className="text-xs text-slate-600 mt-1">
              Across {supplyHubs.length} regional relief depots
            </p>
          </div>
          <div className="p-5">
            <p className="text-xs text-slate-500">Severe Relief Gaps</p>
            <p className="font-display text-3xl font-bold text-navy-950 mt-1 tabular-nums">
              {severeGaps}
            </p>
            <p className="text-xs text-slate-600 mt-1">
              Taluks requiring immediate stock transfer
            </p>
          </div>
        </section>

        {/* Triage & Dispatch Table */}
        <section className="bg-white border border-slate-200/80 rounded-2xl shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold text-navy-950">
                Active Incident Triage & Unit Assignment
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Assign available responders directly or inspect incident dossiers
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('incidents')}
              className="text-xs font-semibold text-teal-700 hover:text-teal-800 whitespace-nowrap"
            >
              View Full Registry →
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Reference & Incident</th>
                  <th className="py-3 px-4">District</th>
                  <th className="py-3 px-4">Severity</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Affected</th>
                  <th className="py-3 px-4">Assigned Unit</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {incidents.map((inc) => (
                  <tr key={inc.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3.5 px-4 max-w-xs">
                      <p className="font-mono text-xs text-slate-500">
                        {inc.referenceCode} · {formatTimeAgo(inc.reportedAt)}
                      </p>
                      <p className="font-semibold text-navy-950 text-sm truncate mt-0.5">
                        {inc.title}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {formatCategoryLabel(inc.category)}
                      </p>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-700 whitespace-nowrap">
                      {inc.district}
                    </td>
                    <td className="py-3.5 px-4">
                      <SeverityText severity={inc.severity} />
                    </td>
                    <td className="py-3.5 px-4">
                      <StatusText status={inc.status} />
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-xs text-navy-900 tabular-nums">
                      {inc.affectedPeople}
                    </td>
                    <td className="py-3.5 px-4 text-xs">
                      {inc.assignedUnitName ? (
                        <span className="font-medium text-teal-800">
                          {inc.assignedUnitName}
                        </span>
                      ) : inc.status !== 'resolved' ? (
                        <select
                          aria-label={`Assign volunteer to ${inc.referenceCode}`}
                          disabled={assigningIncidentId === inc.id}
                          defaultValue=""
                          onChange={(e) => handleQuickAssign(inc.id, e.target.value)}
                          className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white text-navy-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
                        >
                          <option value="" disabled>
                            Assign available unit...
                          </option>
                          {volunteers.map((v) => (
                            <option key={v.id} value={v.id}>
                              {v.fullName} ({v.district})
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="text-slate-400">Closed</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedIncidentId(inc.id);
                          navigate('incidents');
                        }}
                        className="text-xs font-semibold text-navy-900 hover:text-teal-700"
                      >
                        Inspect
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Bottom Command Split: Supply Hub Readiness + AI Intelligence Shortcut */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <section className="lg:col-span-7 bg-white border border-slate-200/80 rounded-2xl p-6 shadow-sm">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <h2 className="font-display text-base font-bold text-navy-950">
                Regional Depot Stock Posture
              </h2>
              <button
                type="button"
                onClick={() => navigate('coordination')}
                className="text-xs font-semibold text-teal-700 hover:text-teal-800"
              >
                Manage Inventory →
              </button>
            </div>
            <div className="divide-y divide-slate-100 mt-2">
              {supplyHubs.map((hub) => {
                const statusLabel =
                  hub.readinessStatus === 'critical_deficit'
                    ? 'Critical Deficit'
                    : hub.readinessStatus === 'low_stock'
                    ? 'Low Stock Warning'
                    : 'Nominal';
                const statusClass =
                  hub.readinessStatus === 'critical_deficit'
                    ? 'text-red-700 font-semibold'
                    : hub.readinessStatus === 'low_stock'
                    ? 'text-amber-700 font-semibold'
                    : 'text-emerald-700 font-medium';

                return (
                  <div
                    key={hub.id}
                    className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div>
                      <p className="text-sm font-semibold text-navy-950">{hub.name}</p>
                      <p className="text-xs text-slate-500">
                        {hub.district} · Coordinator: {hub.coordinatorName}
                      </p>
                    </div>
                    <div className="flex items-center gap-4 text-xs">
                      <span className="font-mono text-slate-600 tabular-nums">
                        {hub.items[0]?.quantityAvailable ?? 0} water canisters
                      </span>
                      <span className={statusClass}>{statusLabel}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="lg:col-span-5 bg-[radial-gradient(circle_at_90%_10%,rgba(45,212,191,0.18),transparent_34%),linear-gradient(135deg,#071629_0%,#102d4b_100%)] text-white rounded-2xl p-6 flex flex-col justify-between shadow-xl shadow-navy-950/10">
            <div>
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-teal-300">
                  Decision Support
                </span>
                <Bot className="w-5 h-5 text-teal-300" aria-hidden="true" />
              </div>
              <h2 className="font-display text-xl font-bold mt-3">
                AI Intelligence & Smart Dispatch
              </h2>
              <p className="text-sm text-slate-300 mt-2 leading-relaxed">
                Run duplicate report clustering, generate 24-hour district situation briefs,
                forecast potable water demand, and review automated volunteer-to-depot matches.
              </p>
            </div>

            <div className="mt-6 pt-5 border-t border-navy-800 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 text-xs text-slate-300">
                <span className="inline-flex items-center gap-1">
                  <Users className="w-3.5 h-3.5 text-teal-400" aria-hidden="true" />
                  Smart Match
                </span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5 text-teal-400" aria-hidden="true" />
                  8 AI Modules
                </span>
              </div>
              <button
                type="button"
                onClick={() => navigate('ai')}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-teal-600 text-white rounded-lg hover:bg-teal-500 transition-colors"
              >
                Open AI Hub
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </section>
        </div>
      </div>
    </WorkspaceShell>
  );
};

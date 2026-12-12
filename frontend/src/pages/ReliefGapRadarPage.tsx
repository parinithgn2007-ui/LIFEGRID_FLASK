import React, { useState } from 'react';
import { ArrowRight, Radar, ShieldAlert, Truck } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { AlertBanner } from '../components/SharedUi';
import { WorkspaceShell } from '../components/WorkspaceShell';

export const ReliefGapRadarPage: React.FC = () => {
  const { user, apiConfig, reliefGaps, supplyHubs, allocateHubSupply, navigate } = useApp();
  const [selectedGapId, setSelectedGapId] = useState<string>(reliefGaps[0]?.id ?? '');
  const [rebalanceFeedback, setRebalanceFeedback] = useState<string | null>(null);
  const [rebalanceError, setRebalanceError] = useState<string | null>(null);

  const selectedGap =
    reliefGaps.find((g) => g.id === selectedGapId) || reliefGaps[0] || null;

  const nominalHub =
    supplyHubs.find((h) => h.readinessStatus === 'nominal') || supplyHubs[0];

  const handleQuickRebalance = async () => {
    if (!selectedGap || !nominalHub || !nominalHub.items[0]) return;
    if (
      !window.confirm(
        `Authorize transfer of 150 ${nominalHub.items[0].unit} (${nominalHub.items[0].name}) from ${nominalHub.name} to ${selectedGap.district}?`
      )
    ) {
      return;
    }
    setRebalanceError(null);
    setRebalanceFeedback(null);
    try {
      await allocateHubSupply(
        nominalHub.id,
        nominalHub.items[0].sku,
        150,
        selectedGap.district
      );
      setRebalanceFeedback(
        `Dispatched 150 ${nominalHub.items[0].unit} (${nominalHub.items[0].name}) from ${nominalHub.name} toward ${selectedGap.talukOrWard}.`
      );
    } catch (err) {
      setRebalanceError(
        err instanceof Error ? err.message : 'Supply rebalance request failed.'
      );
    }
  };

  return (
    <WorkspaceShell
      primaryAction={{
        label: 'Coordinate Depots',
        onClick: () => navigate('coordination'),
      }}
    >
      <div className="space-y-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-teal-700">
              Spatial Equity & Supply Deficit Detection
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-navy-950 mt-1">
              Relief Gap Radar
            </h1>
            <p className="text-sm text-slate-600 mt-1 max-w-2xl">
              Surfaces underserved taluks and wards by comparing affected population, active
              incidents, nearest depot distance, and remaining stock coverage.
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('map')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-white border border-slate-200 text-navy-900 rounded-lg hover:bg-slate-50 whitespace-nowrap"
          >
            Inspect on Leaflet Map
          </button>
        </div>

        {rebalanceError && (
          <AlertBanner
            tone="error"
            message={rebalanceError}
            onDismiss={() => setRebalanceError(null)}
          />
        )}

        {rebalanceFeedback && (
          <AlertBanner
            tone="success"
            message={rebalanceFeedback}
            onDismiss={() => setRebalanceFeedback(null)}
          />
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: Clean Custom SVG Coverage vs Latency Matrix */}
          <section className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <div>
                <h2 className="font-display text-base font-bold text-navy-950">
                  Coverage vs. Response Latency Matrix
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Top-left quadrant indicates highest urgent relief deficit
                </p>
              </div>
              <Radar className="w-4 h-4 text-teal-700" aria-hidden="true" />
            </div>

            <div className="mt-4">
              {reliefGaps.length === 0 ? (
                <div className="py-16 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-lg">
                  No relief gap zones recorded yet.
                </div>
              ) : (
                <svg
                viewBox="0 0 460 280"
                className="w-full h-auto"
                role="img"
                aria-label="Relief gap scatter matrix plotting supply coverage percentage against response latency"
              >
                {/* Quadrant background */}
                <rect x="48" y="16" width="190" height="110" fill="#fef2f2" />
                <rect x="238" y="16" width="206" height="110" fill="#fffbeb" />
                <rect x="48" y="126" width="190" height="110" fill="#f8fafc" />
                <rect x="238" y="126" width="206" height="110" fill="#f0fdfa" />

                {/* Axes */}
                <line x1="48" y1="16" x2="48" y2="236" stroke="#cbd5e1" strokeWidth="1" />
                <line x1="48" y1="236" x2="444" y2="236" stroke="#cbd5e1" strokeWidth="1" />
                <line
                  x1="238"
                  y1="16"
                  x2="238"
                  y2="236"
                  stroke="#94a3b8"
                  strokeDasharray="4 4"
                  strokeWidth="1"
                />
                <line
                  x1="48"
                  y1="126"
                  x2="444"
                  y2="126"
                  stroke="#94a3b8"
                  strokeDasharray="4 4"
                  strokeWidth="1"
                />

                <text x="56" y="32" fontSize="10" fill="#991b1b" fontWeight="600">
                  Urgent Deficit Zone
                </text>
                <text x="342" y="226" fontSize="10" fill="#0f766e" fontWeight="600">
                  Nominal Coverage
                </text>
                <text x="246" y="266" fontSize="11" fill="#475569" textAnchor="middle">
                  Supply Coverage (%) →
                </text>
                <text
                  x="16"
                  y="130"
                  fontSize="11"
                  fill="#475569"
                  textAnchor="middle"
                  transform="rotate(-90 16 130)"
                >
                  Latency (min) →
                </text>

                {reliefGaps.map((gap) => {
                  const cx = 48 + (gap.supplyCoveragePercent / 100) * 390;
                  const cy = 236 - Math.min(80, gap.responseLatencyMinutes) * 2.6;
                  const fill =
                    gap.gapSeverity === 'severe'
                      ? '#dc2626'
                      : gap.gapSeverity === 'elevated'
                      ? '#d97706'
                      : '#0d9488';
                  const isSelected = selectedGap?.id === gap.id;
                  return (
                    <g
                      key={gap.id}
                      onClick={() => setSelectedGapId(gap.id)}
                      className="cursor-pointer"
                    >
                      {isSelected && (
                        <circle
                          cx={cx}
                          cy={cy}
                          r={16}
                          fill="none"
                          stroke="#0b1f3a"
                          strokeWidth="2"
                        />
                      )}
                      <circle cx={cx} cy={cy} r={9} fill={fill} />
                      <text
                        x={cx}
                        y={cy - 14}
                        fontSize="10"
                        fontWeight="600"
                        fill="#0b1f3a"
                        textAnchor="middle"
                      >
                        {gap.district}
                      </text>
                    </g>
                  );
                })}
              </svg>
              )}
            </div>
          </section>

          {/* Right: Selected Zone Action Card */}
          <section className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
            {selectedGap ? (
              <>
                <div>
                  <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
                    <span className="text-xs font-semibold text-navy-900">
                      {selectedGap.district} · {selectedGap.talukOrWard}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 text-xs font-semibold ${
                        selectedGap.gapSeverity === 'severe'
                          ? 'text-red-700'
                          : selectedGap.gapSeverity === 'elevated'
                          ? 'text-amber-700'
                          : 'text-teal-700'
                      }`}
                    >
                      <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
                      {selectedGap.gapSeverity === 'severe'
                        ? 'Severe Gap'
                        : selectedGap.gapSeverity === 'elevated'
                        ? 'Elevated Risk'
                        : 'Monitored'}
                    </span>
                  </div>

                  <div className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-4">
                    <div>
                      <p className="text-xs text-slate-500">Population at Risk</p>
                      <p className="font-display text-xl font-bold text-navy-950 tabular-nums mt-1">
                        {selectedGap.populationAtRisk}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500">Supply Coverage</p>
                      <p className="font-display text-xl font-bold text-navy-950 tabular-nums mt-1">
                        {selectedGap.supplyCoveragePercent}%
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500">Response Latency</p>
                      <p className="font-display text-xl font-bold text-navy-950 tabular-nums mt-1">
                        {selectedGap.responseLatencyMinutes}m
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500">Nearest Depot</p>
                      <p className="font-display text-xl font-bold text-navy-950 tabular-nums mt-1">
                        {selectedGap.nearestHubDistanceKm} km
                      </p>
                    </div>
                  </div>

                  <div className="mt-5 space-y-3 text-sm">
                    <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                      <p className="text-xs font-semibold text-navy-900">
                        Primary Resource Deficit
                      </p>
                      <p className="text-xs text-slate-700 mt-1">
                        {selectedGap.primaryShortage}
                      </p>
                    </div>
                    <div className="p-3.5 rounded-lg bg-teal-50/60 border border-teal-200">
                      <p className="text-xs font-semibold text-teal-900">
                        Recommended Logistics Directive
                      </p>
                      <p className="text-xs text-teal-800 mt-1">
                        {selectedGap.recommendedAction}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="mt-6 pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                  {(user?.role === 'admin' || apiConfig.mode === 'demo') && nominalHub && (
                    <button
                      type="button"
                      onClick={() => void handleQuickRebalance()}
                      className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-navy-900 text-white rounded-lg hover:bg-navy-800 transition-colors"
                    >
                      <Truck className="w-3.5 h-3.5" aria-hidden="true" />
                      Rebalance 150 Units from {nominalHub.district}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => navigate('coordination')}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:text-teal-800"
                  >
                    Full Depot Allocation
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </>
            ) : (
              <p className="text-sm text-slate-500">No relief gap records available.</p>
            )}
          </section>
        </div>

        {/* Full Gap Ranking Table */}
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h2 className="font-display text-base font-bold text-navy-950">
              District & Taluk Deficit Ranking
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Taluk / Ward</th>
                  <th className="py-3 px-4">District</th>
                  <th className="py-3 px-4 text-right">Population at Risk</th>
                  <th className="py-3 px-4 text-right">Coverage</th>
                  <th className="py-3 px-4 text-right">Latency</th>
                  <th className="py-3 px-4">Primary Shortage</th>
                  <th className="py-3 px-4 text-right">Select</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {reliefGaps.map((gap) => (
                  <tr
                    key={gap.id}
                    className={`hover:bg-slate-50 ${
                      selectedGap?.id === gap.id ? 'bg-teal-50/40' : ''
                    }`}
                  >
                    <td className="py-3.5 px-4 font-semibold text-navy-950">
                      {gap.talukOrWard}
                    </td>
                    <td className="py-3.5 px-4 text-slate-700">{gap.district}</td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                      {gap.populationAtRisk}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono font-semibold tabular-nums">
                      {gap.supplyCoveragePercent}%
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                      {gap.responseLatencyMinutes} min
                    </td>
                    <td className="py-3.5 px-4 text-slate-600">{gap.primaryShortage}</td>
                    <td className="py-3.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => setSelectedGapId(gap.id)}
                        className="font-semibold text-teal-700 hover:text-teal-800"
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
      </div>
    </WorkspaceShell>
  );
};

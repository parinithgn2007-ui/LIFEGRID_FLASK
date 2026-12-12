import React, { useState } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  MapPin,
  Navigation,
  Radio,
  ShieldCheck,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { WorkspaceShell } from '../components/WorkspaceShell';
import {
  SeverityText,
  StatusText,
  formatCategoryLabel,
  formatTimeAgo,
} from '../components/SharedUi';
import { IncidentStatus } from '../types/lifegrid';

export const VolunteerDashboard: React.FC = () => {
  const {
    user,
    apiConfig,
    volunteers,
    incidents,
    setVolunteerAvailability,
    updateIncidentStatus,
    navigate,
    setSelectedIncidentId,
  } = useApp();

  const currentVolunteer =
    apiConfig.mode === 'live_flask'
      ? volunteers.find((v) => v.userId && user?.id && v.userId === user.id) ?? null
      : volunteers.find(
          (v) =>
            (v.userId && user?.id && v.userId === user.id) ||
            v.fullName === user?.fullName
        ) ||
        volunteers[0] ||
        null;

  const [statusNote, setStatusNote] = useState('');
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const assignedIncidents = currentVolunteer
    ? incidents.filter(
        (inc) =>
          inc.assignedVolunteerId === currentVolunteer.id ||
          (inc.status === 'triaged' && inc.district === currentVolunteer.district)
      )
    : [];

  const handleAvailabilityChange = async (
    nextAvail: 'available' | 'on_mission' | 'off_duty'
  ) => {
    if (!currentVolunteer) return;
    setActionError(null);
    try {
      await setVolunteerAvailability(currentVolunteer.id, nextAvail);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Failed to update volunteer availability.'
      );
    }
  };

  const handleMilestoneUpdate = async (incidentId: string, nextStatus: IncidentStatus) => {
    setUpdatingId(incidentId);
    setActionError(null);
    try {
      await updateIncidentStatus(
        incidentId,
        nextStatus,
        statusNote.trim() || `Field update logged by ${currentVolunteer?.fullName || 'Volunteer'}.`
      );
      setStatusNote('');
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Failed to update incident milestone.'
      );
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <WorkspaceShell
      primaryAction={{
        label: 'Open Incident Map',
        onClick: () => navigate('map'),
      }}
    >
      <div className="space-y-6">
        {actionError && (
          <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-xs font-medium text-red-800 flex items-center justify-between gap-3">
            <span>{actionError}</span>
            <button
              type="button"
              onClick={() => setActionError(null)}
              className="text-red-700 hover:underline shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {apiConfig.mode === 'live_flask' && !currentVolunteer && (
          <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-xs text-amber-900">
            No volunteer unit profile is linked to this account ({user?.role}). Sign in with a volunteer account to manage duty status and field missions.
          </div>
        )}

        {/* Volunteer Status Header */}
        <section className="relative overflow-hidden bg-[radial-gradient(circle_at_90%_10%,rgba(45,212,191,0.16),transparent_32%),linear-gradient(120deg,#ffffff_0%,#f0fdfa_100%)] border border-teal-100 rounded-2xl p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6 shadow-sm">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className="font-mono font-semibold text-teal-700">
                {currentVolunteer?.callSign || 'SDRF-UNIT'}
              </span>
              <span aria-hidden="true">·</span>
              <span>{currentVolunteer?.verifiedCredential || 'Verified Responder'}</span>
              <span aria-hidden="true">·</span>
              <span>{currentVolunteer?.district || 'Kodagu'}</span>
            </div>
            <h1 className="font-display text-2xl font-bold text-navy-950 mt-1.5">
              {currentVolunteer?.fullName || user?.fullName || 'Field Volunteer'} — Field Dispatch Desk
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Skills: {currentVolunteer?.skills.join(' · ') || 'Emergency Response'}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <span className="text-xs font-medium text-slate-600">Duty Status:</span>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(
                [
                  ['available', 'Available'],
                  ['on_mission', 'On Mission'],
                  ['off_duty', 'Off Duty'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  disabled={!currentVolunteer}
                  onClick={() => void handleAvailabilityChange(key)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap disabled:opacity-50 ${
                    currentVolunteer?.availability === key
                      ? 'bg-navy-900 text-white'
                      : 'text-slate-600 hover:text-navy-900'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Volunteer KPIs */}
        <section className="grid grid-cols-1 sm:grid-cols-3 bg-white border border-slate-200/80 rounded-2xl shadow-sm divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
          <div className="p-5">
            <p className="text-xs text-slate-500">Active & Queued Missions</p>
            <p className="font-display text-2xl font-bold text-navy-950 mt-1 tabular-nums">
              {assignedIncidents.length}
            </p>
            <p className="text-xs text-slate-600 mt-1">Assigned or in your district</p>
          </div>
          <div className="p-5">
            <p className="text-xs text-slate-500">Completed Field Operations</p>
            <p className="font-display text-2xl font-bold text-navy-950 mt-1 tabular-nums">
              {currentVolunteer?.completedMissions ?? 0}
            </p>
            <p className="text-xs text-slate-600 mt-1">Verified relief dispatches</p>
          </div>
          <div className="p-5">
            <p className="text-xs text-slate-500">Bilingual Readiness</p>
            <p className="font-display text-xl font-bold text-navy-950 mt-1">
              {currentVolunteer?.languages.join(', ') || 'Kannada, English'}
            </p>
            <p className="text-xs text-slate-600 mt-1">Field communication languages</p>
          </div>
        </section>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Assigned Mission Cards */}
          <section className="lg:col-span-8 bg-white border border-slate-200/80 rounded-2xl shadow-sm overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-base font-bold text-navy-950">
                  Assigned Missions & Field Check-In
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Log arrival, relief delivery, or resolution directly to the dispatch log
                </p>
              </div>
              <Radio className="w-4 h-4 text-teal-700" aria-hidden="true" />
            </div>

            <div className="divide-y divide-slate-200">
              {assignedIncidents.length === 0 ? (
                <div className="p-8 text-center">
                  <p className="text-sm font-medium text-navy-900">
                    No active missions assigned right now
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    Keep your duty status on Available or inspect open incidents across districts.
                  </p>
                </div>
              ) : (
                assignedIncidents.map((inc) => (
                  <div key={inc.id} className="p-6 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <span className="font-mono font-semibold text-navy-900">
                            {inc.referenceCode}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{inc.district}</span>
                          <span aria-hidden="true">·</span>
                          <span>{formatCategoryLabel(inc.category)}</span>
                          <span aria-hidden="true">·</span>
                          <span>{formatTimeAgo(inc.updatedAt)}</span>
                        </div>
                        <h3 className="text-base font-bold text-navy-950 mt-1.5">
                          {inc.title}
                        </h3>
                        <p className="text-sm text-slate-600 mt-1 leading-relaxed">
                          {inc.description}
                        </p>
                      </div>
                      <div className="flex sm:flex-col items-center sm:items-end gap-2 shrink-0">
                        <SeverityText severity={inc.severity} />
                        <StatusText status={inc.status} />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs bg-slate-50 border border-slate-200 rounded-lg p-3.5">
                      <div>
                        <span className="text-slate-500 block">Location / Ward</span>
                        <span className="font-medium text-navy-900">{inc.address}</span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Affected Citizens</span>
                        <span className="font-medium text-navy-900 tabular-nums">
                          {inc.affectedPeople} people
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Primary Contact</span>
                        <span className="font-medium text-navy-900 font-mono">
                          {inc.reporterPhone}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-1">
                      <input
                        type="text"
                        value={statusNote}
                        onChange={(e) => setStatusNote(e.target.value)}
                        placeholder="Add field check-in note (e.g. Boat deployed, 18 evacuated)..."
                        className="flex-1 px-3.5 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                      />
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={updatingId === inc.id}
                          onClick={() => handleMilestoneUpdate(inc.id, 'in_progress')}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-teal-700 text-white rounded-lg hover:bg-teal-800 disabled:opacity-60 whitespace-nowrap"
                        >
                          <Navigation className="w-3.5 h-3.5" aria-hidden="true" />
                          Check In Active
                        </button>
                        <button
                          type="button"
                          disabled={updatingId === inc.id}
                          onClick={() => handleMilestoneUpdate(inc.id, 'resolved')}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-navy-900 text-white rounded-lg hover:bg-navy-800 disabled:opacity-60 whitespace-nowrap"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          Mark Resolved
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>

          {/* Right: Field Equipment Checklist & Coordination Links */}
          <aside className="lg:col-span-4 space-y-6">
            <div className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-sm">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <h2 className="font-display text-base font-bold text-navy-950">
                  Pre-Dispatch Field Checklist
                </h2>
                <ClipboardCheck className="w-4 h-4 text-teal-700" aria-hidden="true" />
              </div>
              <ul className="mt-3 space-y-2.5 text-xs text-slate-700">
                <li className="flex items-start gap-2">
                  <ShieldCheck className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>Verify VHF backup frequency & district EOC check-in</span>
                </li>
                <li className="flex items-start gap-2">
                  <ShieldCheck className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>Confirm water purification tablets & cold-chain medical pack</span>
                </li>
                <li className="flex items-start gap-2">
                  <ShieldCheck className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>Capture geotagged clearance photo before closing ticket</span>
                </li>
              </ul>

              <div className="mt-5 pt-4 border-t border-slate-100 flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => navigate('coordination')}
                  className="w-full px-3.5 py-2 text-xs font-semibold text-navy-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors text-left"
                >
                  Request Depot Supplies →
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (assignedIncidents[0]) {
                      setSelectedIncidentId(assignedIncidents[0].id);
                    }
                    navigate('map');
                  }}
                  className="w-full inline-flex items-center justify-between px-3.5 py-2 text-xs font-semibold text-teal-700 bg-teal-50 hover:bg-teal-100 rounded-lg transition-colors"
                >
                  <span>Open Route & Incident Map</span>
                  <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          </aside>
        </div>
      </div>
    </WorkspaceShell>
  );
};

import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  Award,
  Bot,
  CheckCircle2,
  HeartHandshake,
  Radar,
  ShieldCheck,
  Truck,
  Users,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { WorkspaceShell } from '../components/WorkspaceShell';
import { lifegridFlaskApi } from '../services/lifegridApi';
import { UserProfile, UserRole } from '../types/lifegrid';
import { getVolunteerCallProgress } from '../utils/volunteerCalls';
import {
  AlertBanner,
  SeverityText,
  StatusText,
  VerificationBadge,
  formatCategoryLabel,
  formatTimeAgo,
} from '../components/SharedUi';

export const AdminCommandCentre: React.FC = () => {
  const {
    user,
    apiConfig,
    incidents,
    volunteers,
    supplyHubs,
    reliefGaps,
    assignVolunteerToIncident,
    verifyIncident,
    refreshWorkspaceData,
    navigate,
    setSelectedIncidentId,
  } = useApp();

  const [assigningIncidentId, setAssigningIncidentId] = useState<string | null>(null);
  const [verifyingIncidentId, setVerifyingIncidentId] = useState<string | null>(null);
  const [commandError, setCommandError] = useState<string | null>(null);
  const [commandNotice, setCommandNotice] = useState<string | null>(null);
  const [managedUsers, setManagedUsers] = useState<UserProfile[]>([]);
  const [updatingUserId, setUpdatingUserId] = useState<string | null>(null);
  const [pollIncidentId, setPollIncidentId] = useState('');
  const [pollRequiredVolunteers, setPollRequiredVolunteers] = useState('3');
  const [creatingVolunteerCall, setCreatingVolunteerCall] = useState(false);

  const loadManagedUsers = useCallback(async () => {
    if (apiConfig.mode !== 'live_flask' || user?.role !== 'admin') return;
    try {
      const list = await lifegridFlaskApi.auth.listUsers(apiConfig);
      setManagedUsers(list);
    } catch {
      // Keep non-blocking if user list fails transiently
    }
  }, [apiConfig, user?.role]);

  useEffect(() => {
    void loadManagedUsers();
  }, [loadManagedUsers]);

  const handleAdminUserToggle = async (target: UserProfile, nextActive: boolean) => {
    if (
      !window.confirm(
        `${nextActive ? 'Activate' : 'Disable'} account for ${target.fullName} (${target.email})?`
      )
    ) {
      return;
    }
    setUpdatingUserId(target.id);
    setCommandError(null);
    setCommandNotice(null);
    try {
      const updated = await lifegridFlaskApi.auth.updateUser(apiConfig, target.id, {
        isActive: nextActive,
      });
      setManagedUsers((prev) => prev.map((u) => (u.id === target.id ? updated : u)));
      setCommandNotice(
        `User ${updated.fullName} is now ${updated.isActive ? 'active' : 'disabled'}.`
      );
    } catch (err) {
      setCommandError(err instanceof Error ? err.message : 'Failed to update user status.');
    } finally {
      setUpdatingUserId(null);
    }
  };

  const handleAdminRoleChange = async (target: UserProfile, nextRole: UserRole) => {
    if (
      !window.confirm(
        `Change role of ${target.fullName} from ${target.role} to ${nextRole}?`
      )
    ) {
      return;
    }
    setUpdatingUserId(target.id);
    setCommandError(null);
    setCommandNotice(null);
    try {
      const updated = await lifegridFlaskApi.auth.updateUser(apiConfig, target.id, {
        role: nextRole,
      });
      setManagedUsers((prev) => prev.map((u) => (u.id === target.id ? updated : u)));
      setCommandNotice(`Updated ${updated.fullName}'s role to ${updated.role}.`);
    } catch (err) {
      setCommandError(err instanceof Error ? err.message : 'Failed to update user role.');
    } finally {
      setUpdatingUserId(null);
    }
  };

  const criticalCount = incidents.filter(
    (i) => i.severity === 'critical' && i.status !== 'resolved'
  ).length;
  const openCount = incidents.filter((i) => i.status !== 'resolved').length;
  const pendingVerificationCount = incidents.filter(
    (i) => i.verificationStatus === 'pending'
  ).length;
  const availableVolunteers = volunteers.filter((v) => v.availability === 'available');
  const severeGaps = reliefGaps.filter((g) => g.gapSeverity === 'severe').length;
  const volunteerCalls = incidents.flatMap((incident) => {
    const progress = getVolunteerCallProgress(incident);
    return progress ? [{ incident, progress }] : [];
  });
  const pollableIncidents = incidents.filter(
    (incident) =>
      incident.status !== 'resolved' &&
      incident.verificationStatus === 'verified' &&
      !getVolunteerCallProgress(incident)
  );

  const hasOpenVolunteerCalls = volunteerCalls.some(({ progress }) => progress.isOpen);

  // Keep the administrator's poll counts current while an open call is being filled.
  useEffect(() => {
    if (
      apiConfig.mode !== 'live_flask' ||
      user?.role !== 'admin' ||
      !hasOpenVolunteerCalls
    ) {
      return;
    }
    const refreshId = window.setInterval(() => {
      void refreshWorkspaceData();
    }, 10000);
    return () => window.clearInterval(refreshId);
  }, [apiConfig.mode, user?.role, hasOpenVolunteerCalls, refreshWorkspaceData]);

  const sortedVolunteers = [...volunteers].sort((a, b) => {
    if (a.availability === b.availability) return a.fullName.localeCompare(b.fullName);
    if (a.availability === 'available') return -1;
    if (b.availability === 'available') return 1;
    return 0;
  });

  const handleQuickAssign = async (incidentId: string, volunteerId: string) => {
    if (!volunteerId) return;
    const vol = volunteers.find((v) => v.id === volunteerId);
    if (
      !window.confirm(
        `Dispatch ${vol?.fullName || 'this volunteer unit'} to this incident?`
      )
    ) {
      return;
    }
    setAssigningIncidentId(incidentId);
    setCommandError(null);
    setCommandNotice(null);
    try {
      await assignVolunteerToIncident(volunteerId, incidentId);
      setCommandNotice('Volunteer unit assigned and dispatched.');
    } catch (err) {
      setCommandError(
        err instanceof Error ? err.message : 'Failed to assign volunteer unit.'
      );
    } finally {
      setAssigningIncidentId(null);
    }
  };


  const handleCreateVolunteerCall = async () => {
    const requiredCount = Number(pollRequiredVolunteers);
    if (!pollIncidentId || !Number.isInteger(requiredCount) || requiredCount < 1 || requiredCount > 100) {
      setCommandError('Choose a verified incident and enter a volunteer count from 1 to 100.');
      return;
    }

    const selectedIncident = incidents.find((incident) => incident.id === pollIncidentId);
    if (!selectedIncident) {
      setCommandError('The selected incident is no longer available.');
      return;
    }

    setCreatingVolunteerCall(true);
    setCommandError(null);
    setCommandNotice(null);
    try {
      await lifegridFlaskApi.volunteers.createCall(apiConfig, pollIncidentId, requiredCount);
      await refreshWorkspaceData();
      setPollIncidentId('');
      setCommandNotice(
        `Volunteer call opened for ${selectedIncident.referenceCode}: ${requiredCount} responders requested.`
      );
    } catch (err) {
      setCommandError(err instanceof Error ? err.message : 'Failed to open volunteer call.');
    } finally {
      setCreatingVolunteerCall(false);
    }
  };

  const handleQuickVerify = async (incidentId: string) => {
    setVerifyingIncidentId(incidentId);
    setCommandError(null);
    setCommandNotice(null);
    try {
      const updated = await verifyIncident(incidentId, 'verify');
      setCommandNotice(`Incident ${updated.referenceCode} verified and moved to triage.`);
    } catch (err) {
      setCommandError(
        err instanceof Error ? err.message : 'Failed to verify incident.'
      );
    } finally {
      setVerifyingIncidentId(null);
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
          <AlertBanner
            tone="error"
            message={commandError}
            onDismiss={() => setCommandError(null)}
          />
        )}
        {commandNotice && (
          <AlertBanner
            tone="success"
            message={commandNotice}
            onDismiss={() => setCommandNotice(null)}
          />
        )}

        {/* Command Overview Header */}
        <section className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-teal-700">
              State & District Emergency Operations Centre
            </p>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-navy-950 mt-1">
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
              Manage Depots
            </button>
            <button
              type="button"
              onClick={() => navigate('stories')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-white border border-slate-200 text-navy-900 rounded-lg hover:bg-slate-50 transition-colors"
            >
              <HeartHandshake className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
              Moderate Stories
            </button>
            <button
              type="button"
              onClick={() => navigate('recognition')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-white border border-slate-200 text-navy-900 rounded-lg hover:bg-slate-50 transition-colors"
            >
              <Award className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
              Recognition Audit
            </button>
          </div>
        </section>

        {/* 4-Column Command KPI Grid */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200/80 rounded-2xl shadow-sm divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
          <div className="p-5">
            <p className="text-xs text-slate-500">Critical Active Incidents</p>
            <p className="font-display text-2xl sm:text-3xl font-bold text-red-700 mt-1 tabular-nums">
              {criticalCount}
            </p>
            <p className="text-xs text-slate-600 mt-1 tabular-nums">
              Out of {openCount} total open incidents
            </p>
          </div>
          <div className="p-5">
            <p className="text-xs text-slate-500">Pending Verification</p>
            <p className="font-display text-2xl sm:text-3xl font-bold text-amber-700 mt-1 tabular-nums">
              {pendingVerificationCount}
            </p>
            <p className="text-xs text-slate-600 mt-1">
              Reports awaiting coordinator review
            </p>
          </div>
          <div className="p-5">
            <p className="text-xs text-slate-500">Ready Field Units</p>
            <p className="font-display text-2xl sm:text-3xl font-bold text-navy-950 mt-1 tabular-nums">
              {availableVolunteers.length} / {volunteers.length}
            </p>
            <p className="text-xs text-slate-600 mt-1">
              Credentialed responders available
            </p>
          </div>
          <div className="p-5">
            <p className="text-xs text-slate-500">Severe Relief Gaps</p>
            <p className="font-display text-2xl sm:text-3xl font-bold text-teal-700 mt-1 tabular-nums">
              {severeGaps}
            </p>
            <p className="text-xs text-slate-600 mt-1">
              Across {supplyHubs.length} regional relief depots
            </p>
          </div>
        </section>

        {/* Volunteer Call Polls */}
        <section className="bg-white border border-slate-200/80 rounded-2xl p-6 shadow-sm space-y-5">
          <div>
            <h2 className="font-display text-base font-bold text-navy-950">Volunteer Response Polls</h2>
            <p className="text-xs text-slate-500 mt-1">
              Request the number of responders needed for a verified incident. Each acceptance reduces the remaining requirement.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_150px_auto] gap-3 items-end">
            <label className="block text-xs font-semibold text-slate-600">
              Verified incident
              <select
                value={pollIncidentId}
                onChange={(event) => setPollIncidentId(event.target.value)}
                disabled={apiConfig.mode !== 'live_flask' || pollableIncidents.length === 0 || creatingVolunteerCall}
                className="mt-1.5 w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg bg-white text-navy-900"
              >
                <option value="">Select an incident...</option>
                {pollableIncidents.map((incident) => (
                  <option key={incident.id} value={incident.id}>
                    {incident.referenceCode} · {incident.title}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-xs font-semibold text-slate-600">
              Volunteers needed
              <input
                type="number"
                min={1}
                max={100}
                step={1}
                value={pollRequiredVolunteers}
                onChange={(event) => setPollRequiredVolunteers(event.target.value)}
                disabled={apiConfig.mode !== 'live_flask' || creatingVolunteerCall}
                className="mt-1.5 w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg bg-white text-navy-900"
              />
            </label>
            <button
              type="button"
              onClick={() => void handleCreateVolunteerCall()}
              disabled={
                apiConfig.mode !== 'live_flask' ||
                !pollIncidentId ||
                creatingVolunteerCall ||
                !Number.isInteger(Number(pollRequiredVolunteers)) ||
                Number(pollRequiredVolunteers) < 1 ||
                Number(pollRequiredVolunteers) > 100
              }
              className="px-4 py-2.5 text-xs font-semibold bg-teal-700 text-white rounded-lg hover:bg-teal-800 disabled:opacity-50"
            >
              {creatingVolunteerCall ? 'Opening Poll...' : 'Create Volunteer Poll'}
            </button>
          </div>
          {apiConfig.mode !== 'live_flask' && (
            <p className="text-xs text-amber-700">Volunteer polls are available in Live Flask mode.</p>
          )}
          {apiConfig.mode === 'live_flask' && pollableIncidents.length === 0 && (
            <p className="text-xs text-slate-500">There are no verified incidents waiting for a volunteer poll.</p>
          )}

          <div className="border-t border-slate-100 pt-4 space-y-3">
            <h3 className="text-sm font-semibold text-navy-900">Current Poll Progress</h3>
            {volunteerCalls.length === 0 ? (
              <p className="text-xs text-slate-500">No volunteer polls have been created yet.</p>
            ) : (
              volunteerCalls.map(({ incident, progress }) => {
                const percent = Math.min(
                  100,
                  Math.round((progress.acceptedVolunteers / progress.requiredVolunteers) * 100)
                );
                const acceptedNames = progress.acceptedCallSigns.map(
                  (callSign) => volunteers.find((volunteer) => volunteer.callSign === callSign)?.fullName || callSign
                );
                return (
                  <div key={incident.id} className="rounded-xl border border-slate-200 p-4 space-y-2.5">
                    <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
                      <div>
                        <p className="text-xs font-mono text-slate-500">{incident.referenceCode} · {incident.district}</p>
                        <p className="text-sm font-semibold text-navy-950">{incident.title}</p>
                      </div>
                      <span className="text-xs font-semibold text-teal-800">
                        {progress.acceptedVolunteers}/{progress.requiredVolunteers} accepted
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                      <div className="h-full rounded-full bg-teal-600" style={{ width: `${percent}%` }} />
                    </div>
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
                      <p className="text-xs text-slate-600">
                        {progress.remainingVolunteers === 0
                          ? 'Volunteer requirement fulfilled.'
                          : `${progress.remainingVolunteers} more volunteer(s) needed.`}
                      </p>
                      <span className="text-xs font-medium text-slate-500">
                        {progress.isOpen ? 'Open' : 'Filled or closed'}
                      </span>
                    </div>
                    {acceptedNames.length > 0 && (
                      <p className="text-xs text-slate-500">Accepted: {acceptedNames.join(', ')}</p>
                    )}
                  </div>
                );
              })
            )}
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
                Verify citizen reports, assign available responders, or inspect incident dossiers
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
            <table className="w-full min-w-[780px] text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Reference & Incident</th>
                  <th className="py-3 px-4">District</th>
                  <th className="py-3 px-4">Verification</th>
                  <th className="py-3 px-4">Severity</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Affected</th>
                  <th className="py-3 px-4">Assigned Unit</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {incidents.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-10 px-4 text-center text-xs text-slate-500">
                      No active incidents in the command queue.
                    </td>
                  </tr>
                ) : (
                  incidents.map((inc) => (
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
                        {inc.verificationStatus === 'pending' ? (
                          <button
                            type="button"
                            disabled={verifyingIncidentId === inc.id}
                            onClick={() => void handleQuickVerify(inc.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold bg-teal-50 text-teal-800 border border-teal-200 rounded-md hover:bg-teal-100 disabled:opacity-50 whitespace-nowrap"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                            Verify
                          </button>
                        ) : (
                          <VerificationBadge status={inc.verificationStatus} />
                        )}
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
                        ) : inc.status !== 'resolved' && inc.verificationStatus !== 'rejected' ? (
                          <select
                            aria-label={`Assign volunteer to ${inc.referenceCode}`}
                            disabled={assigningIncidentId === inc.id || sortedVolunteers.length === 0}
                            defaultValue=""
                            onChange={(e) => void handleQuickAssign(inc.id, e.target.value)}
                            className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white text-navy-900 focus:outline-none focus:ring-2 focus:ring-teal-600/25 focus:border-teal-600"
                          >
                            <option value="" disabled>
                              {sortedVolunteers.length === 0
                                ? 'No units available'
                                : 'Assign responder...'}
                            </option>
                            {sortedVolunteers.map((v) => (
                              <option key={v.id} value={v.id}>
                                {v.fullName} ({v.district} · {v.availability.replace('_', ' ')})
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className="text-slate-400">Closed</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedIncidentId(inc.id);
                              navigate('map');
                            }}
                            className="text-xs font-semibold text-teal-700 hover:text-teal-800"
                          >
                            Map
                          </button>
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
                        </div>
                      </td>
                    </tr>
                  ))
                )}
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
              {supplyHubs.length === 0 ? (
                <p className="py-6 text-xs text-slate-500">
                  No regional relief depots registered yet.
                </p>
              ) : (
                supplyHubs.map((hub) => {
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
                          {hub.items[0]
                            ? `${hub.items[0].quantityAvailable} ${hub.items[0].unit}`
                            : 'No items'}
                        </span>
                        <span className={statusClass}>{statusLabel}</span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </section>

          <section className="lg:col-span-5 bg-[radial-gradient(circle_at_90%_10%,rgba(45,212,191,0.18),transparent_34%),linear-gradient(135deg,#071629_0%,#102d4b_100%)] text-white rounded-2xl p-6 flex flex-col justify-between shadow-xl shadow-navy-950/10">
            <div>
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-teal-300">
                  Decision Support · Human Sign-Off Required
                </span>
                <Bot className="w-5 h-5 text-teal-300" aria-hidden="true" />
              </div>
              <h2 className="font-display text-lg sm:text-xl font-bold mt-3">
                AI Intelligence & Smart Dispatch
              </h2>
              <p className="text-sm text-slate-300 mt-2 leading-relaxed">
                Run duplicate report clustering, generate district situation briefs, forecast
                supply demand, and review advisory volunteer-to-depot matches.
              </p>
            </div>

            <div className="mt-6 pt-5 border-t border-navy-800 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 text-xs text-slate-300">
                <span className="inline-flex items-center gap-1">
                  <Users className="w-3.5 h-3.5 text-teal-400" aria-hidden="true" />
                  Advisory Match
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

        {/* Admin User & Volunteer Governance Table */}
        {apiConfig.mode === 'live_flask' && (
          <section className="bg-white border border-slate-200/80 rounded-2xl shadow-sm overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-base font-bold text-navy-950">
                  Registered Users & Role Governance
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Manage citizen, volunteer, and coordinator accounts in MySQL
                </p>
              </div>
              <button
                type="button"
                onClick={() => void loadManagedUsers()}
                className="text-xs font-semibold text-teal-700 hover:text-teal-800"
              >
                Refresh Directory
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                    <th className="py-3 px-4">User</th>
                    <th className="py-3 px-4">District</th>
                    <th className="py-3 px-4">Role</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Access Control</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {managedUsers.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-6 px-4 text-center text-slate-500">
                        No registered accounts loaded yet.
                      </td>
                    </tr>
                  ) : (
                    managedUsers.map((u) => {
                      const isSelf = u.id === user?.id;
                      const active = u.isActive !== false;
                      return (
                        <tr key={u.id}>
                          <td className="py-3 px-4">
                            <p className="font-semibold text-navy-950">{u.fullName}</p>
                            <p className="text-slate-500">{u.email}</p>
                          </td>
                          <td className="py-3 px-4 text-slate-700">{u.district}</td>
                          <td className="py-3 px-4">
                            <select
                              aria-label={`Change role for ${u.fullName}`}
                              value={u.role}
                              disabled={isSelf || updatingUserId === u.id}
                              onChange={(e) =>
                                void handleAdminRoleChange(u, e.target.value as UserRole)
                              }
                              className="px-2.5 py-1 border border-slate-300 rounded bg-white disabled:opacity-50"
                            >
                              <option value="citizen">Citizen</option>
                              <option value="volunteer">Volunteer</option>
                              <option value="admin">Admin</option>
                            </select>
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`font-semibold ${
                                active ? 'text-emerald-700' : 'text-red-700'
                              }`}
                            >
                              {active ? 'Active' : 'Disabled'}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right">
                            {isSelf ? (
                              <span className="text-slate-400">Current Admin</span>
                            ) : (
                              <button
                                type="button"
                                disabled={updatingUserId === u.id}
                                onClick={() => void handleAdminUserToggle(u, !active)}
                                className={`px-3 py-1 font-semibold rounded border ${
                                  active
                                    ? 'border-red-200 text-red-700 hover:bg-red-50'
                                    : 'border-teal-200 text-teal-800 hover:bg-teal-50'
                                } disabled:opacity-50`}
                              >
                                {active ? 'Disable' : 'Activate'}
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>
    </WorkspaceShell>
  );
};

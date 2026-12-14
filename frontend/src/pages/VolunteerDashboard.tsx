import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Award,
  CheckCircle2,
  ClipboardCheck,
  MapPin,
  Navigation,
  Radio,
  ShieldCheck,
  Square,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { MediaUploadControl } from '../components/MediaUploadControl';
import { WorkspaceShell } from '../components/WorkspaceShell';
import { lifegridFlaskApi } from '../services/lifegridApi';
import {
  AlertBanner,
  SeverityText,
  StatusText,
  VerificationBadge,
  formatCategoryLabel,
  formatTimeAgo,
} from '../components/SharedUi';
import { IncidentStatus } from '../types/lifegrid';
import { getVolunteerCallProgress } from '../utils/volunteerCalls';

export const VolunteerDashboard: React.FC = () => {
  const {
    user,
    apiConfig,
    volunteers,
    incidents,
    setVolunteerAvailability,
    updateIncidentStatus,
    refreshWorkspaceData,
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

  const [notesByIncident, setNotesByIncident] = useState<Record<string, string>>({});
  const [completionAssetsByIncident, setCompletionAssetsByIncident] = useState<
    Record<string, { id: string; url: string }>
  >({});
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [updatingAvail, setUpdatingAvail] = useState(false);
  const [acceptingCallId, setAcceptingCallId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  // Foreground opt-in live location sharing state (active mission only)
  const watchIdRef = useRef<number | null>(null);
  const lastSentAtRef = useRef<number>(0);
  const [sharingBusy, setSharingBusy] = useState(false);
  const [sharingError, setSharingError] = useState<string | null>(null);

  const clearGeoWatch = useCallback(() => {
    if (
      watchIdRef.current !== null &&
      typeof navigator !== 'undefined' &&
      navigator.geolocation
    ) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearGeoWatch();
    };
  }, [clearGeoWatch]);

  const assignedIncidents = currentVolunteer
    ? incidents.filter((inc) => inc.assignedVolunteerId === currentVolunteer.id)
    : [];
  const hasActiveAssignment = Boolean(
    currentVolunteer &&
      currentVolunteer.availability === 'on_mission' &&
      assignedIncidents.some((i) => i.status !== 'resolved')
  );

  // Automatically clear foreground geolocation watch if assignment ends
  useEffect(() => {
    if (!hasActiveAssignment) {
      clearGeoWatch();
    }
  }, [hasActiveAssignment, clearGeoWatch]);

  const handleStartLiveSharing = () => {
    if (!hasActiveAssignment) {
      setSharingError('Live sharing can only be started during an active mission assignment.');
      return;
    }
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setSharingError('Browser geolocation is unavailable on this device.');
      return;
    }
    setSharingBusy(true);
    setSharingError(null);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const lat = Number(pos.coords.latitude.toFixed(6));
          const lng = Number(pos.coords.longitude.toFixed(6));
          const acc = Number.isFinite(pos.coords.accuracy)
            ? Math.round(pos.coords.accuracy)
            : null;
          await lifegridFlaskApi.volunteers.startLiveLocation(apiConfig, {
            latitude: lat,
            longitude: lng,
            accuracyMeters: acc,
          });
          lastSentAtRef.current = Date.now();
          await refreshWorkspaceData();
          setActionNotice('Opt-in foreground location sharing started for your active mission.');

          clearGeoWatch();
          watchIdRef.current = navigator.geolocation.watchPosition(
            async (watchPos) => {
              const nowMs = Date.now();
              if (nowMs - lastSentAtRef.current < 10000) return;
              lastSentAtRef.current = nowMs;
              try {
                await lifegridFlaskApi.volunteers.updateLiveLocation(apiConfig, {
                  latitude: Number(watchPos.coords.latitude.toFixed(6)),
                  longitude: Number(watchPos.coords.longitude.toFixed(6)),
                  accuracyMeters: Number.isFinite(watchPos.coords.accuracy)
                    ? Math.round(watchPos.coords.accuracy)
                    : null,
                });
              } catch {
                // Keep foreground session non-fatal on transient network blips
              }
            },
            (watchErr) => {
              setSharingError(
                watchErr.code === watchErr.PERMISSION_DENIED
                  ? 'Location permission revoked. Live sharing paused.'
                  : 'Temporary GPS signal interruption while sharing.'
              );
            },
            { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 }
          );
        } catch (err) {
          setSharingError(
            err instanceof Error ? err.message : 'Unable to start live location sharing.'
          );
        } finally {
          setSharingBusy(false);
        }
      },
      (err) => {
        setSharingBusy(false);
        setSharingError(
          err.code === err.PERMISSION_DENIED
            ? 'Location permission denied. Live sharing requires explicit browser permission.'
            : 'Unable to obtain current GPS fix. Check signal and try again.'
        );
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
    );
  };

  const handleStopLiveSharing = async () => {
    clearGeoWatch();
    setSharingBusy(true);
    setSharingError(null);
    try {
      await lifegridFlaskApi.volunteers.stopLiveLocation(apiConfig);
      await refreshWorkspaceData();
      setActionNotice('Live location sharing stopped.');
    } catch (err) {
      setSharingError(err instanceof Error ? err.message : 'Failed to stop live sharing.');
    } finally {
      setSharingBusy(false);
    }
  };

  const availableDistrictIncidents = currentVolunteer
    ? incidents.filter(
        (inc) =>
          !inc.assignedVolunteerId &&
          inc.status === 'triaged' &&
          inc.district === currentVolunteer.district &&
          inc.verificationStatus !== 'rejected'
      )
    : [];

  const allMissionIncidents = [...assignedIncidents, ...availableDistrictIncidents];
  const volunteerCalls = currentVolunteer
    ? incidents.flatMap((incident) => {
        if (
          incident.district.trim().toLowerCase() !== currentVolunteer.district.trim().toLowerCase() ||
          incident.status === 'resolved'
        ) {
          return [];
        }
        const progress = getVolunteerCallProgress(incident);
        if (!progress) return [];
        const hasAccepted = progress.acceptedCallSigns.includes(currentVolunteer.callSign);
        if (!progress.isOpen && !hasAccepted) return [];
        return [{ incident, progress, hasAccepted }];
      })
    : [];


  const handleAcceptVolunteerCall = async (incidentId: string) => {
    if (!currentVolunteer || currentVolunteer.availability !== 'available') {
      setActionError('Set your duty status to Available before accepting a volunteer call.');
      return;
    }
    setAcceptingCallId(incidentId);
    setActionError(null);
    setActionNotice(null);
    try {
      const progress = await lifegridFlaskApi.volunteers.acceptCall(apiConfig, incidentId);
      await refreshWorkspaceData();
      setActionNotice(
        progress.remainingVolunteers === 0
          ? 'Your acceptance was recorded. The volunteer requirement is now fulfilled.'
          : \`Your acceptance was recorded. \${progress.remainingVolunteers} more volunteer(s) needed.\`
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to accept this volunteer call.');
    } finally {
      setAcceptingCallId(null);
    }
  };

  const handleAvailabilityChange = async (
    nextAvail: 'available' | 'on_mission' | 'off_duty'
  ) => {
    if (!currentVolunteer) return;
    setActionError(null);
    setActionNotice(null);
    setUpdatingAvail(true);
    try {
      await setVolunteerAvailability(currentVolunteer.id, nextAvail);
      setActionNotice(`Duty status updated to ${nextAvail.replace('_', ' ')}.`);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Failed to update volunteer availability.'
      );
    } finally {
      setUpdatingAvail(false);
    }
  };

  const handleMilestoneUpdate = async (incidentId: string, nextStatus: IncidentStatus) => {
    if (
      nextStatus === 'resolved' &&
      !window.confirm('Mark this mission as resolved and close field dispatch?')
    ) {
      return;
    }
    setUpdatingId(incidentId);
    setActionError(null);
    setActionNotice(null);
    const customNote = (notesByIncident[incidentId] || '').trim();
    const completionAsset = completionAssetsByIncident[incidentId];
    const defaultNote =
      nextStatus === 'dispatched'
        ? `Assignment accepted by ${currentVolunteer?.fullName || 'Volunteer'}.`
        : `Field update logged by ${currentVolunteer?.fullName || 'Volunteer'}.`;
    try {
      await updateIncidentStatus(
        incidentId,
        nextStatus,
        customNote || defaultNote,
        undefined,
        nextStatus === 'resolved' ? completionAsset?.id : undefined
      );
      setNotesByIncident((prev) => ({ ...prev, [incidentId]: '' }));
      if (nextStatus === 'resolved') {
        setCompletionAssetsByIncident((prev) => {
          const copy = { ...prev };
          delete copy[incidentId];
          return copy;
        });
      }
      setActionNotice(
        `Mission milestone updated to ${nextStatus.replace('_', ' ')}.`
      );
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
          <AlertBanner
            tone="error"
            message={actionError}
            onDismiss={() => setActionError(null)}
          />
        )}
        {actionNotice && (
          <AlertBanner
            tone="success"
            message={actionNotice}
            onDismiss={() => setActionNotice(null)}
          />
        )}

        {apiConfig.mode === 'live_flask' && !currentVolunteer && (
          <AlertBanner
            tone="warning"
            message={`No volunteer unit profile is linked to this account (${user?.role ?? 'unknown'}). Sign in with a volunteer account to manage duty status and field missions.`}
          />
        )}

        {/* Volunteer Status Header */}
        <section className="relative overflow-hidden bg-[radial-gradient(circle_at_90%_10%,rgba(45,212,191,0.16),transparent_32%),linear-gradient(120deg,#ffffff_0%,#f0fdfa_100%)] border border-teal-100 rounded-2xl p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6 shadow-sm">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className="font-mono font-semibold text-teal-700 bg-teal-50 border border-teal-200 px-2 py-0.5 rounded">
                {currentVolunteer?.callSign || 'RESPONDER'}
              </span>
              <span aria-hidden="true">·</span>
              <span>{currentVolunteer?.verifiedCredential || 'Verified Responder'}</span>
              <span aria-hidden="true">·</span>
              <span>{currentVolunteer?.district || user?.district || 'Karnataka'}</span>
            </div>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-navy-950 mt-2">
              {currentVolunteer?.fullName || user?.fullName || 'Field Volunteer'} — Field Dispatch Desk
            </h1>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {(currentVolunteer?.skills?.length
                ? currentVolunteer.skills
                : ['Emergency Response']
              ).map((skill) => (
                <span
                  key={skill}
                  className="px-2.5 py-0.5 text-xs font-medium bg-slate-100 text-slate-700 rounded-md"
                >
                  {skill}
                </span>
              ))}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 shrink-0">
            <span className="text-xs font-semibold text-slate-600">Duty Status:</span>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200">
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
                  disabled={!currentVolunteer || updatingAvail}
                  onClick={() => void handleAvailabilityChange(key)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap disabled:opacity-50 ${
                    currentVolunteer?.availability === key
                      ? 'bg-navy-900 text-white shadow-sm'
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
            <p className="text-xs text-slate-500">Assigned / Available Missions</p>
            <p className="font-display text-2xl font-bold text-navy-950 mt-1 tabular-nums">
              {assignedIncidents.length} / {availableDistrictIncidents.length}
            </p>
            <p className="text-xs text-slate-600 mt-1">Active assigned · Open in {currentVolunteer?.district || 'district'}</p>
          </div>
          <div className="p-5">
            <p className="text-xs text-slate-500">Completed Field Operations</p>
            <p className="font-display text-2xl font-bold text-navy-950 mt-1 tabular-nums">
              {currentVolunteer?.completedMissions ?? 0}
            </p>
            <button
              type="button"
              onClick={() => navigate('recognition')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:text-teal-800 mt-1"
            >
              <Award className="w-3.5 h-3.5" aria-hidden="true" />
              View Points, Stars & Badges →
            </button>
          </div>
          <div className="p-5">
            <p className="text-xs text-slate-500">Field Languages</p>
            <p className="font-display text-xl font-bold text-navy-950 mt-1 uppercase">
              {currentVolunteer?.languages?.join(' · ') || 'EN · KN'}
            </p>
            <p className="text-xs text-slate-600 mt-1">Responder communication readiness</p>
          </div>
        </section>

        {/* Opt-In Live Location Sharing Bar (Visible for active mission volunteers) */}
        {apiConfig.mode === 'live_flask' && currentVolunteer && (
          <section className="bg-white border border-slate-200/80 rounded-2xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-sm">
            <div className="space-y-1">
              <p className="text-xs font-bold text-navy-950 flex items-center gap-2">
                <Radio
                  className={`w-4 h-4 ${
                    currentVolunteer.isSharingLocation ? 'text-teal-700 animate-pulse' : 'text-slate-400'
                  }`}
                  aria-hidden="true"
                />
                Opt-In Foreground Location Sharing (Active Assignment Only)
              </p>
              <p className="text-xs text-slate-600">
                {currentVolunteer.isSharingLocation && currentVolunteer.liveLatitude != null
                  ? `Sharing active: ${currentVolunteer.liveLatitude.toFixed(5)}, ${currentVolunteer.liveLongitude?.toFixed(5)}${
                      currentVolunteer.liveAccuracyMeters
                        ? ` (±${Math.round(currentVolunteer.liveAccuracyMeters)} m)`
                        : ''
                    }${
                      currentVolunteer.liveLocationUpdatedAt
                        ? ` · Updated ${formatTimeAgo(currentVolunteer.liveLocationUpdatedAt)}`
                        : ''
                    }`
                  : hasActiveAssignment
                  ? 'Start foreground sharing to let SEOC admins view your live responder pin while on assignment. Automatically stops upon completion.'
                  : 'Location sharing unlocks only when you accept or are assigned to an active mission.'}
              </p>
              {sharingError && (
                <p role="alert" className="text-xs text-amber-800 font-medium">
                  {sharingError}
                </p>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {currentVolunteer.isSharingLocation ? (
                <button
                  type="button"
                  disabled={sharingBusy}
                  onClick={() => void handleStopLiveSharing()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-red-700 text-white rounded-lg hover:bg-red-800 disabled:opacity-50"
                >
                  <Square className="w-3.5 h-3.5 fill-white" aria-hidden="true" />
                  Stop Sharing Location
                </button>
              ) : (
                <button
                  type="button"
                  disabled={sharingBusy || !hasActiveAssignment}
                  onClick={handleStartLiveSharing}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-teal-700 text-white rounded-lg hover:bg-teal-800 disabled:opacity-50"
                >
                  <Radio className="w-3.5 h-3.5" aria-hidden="true" />
                  {sharingBusy ? 'Starting...' : 'Start Live Location Sharing'}
                </button>
              )}
            </div>
          </section>
        )}

        {apiConfig.mode === 'live_flask' && currentVolunteer && (
          <section className="bg-white border border-slate-200/80 rounded-2xl shadow-sm overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200">
              <h2 className="font-display text-base font-bold text-navy-950">Volunteer Calls in Your District</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Accept a response call when you are available to help with the incident.
              </p>
            </div>
            <div className="divide-y divide-slate-100">
              {volunteerCalls.length === 0 ? (
                <p className="p-6 text-xs text-slate-500">There are no open volunteer calls in your district right now.</p>
              ) : (
                volunteerCalls.map(({ incident, progress, hasAccepted }) => {
                  const percent = Math.min(
                    100,
                    Math.round((progress.acceptedVolunteers / progress.requiredVolunteers) * 100)
                  );
                  const canAccept =
                    progress.isOpen &&
                    !hasAccepted &&
                    currentVolunteer.availability === 'available' &&
                    acceptingCallId !== incident.id;
                  return (
                    <div key={incident.id} className="p-5 space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-mono text-xs text-slate-500">{incident.referenceCode} · {incident.district}</p>
                          <h3 className="text-sm font-semibold text-navy-950 mt-0.5">{incident.title}</h3>
                          <p className="text-xs text-slate-600 mt-1">{incident.description}</p>
                        </div>
                        <span className="text-xs font-semibold text-teal-800 whitespace-nowrap">
                          {progress.acceptedVolunteers}/{progress.requiredVolunteers} accepted
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                        <div className="h-full rounded-full bg-teal-600" style={{ width: \`\${percent}%\` }} />
                      </div>
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                        <p className="text-xs text-slate-600">
                          {hasAccepted
                            ? 'You have accepted this call.'
                            : progress.remainingVolunteers === 0
                            ? 'The volunteer requirement is fulfilled.'
                            : \`\${progress.remainingVolunteers} more volunteer(s) needed.\`}
                        </p>
                        <button
                          type="button"
                          disabled={!canAccept}
                          onClick={() => void handleAcceptVolunteerCall(incident.id)}
                          className="px-4 py-2 text-xs font-semibold bg-teal-700 text-white rounded-lg hover:bg-teal-800 disabled:opacity-50"
                        >
                          {hasAccepted
                            ? 'Call Accepted'
                            : acceptingCallId === incident.id
                            ? 'Accepting...'
                            : progress.remainingVolunteers === 0
                            ? 'Call Filled'
                            : currentVolunteer.availability !== 'available'
                            ? 'Set Status to Available'
                            : 'Accept Call'}
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </section>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Assigned Mission Cards */}
          <section className="lg:col-span-8 bg-white border border-slate-200/80 rounded-2xl shadow-sm overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-base font-bold text-navy-950">
                  Assigned Missions & Field Check-In
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Log arrival, field progress, or resolution directly to the incident timeline
                </p>
              </div>
              <Radio className="w-4 h-4 text-teal-700 shrink-0" aria-hidden="true" />
            </div>

            <div className="divide-y divide-slate-200">
              {allMissionIncidents.length === 0 ? (
                <div className="p-8 text-center">
                  <p className="text-sm font-medium text-navy-900">
                    No active missions assigned right now
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    Keep your duty status on Available or inspect open incidents across districts.
                  </p>
                </div>
              ) : (
                allMissionIncidents.map((inc) => {
                  const isResolved = inc.status === 'resolved';
                  const isInProgress = inc.status === 'in_progress';
                  const isAssignedToMe =
                    Boolean(currentVolunteer) && inc.assignedVolunteerId === currentVolunteer?.id;
                  const canAccept = !isAssignedToMe && !inc.assignedVolunteerId && inc.status === 'triaged';
                  return (
                    <div key={inc.id} className="p-6 space-y-4">
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                        <div className="min-w-0">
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
                        <div className="flex flex-wrap sm:flex-col items-center sm:items-end gap-2 shrink-0">
                          <VerificationBadge status={inc.verificationStatus} />
                          <SeverityText severity={inc.severity} />
                          <StatusText status={inc.status} />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs bg-slate-50 border border-slate-200 rounded-lg p-3.5">
                        <div>
                          <span className="text-slate-500 block">Location / Ward</span>
                          <span className="font-medium text-navy-900">{inc.address}</span>
                          <span className="block font-mono text-[11px] text-slate-500 mt-0.5">
                            {inc.latitude.toFixed(4)}, {inc.longitude.toFixed(4)}
                            {inc.locationAccuracyMeters
                              ? ` (±${Math.round(inc.locationAccuracyMeters)} m)`
                              : ''}
                          </span>
                          <div className="flex flex-wrap items-center gap-3 mt-1">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedIncidentId(inc.id);
                                navigate('map');
                              }}
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-teal-700 hover:underline"
                            >
                              <MapPin className="w-3 h-3" aria-hidden="true" />
                              View Pin on Map
                            </button>
                            {!inc.locationRestricted && !inc.isApproximateLocation && (
                              <>
                                <a
                                  href={`https://www.google.com/maps/dir/?api=1&destination=${inc.latitude},${inc.longitude}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-teal-800 hover:underline"
                                >
                                  Google Maps →
                                </a>
                                <a
                                  href={`https://www.openstreetmap.org/directions?to=${inc.latitude},${inc.longitude}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-navy-900 hover:underline"
                                >
                                  OSM Directions →
                                </a>
                              </>
                            )}
                          </div>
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

                      {!isResolved && (
                        <div className="space-y-3 pt-1">
                          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                            <input
                              type="text"
                              value={notesByIncident[inc.id] || ''}
                              onChange={(e) =>
                                setNotesByIncident((prev) => ({
                                  ...prev,
                                  [inc.id]: e.target.value,
                                }))
                              }
                              placeholder="Add field check-in or completion note..."
                              className="flex-1 px-3.5 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/25 focus:border-teal-600"
                            />
                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                              {canAccept ? (
                                <button
                                  type="button"
                                  disabled={updatingId === inc.id}
                                  onClick={() => void handleMilestoneUpdate(inc.id, 'dispatched')}
                                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-teal-700 text-white rounded-lg hover:bg-teal-800 disabled:opacity-50 whitespace-nowrap"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                                  Accept Assignment
                                </button>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    disabled={updatingId === inc.id || isInProgress}
                                    onClick={() => void handleMilestoneUpdate(inc.id, 'in_progress')}
                                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-teal-700 text-white rounded-lg hover:bg-teal-800 disabled:opacity-50 whitespace-nowrap"
                                  >
                                    <Navigation className="w-3.5 h-3.5" aria-hidden="true" />
                                    {isInProgress ? 'Field Active' : 'Check In Active'}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={updatingId === inc.id}
                                    onClick={() => void handleMilestoneUpdate(inc.id, 'resolved')}
                                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-navy-900 text-white rounded-lg hover:bg-navy-800 disabled:opacity-50 whitespace-nowrap"
                                  >
                                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                                    Mark Resolved
                                  </button>
                                </>
                              )}
                            </div>
                          </div>

                          {isAssignedToMe && apiConfig.mode === 'live_flask' && (
                            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                              <span className="text-[11px] font-medium text-slate-600">
                                {completionAssetsByIncident[inc.id]
                                  ? 'Completion photo attached and ready to save on resolve.'
                                  : 'Optional: Upload field completion proof photo before resolving:'}
                              </span>
                              <MediaUploadControl
                                apiConfig={apiConfig}
                                category="incidents"
                                entityType="incident"
                                entityId={inc.id}
                                existingAssetId={completionAssetsByIncident[inc.id]?.id}
                                uploadLabel="Upload Completion Photo"
                                replaceLabel="Replace Photo"
                                onUploaded={(asset) => {
                                  setCompletionAssetsByIncident((prev) => ({
                                    ...prev,
                                    [inc.id]: { id: asset.id, url: asset.secureUrl },
                                  }));
                                }}
                                onDeleted={() => {
                                  setCompletionAssetsByIncident((prev) => {
                                    const copy = { ...prev };
                                    delete copy[inc.id];
                                    return copy;
                                  });
                                }}
                              />
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </section>

          {/* Right: Field Equipment Checklist & Coordination Links */}
          <aside className="lg:col-span-4 space-y-6">
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <h2 className="font-display text-base font-bold text-navy-950">
                  Pre-Dispatch Field Checklist
                </h2>
                <ClipboardCheck className="w-4 h-4 text-teal-700" aria-hidden="true" />
              </div>
              <ul className="mt-3 space-y-2.5 text-xs text-slate-700">
                <li className="flex items-start gap-2">
                  <ShieldCheck className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>Verify backup radio frequency & district EOC check-in</span>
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
                    if (allMissionIncidents[0]) {
                      setSelectedIncidentId(allMissionIncidents[0].id);
                    }
                    navigate('map');
                  }}
                  className="w-full inline-flex items-center justify-between px-3.5 py-2 text-xs font-semibold text-teal-700 bg-teal-50 hover:bg-teal-100 rounded-lg transition-colors"
                >
                  <span>Open Route & Incident Map</span>
                  <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => navigate('stories')}
                  className="w-full px-3.5 py-2 text-xs font-semibold text-navy-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors text-left"
                >
                  Publish Community Story →
                </button>
              </div>
            </div>
          </aside>
        </div>
      </div>
    </WorkspaceShell>
  );
};

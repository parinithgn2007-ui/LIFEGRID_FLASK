import React, { useMemo, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  MapPin,
  Plus,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { DEMO_IMAGES } from '../data/demoData';
import { MediaUploadControl } from '../components/MediaUploadControl';
import { WorkspaceShell } from '../components/WorkspaceShell';
import {
  ResilientImage,
  SeverityText,
  StatusText,
  formatCategoryLabel,
  formatTimeAgo,
} from '../components/SharedUi';
import {
  IncidentCategory,
  IncidentSeverity,
  IncidentStatus,
} from '../types/lifegrid';

const DISTRICT_COORDS: Record<string, { lat: number; lng: number }> = {
  'Bengaluru Urban': { lat: 12.9716, lng: 77.5946 },
  Kodagu: { lat: 12.4244, lng: 75.7382 },
  'Dakshina Kannada': { lat: 12.9141, lng: 74.856 },
  Mysuru: { lat: 12.2958, lng: 76.6394 },
  Hassan: { lat: 13.0033, lng: 76.1004 },
};

export const IncidentsPage: React.FC = () => {
  const {
    user,
    apiConfig,
    incidents,
    selectedIncidentId,
    setSelectedIncidentId,
    createIncident,
    verifyIncident,
    updateIncidentStatus,
    refreshWorkspaceData,
    navigate,
  } = useApp();

  const [statusFilter, setStatusFilter] = useState<'all' | IncidentStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  // Create form fields
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<IncidentCategory>('flood_waterlogging');
  const [severity, setSeverity] = useState<IncidentSeverity>('high');
  const [district, setDistrict] = useState('Bengaluru Urban');
  const [ward, setWard] = useState('');
  const [address, setAddress] = useState('');
  const [affectedPeople, setAffectedPeople] = useState('25');
  const [attachedPhotoPreview, setAttachedPhotoPreview] = useState<string | undefined>(
    undefined
  );
  const [attachedAssetId, setAttachedAssetId] = useState<string | undefined>(undefined);
  const [attachedSensitive, setAttachedSensitive] = useState<boolean>(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const filteredIncidents = useMemo(() => {
    return incidents.filter((inc) => {
      const matchesStatus = statusFilter === 'all' || inc.status === statusFilter;
      const q = searchQuery.trim().toLowerCase();
      const matchesQuery =
        !q ||
        inc.title.toLowerCase().includes(q) ||
        inc.referenceCode.toLowerCase().includes(q) ||
        inc.district.toLowerCase().includes(q) ||
        inc.address.toLowerCase().includes(q);
      return matchesStatus && matchesQuery;
    });
  }, [incidents, statusFilter, searchQuery]);

  const activeIncident =
    incidents.find((i) => i.id === selectedIncidentId) || filteredIncidents[0] || null;

  const handleDemoFileSelected = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setAttachedPhotoPreview(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleVerifyAction = async (
    incidentId: string,
    action: 'verify' | 'reject'
  ) => {
    setActionError(null);
    setActionNotice(null);
    setActionBusy(true);
    try {
      const updated = await verifyIncident(incidentId, action);
      setActionNotice(
        `Incident ${updated.referenceCode} ${action === 'verify' ? 'verified' : 'rejected'}.`
      );
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Failed to update incident verification.'
      );
    } finally {
      setActionBusy(false);
    }
  };

  const handleResolveAction = async (incidentId: string) => {
    setActionError(null);
    setActionNotice(null);
    setActionBusy(true);
    try {
      await updateIncidentStatus(
        incidentId,
        'resolved',
        'Marked resolved from Incident Dossier.'
      );
      setActionNotice('Incident status updated to resolved.');
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Failed to update incident status.'
      );
    } finally {
      setActionBusy(false);
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setActionError(null);
    setActionNotice(null);
    if (title.trim().length < 5) {
      setFormError('Provide a concise incident title (at least 5 characters).');
      return;
    }
    if (description.trim().length < 10) {
      setFormError('Provide field details so triage coordinators can dispatch the right unit.');
      return;
    }
    if (!address.trim()) {
      setFormError('Enter a landmark or street address.');
      return;
    }

    const baseCoords = DISTRICT_COORDS[district] || DISTRICT_COORDS['Bengaluru Urban'];
    setSubmitting(true);
    try {
      const created = await createIncident({
        title: title.trim(),
        description: description.trim(),
        category,
        severity,
        district,
        ward: ward.trim() || 'Central Ward',
        address: address.trim(),
        latitude: baseCoords.lat + (Math.random() - 0.5) * 0.02,
        longitude: baseCoords.lng + (Math.random() - 0.5) * 0.02,
        reportedBy: user?.fullName || 'Citizen Reporter',
        reporterPhone: user?.phone || '+91 98450 00000',
        affectedPeople: Math.max(1, Number(affectedPeople) || 1),
        imageUrl: attachedPhotoPreview,
        imageAssetId: attachedAssetId,
        isSensitiveMedia: attachedSensitive,
      });
      setTitle('');
      setDescription('');
      setWard('');
      setAddress('');
      setAttachedPhotoPreview(undefined);
      setAttachedAssetId(undefined);
      setAttachedSensitive(false);
      setShowCreateForm(false);
      setActionNotice(`Submitted incident ${created.referenceCode}.`);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Failed to submit incident report.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <WorkspaceShell
      primaryAction={{
        label: showCreateForm ? 'Close Form' : 'Report Incident',
        onClick: () => setShowCreateForm((v) => !v),
      }}
    >
      <div className="space-y-6">
        {/* Header & Filters */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold text-navy-950">
              Incident Reporting & Tracking
            </h1>
            <p className="text-sm text-slate-600 mt-0.5">
              Search active field reports, inspect audit timelines, or submit a new geotagged incident.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search ID, district, street..."
                className="pl-9 pr-4 py-2 text-xs bg-white border border-slate-300 rounded-lg w-60 focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
            <button
              type="button"
              onClick={() => setShowCreateForm(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-navy-900 text-white rounded-lg hover:bg-navy-800 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              New Incident
            </button>
          </div>
        </div>

        {/* Segmented Status Filter Tabs */}
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
          {(
            [
              ['all', 'All Reports'],
              ['reported', 'Reported'],
              ['triaged', 'Triaged'],
              ['dispatched', 'Dispatched'],
              ['in_progress', 'Field Active'],
              ['resolved', 'Resolved'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setStatusFilter(key)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                statusFilter === key
                  ? 'bg-white text-navy-950 shadow-sm'
                  : 'text-slate-600 hover:text-navy-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Create Incident Drawer / Form */}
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
        {actionNotice && (
          <div className="bg-teal-50 border border-teal-200 rounded-xl px-4 py-3 text-xs font-medium text-teal-900 flex items-center justify-between gap-3">
            <span>{actionNotice}</span>
            <button
              type="button"
              onClick={() => setActionNotice(null)}
              className="text-teal-700 hover:underline shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}
        {showCreateForm && (
          <section className="bg-white border border-slate-200 rounded-xl p-6">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200">
              <div>
                <h2 className="font-display text-lg font-bold text-navy-950">
                  Submit Emergency Incident Report
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Captures structured metadata compatible with Flask + MySQL incident tables
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateForm(false)}
                className="p-1.5 text-slate-500 hover:text-navy-900 rounded"
                aria-label="Close incident form"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {formError && (
              <p className="mt-4 text-xs text-red-700 font-medium">{formError}</p>
            )}

            <form onSubmit={handleCreateSubmit} className="mt-5 grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-8 space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Incident Headline
                  </label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. Fallen electric pole and waterlogging near Silk Board junction"
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Field Description (English or ಕನ್ನಡ)
                  </label>
                  <textarea
                    rows={3}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Describe water depth, trapped vehicles, medical needs, or access blockages..."
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Category
                    </label>
                    <select
                      value={category}
                      onChange={(e) => setCategory(e.target.value as IncidentCategory)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="flood_waterlogging">Flood & Waterlogging</option>
                      <option value="medical_emergency">Medical Triage</option>
                      <option value="road_obstruction">Road Obstruction</option>
                      <option value="power_outage">Power Outage</option>
                      <option value="structural_damage">Structural Damage</option>
                      <option value="supply_shortage">Supply Shortage</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Severity
                    </label>
                    <select
                      value={severity}
                      onChange={(e) => setSeverity(e.target.value as IncidentSeverity)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="critical">Critical</option>
                      <option value="high">High Priority</option>
                      <option value="moderate">Moderate</option>
                      <option value="low">Low</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Affected Citizens (Est.)
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={affectedPeople}
                      onChange={(e) => setAffectedPeople(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      District
                    </label>
                    <select
                      value={district}
                      onChange={(e) => setDistrict(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      {Object.keys(DISTRICT_COORDS).map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Ward / Circle
                    </label>
                    <input
                      type="text"
                      value={ward}
                      onChange={(e) => setWard(e.target.value)}
                      placeholder="e.g. Koramangala Ward 151"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Street / Landmark
                    </label>
                    <input
                      type="text"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="Exact landmark"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
              </div>

              <div className="lg:col-span-4 flex flex-col justify-between border border-slate-200 rounded-xl p-4 bg-slate-50">
                <div>
                  <p className="text-xs font-semibold text-navy-900">
                    Field Photo Attachment (Optional)
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    Attach scene photography or test with sample roadblock image.
                  </p>
                  <div className="mt-3 aspect-[4/3] rounded-lg overflow-hidden border border-slate-200 bg-white flex items-center justify-center">
                    {attachedPhotoPreview ? (
                      <ResilientImage
                        src={attachedPhotoPreview}
                        alt="Attached incident preview"
                      />
                    ) : (
                      <div className="text-center p-4">
                        <Camera className="w-7 h-7 text-slate-400 mx-auto" aria-hidden="true" />
                        <p className="text-xs text-slate-500 mt-2">No photo attached</p>
                      </div>
                    )}
                  </div>
                  <div className="mt-3 space-y-2">
                    <MediaUploadControl
                      apiConfig={apiConfig}
                      category="incidents"
                      existingAssetId={attachedAssetId}
                      allowSensitiveToggle
                      onUploaded={(asset) => {
                        setAttachedAssetId(asset.id);
                        setAttachedPhotoPreview(asset.secureUrl);
                        setAttachedSensitive(asset.isSensitive);
                      }}
                      onDeleted={() => {
                        setAttachedAssetId(undefined);
                        setAttachedPhotoPreview(undefined);
                        setAttachedSensitive(false);
                      }}
                      onDemoFileSelected={handleDemoFileSelected}
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setAttachedAssetId(undefined);
                        setAttachedPhotoPreview(DEMO_IMAGES.roadblockIncident);
                      }}
                      className="text-xs font-medium text-teal-700 hover:underline"
                    >
                      Use Sample Photo
                    </button>
                  </div>
                </div>

                <div className="mt-5 pt-4 border-t border-slate-200 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => navigate('ai')}
                    className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-800"
                  >
                    <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                    AI Photo Assist
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-4 py-2 text-xs font-semibold bg-navy-900 text-white rounded-lg hover:bg-navy-800 disabled:opacity-60"
                  >
                    {submitting ? 'Submitting...' : 'Submit Report'}
                  </button>
                </div>
              </div>
            </form>
          </section>
        )}

        {/* Two-Column Incident List + Detailed Dossier */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
            {filteredIncidents.length === 0 ? (
              <div className="p-10 text-center">
                <p className="text-sm font-semibold text-navy-950">
                  No incidents match your filter
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  Adjust the search term or clear status filters.
                </p>
              </div>
            ) : (
              filteredIncidents.map((inc) => {
                const selected = activeIncident?.id === inc.id;
                return (
                  <button
                    key={inc.id}
                    type="button"
                    onClick={() => setSelectedIncidentId(inc.id)}
                    className={`w-full text-left p-5 transition-colors block ${
                      selected ? 'bg-teal-50/50' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs text-slate-500">
                        <span className="font-mono font-semibold text-navy-900">
                          {inc.referenceCode}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{inc.district}</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatTimeAgo(inc.reportedAt)}</span>
                      </div>
                      <div className="flex items-center gap-3">
                        <SeverityText severity={inc.severity} />
                        <StatusText status={inc.status} />
                      </div>
                    </div>
                    <h3 className="text-sm font-bold text-navy-950 mt-2">{inc.title}</h3>
                    <p className="text-xs text-slate-600 mt-1 line-clamp-2">
                      {inc.description}
                    </p>
                  </button>
                );
              })
            )}
          </div>

          {/* Right: Incident Dossier & Timeline */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6">
            {activeIncident ? (
              <div className="space-y-5">
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                    <span className="font-mono font-semibold text-teal-700">
                      {activeIncident.referenceCode}
                    </span>
                    <StatusText status={activeIncident.status} />
                  </div>
                  <h2 className="font-display text-lg font-bold text-navy-950 mt-2">
                    {activeIncident.title}
                  </h2>
                  <p className="text-xs text-slate-500 mt-1">
                    {activeIncident.address} · {activeIncident.ward}
                  </p>
                </div>

                {activeIncident.mediaRestricted ? (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
                    Sensitive incident photograph restricted to the reporting citizen, assigned responder, and administrators.
                  </div>
                ) : activeIncident.imageUrl ? (
                  <div className="space-y-2">
                    <div className="aspect-[4/3] rounded-lg overflow-hidden border border-slate-200">
                      <ResilientImage
                        src={activeIncident.imageUrl}
                        alt={activeIncident.title}
                      />
                    </div>
                    {apiConfig.mode === 'live_flask' &&
                      activeIncident.imageAssetId &&
                      (user?.role === 'admin' || activeIncident.reportedBy === user?.fullName) && (
                        <MediaUploadControl
                          apiConfig={apiConfig}
                          category="incidents"
                          entityType="incident"
                          entityId={activeIncident.id}
                          existingAssetId={activeIncident.imageAssetId}
                          isSensitive={Boolean(activeIncident.isSensitiveMedia)}
                          allowSensitiveToggle
                          onUploaded={() => {
                            void refreshWorkspaceData();
                          }}
                          onDeleted={() => {
                            void refreshWorkspaceData();
                          }}
                        />
                      )}
                  </div>
                ) : null}

                <div className="space-y-2 text-xs text-slate-700">
                  <p className="leading-relaxed">{activeIncident.description}</p>
                  {activeIncident.kannadaSummary && (
                    <p className="text-navy-800 leading-relaxed pt-1">
                      {activeIncident.kannadaSummary}
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3 py-3 border-y border-slate-100 text-xs">
                  <div>
                    <span className="text-slate-500 block">Reporter</span>
                    <span className="font-semibold text-navy-950">
                      {activeIncident.reportedBy}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Affected Citizens</span>
                    <span className="font-semibold text-navy-950 tabular-nums">
                      {activeIncident.affectedPeople}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Coordinates</span>
                    <span className="font-mono text-navy-900">
                      {activeIncident.latitude.toFixed(4)}, {activeIncident.longitude.toFixed(4)}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Assigned Unit</span>
                    <span className="font-medium text-teal-700">
                      {activeIncident.assignedUnitName || 'Unassigned'}
                    </span>
                  </div>
                </div>

                <div>
                  <h3 className="text-xs font-semibold text-navy-900 mb-3">
                    Response Audit Timeline
                  </h3>
                  <ol className="space-y-3">
                    {activeIncident.timeline.map((entry) => (
                      <li key={entry.id} className="text-xs flex items-start gap-3">
                        <span className="font-mono text-slate-400 shrink-0 tabular-nums">
                          {formatTimeAgo(entry.timestamp)}
                        </span>
                        <div>
                          <p className="font-semibold text-navy-950">{entry.actor}</p>
                          <p className="text-slate-600 mt-0.5">{entry.note}</p>
                        </div>
                      </li>
                    ))}
                  </ol>
                </div>

                <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => navigate('map')}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700 hover:text-teal-800"
                  >
                    <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                    Locate on Leaflet Map
                  </button>

                  <div className="flex flex-wrap items-center gap-2">
                    {activeIncident.verificationStatus && (
                      <span
                        className={`text-[11px] font-semibold px-2 py-1 rounded ${
                          activeIncident.verificationStatus === 'verified'
                            ? 'bg-emerald-50 text-emerald-700'
                            : activeIncident.verificationStatus === 'rejected'
                            ? 'bg-red-50 text-red-700'
                            : 'bg-amber-50 text-amber-800'
                        }`}
                      >
                        {activeIncident.verificationStatus === 'verified'
                          ? 'Admin Verified'
                          : activeIncident.verificationStatus === 'rejected'
                          ? 'Rejected'
                          : 'Pending Verification'}
                      </span>
                    )}

                    {user?.role === 'admin' &&
                      activeIncident.verificationStatus !== 'verified' && (
                        <>
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={() => void handleVerifyAction(activeIncident.id, 'verify')}
                            className="px-3 py-1.5 text-xs font-semibold bg-teal-700 text-white rounded-lg hover:bg-teal-800 disabled:opacity-60"
                          >
                            Verify Incident
                          </button>
                          {activeIncident.verificationStatus !== 'rejected' && (
                            <button
                              type="button"
                              disabled={actionBusy}
                              onClick={() => void handleVerifyAction(activeIncident.id, 'reject')}
                              className="px-3 py-1.5 text-xs font-semibold bg-white border border-red-200 text-red-700 rounded-lg hover:bg-red-50 disabled:opacity-60"
                            >
                              Reject
                            </button>
                          )}
                        </>
                      )}

                    {activeIncident.status !== 'resolved' &&
                      (user?.role === 'admin' ||
                        user?.role === 'volunteer' ||
                        apiConfig.mode === 'demo') && (
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() => void handleResolveAction(activeIncident.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-navy-900 text-white rounded-lg hover:bg-navy-800 disabled:opacity-60"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          Mark Resolved
                        </button>
                      )}
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-sm text-slate-500">Select an incident to inspect details.</p>
            )}
          </div>
        </div>
      </div>
    </WorkspaceShell>
  );
};

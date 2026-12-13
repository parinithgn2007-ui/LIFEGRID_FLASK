import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Filter, Layers, MapPin, Navigation, Package, Radio, Users } from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  SeverityText,
  StatusText,
  formatCategoryLabel,
  formatTimeAgo,
} from '../components/SharedUi';
import { WorkspaceShell } from '../components/WorkspaceShell';

const REGION_PRESETS: { label: string; center: [number, number]; zoom: number }[] = [
  { label: 'All India Overview', center: [20.5937, 78.9629], zoom: 5 },
  { label: 'South India', center: [12.85, 76.8], zoom: 7 },
  { label: 'North / Himalayas', center: [30.9, 77.2], zoom: 7 },
  { label: 'East / Northeast', center: [25.6, 88.4], zoom: 6 },
  { label: 'West / Central', center: [21.1, 74.8], zoom: 6 },
];

type SelectedMarker =
  | { type: 'incident'; id: string }
  | { type: 'hub'; id: string }
  | { type: 'volunteer'; id: string }
  | null;

export const IncidentMapPage: React.FC = () => {
  const {
    user,
    incidents,
    volunteers,
    supplyHubs,
    reliefGaps,
    selectedIncidentId,
    setSelectedIncidentId,
    navigate,
  } = useApp();

  const isAdmin = user?.role === 'admin';
  const isVolunteer = user?.role === 'volunteer';
  const myVolunteerProfile = useMemo(
    () => (user ? volunteers.find((v) => v.userId === user.id) : undefined),
    [volunteers, user]
  );

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const incidentMarkersRef = useRef<Record<string, L.Marker>>({});

  const [showIncidents, setShowIncidents] = useState(true);
  const [showVolunteers, setShowVolunteers] = useState(isAdmin);
  const [showHubs, setShowHubs] = useState(true);
  const [showGapZones, setShowGapZones] = useState(isAdmin);

  // Admin & Map Coordination Filters
  const [filterState, setFilterState] = useState('all');
  const [filterDistrict, setFilterDistrict] = useState('all');
  const [filterCategory, setFilterCategory] = useState('all');
  const [filterSeverity, setFilterSeverity] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');
  const [filterAssignment, setFilterAssignment] = useState<'all' | 'assigned' | 'unassigned'>('all');

  const [selectedMarker, setSelectedMarker] = useState<SelectedMarker>(
    selectedIncidentId ? { type: 'incident', id: selectedIncidentId } : null
  );

  const uniqueStates = useMemo(
    () =>
      Array.from(new Set(incidents.map((i) => i.state || 'India').filter(Boolean))).sort(),
    [incidents]
  );
  const uniqueDistricts = useMemo(
    () =>
      Array.from(
        new Set(
          incidents
            .filter((i) => filterState === 'all' || (i.state || 'India') === filterState)
            .map((i) => i.district)
            .filter(Boolean)
        )
      ).sort(),
    [incidents, filterState]
  );

  const visibleIncidents = useMemo(() => {
    return incidents.filter((inc) => {
      if (isVolunteer && myVolunteerProfile) {
        const isAssignedToMe = inc.assignedVolunteerId === myVolunteerProfile.id;
        const isMyReport = inc.reportedBy === user?.fullName && !inc.locationRestricted;
        if (!isAssignedToMe && !isMyReport && inc.locationRestricted) {
          // Unassigned private incidents stay excluded from the volunteer mission map
          return false;
        }
      }
      if (filterState !== 'all' && (inc.state || 'India') !== filterState) return false;
      if (filterDistrict !== 'all' && inc.district !== filterDistrict) return false;
      if (filterCategory !== 'all' && inc.category !== filterCategory) return false;
      if (filterSeverity !== 'all' && inc.severity !== filterSeverity) return false;
      if (filterStatus !== 'all' && inc.status !== filterStatus) return false;
      if (filterAssignment === 'assigned' && !inc.assignedVolunteerId) return false;
      if (filterAssignment === 'unassigned' && inc.assignedVolunteerId) return false;
      return true;
    });
  }, [
    incidents,
    isVolunteer,
    myVolunteerProfile,
    user?.fullName,
    filterState,
    filterDistrict,
    filterCategory,
    filterSeverity,
    filterStatus,
    filterAssignment,
  ]);

  const liveSharingVolunteers = useMemo(
    () =>
      isAdmin
        ? volunteers.filter(
            (v) => v.isSharingLocation && v.liveLatitude != null && v.liveLongitude != null
          )
        : [],
    [volunteers, isAdmin]
  );

  // Initialize Leaflet map once
  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [20.5937, 78.9629],
      zoom: 5,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 18,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapInstanceRef.current = map;
    layerGroupRef.current = group;

    return () => {
      map.remove();
      mapInstanceRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  // Sync markers with layers & filters
  useEffect(() => {
    const group = layerGroupRef.current;
    if (!group) return;
    group.clearLayers();
    incidentMarkersRef.current = {};

    if (showGapZones) {
      reliefGaps.forEach((gap) => {
        const stroke =
          gap.gapSeverity === 'severe'
            ? '#b91c1c'
            : gap.gapSeverity === 'elevated'
            ? '#d97706'
            : '#0f766e';
        const circle = L.circle([gap.latitude, gap.longitude], {
          radius: 7500,
          color: stroke,
          weight: 1.5,
          fillColor: stroke,
          fillOpacity: 0.12,
        });
        circle.bindPopup(
          `<div style="padding:10px 12px;min-width:200px;">
            <div style="font-size:11px;color:#64748b;">Relief Gap Zone · ${gap.district}</div>
            <div style="font-weight:700;font-size:13px;color:#0b1f3a;margin-top:2px;">${gap.talukOrWard}</div>
            <div style="font-size:12px;color:#334155;margin-top:4px;">Coverage: <strong>${gap.supplyCoveragePercent}%</strong> · Latency: ${gap.responseLatencyMinutes}m</div>
          </div>`
        );
        circle.addTo(group);
      });
    }

    if (showIncidents) {
      visibleIncidents.forEach((inc) => {
        const isApprox = Boolean(inc.isApproximateLocation || inc.locationRestricted);
        const bg =
          inc.severity === 'critical'
            ? '#dc2626'
            : inc.severity === 'high'
            ? '#d97706'
            : inc.status === 'resolved'
            ? '#059669'
            : '#0d9488';

        const icon = L.divIcon({
          className: '',
          html: `<div style="width:18px;height:18px;border-radius:9999px;background:${bg};border:${
            isApprox ? '2px dashed #ffffff' : '3px solid #ffffff'
          };opacity:${isApprox ? '0.78' : '1'};box-shadow:0 2px 6px rgba(11,31,58,0.35);"></div>`,
          iconSize: [18, 18],
          iconAnchor: [9, 9],
        });

        const marker = L.marker([inc.latitude, inc.longitude], { icon });
        marker.bindPopup(
          `<div style="padding:10px 12px;min-width:220px;">
            <div style="font-family:monospace;font-size:11px;color:#0f766e;font-weight:600;">${inc.referenceCode}</div>
            <div style="font-weight:700;font-size:13px;color:#0b1f3a;margin-top:2px;">${inc.title}</div>
            <div style="font-size:12px;color:#475569;margin-top:4px;">${inc.district}${inc.state ? `, ${inc.state}` : ''} · ${inc.affectedPeople} affected</div>
            ${
              isApprox
                ? `<div style="font-size:11px;color:#b45309;margin-top:3px;">Approximate region only</div>`
                : `<div style="font-family:monospace;font-size:11px;color:#64748b;margin-top:3px;">${inc.latitude.toFixed(5)}, ${inc.longitude.toFixed(5)}</div>`
            }
          </div>`
        );
        marker.on('click', () => {
          setSelectedIncidentId(inc.id);
          setSelectedMarker({ type: 'incident', id: inc.id });
        });
        marker.addTo(group);
        incidentMarkersRef.current[inc.id] = marker;

        if (
          selectedIncidentId === inc.id &&
          !inc.locationRestricted &&
          inc.locationAccuracyMeters &&
          inc.locationAccuracyMeters > 0
        ) {
          L.circle([inc.latitude, inc.longitude], {
            radius: Math.min(inc.locationAccuracyMeters, 2500),
            color: '#0f766e',
            weight: 1.5,
            fillColor: '#0d9488',
            fillOpacity: 0.14,
          }).addTo(group);
        }
      });
    }

    if (showHubs) {
      supplyHubs.forEach((hub) => {
        const icon = L.divIcon({
          className: '',
          html: `<div style="width:20px;height:20px;border-radius:5px;background:#0b1f3a;border:2px solid #ffffff;display:flex;align-items:center;justify-content:center;color:#ffffff;font-size:10px;font-weight:700;box-shadow:0 2px 6px rgba(11,31,58,0.35);">H</div>`,
          iconSize: [20, 20],
          iconAnchor: [10, 10],
        });
        const marker = L.marker([hub.latitude, hub.longitude], { icon });
        marker.bindPopup(
          `<div style="padding:10px 12px;min-width:200px;">
            <div style="font-size:11px;color:#0f766e;font-weight:600;">Supply Depot · ${hub.district}</div>
            <div style="font-weight:700;font-size:13px;color:#0b1f3a;margin-top:2px;">${hub.name}</div>
            <div style="font-size:12px;color:#475569;margin-top:4px;">Coordinator: ${hub.coordinatorName}</div>
          </div>`
        );
        marker.on('click', () => {
          setSelectedMarker({ type: 'hub', id: hub.id });
        });
        marker.addTo(group);
      });
    }

    if (showVolunteers && isAdmin) {
      liveSharingVolunteers.forEach((vol) => {
        const lat = vol.liveLatitude!;
        const lng = vol.liveLongitude!;
        const icon = L.divIcon({
          className: '',
          html: `<div style="width:18px;height:18px;border-radius:9999px;background:#0f766e;border:3px solid #99f6e4;box-shadow:0 0 0 3px rgba(15,118,110,0.3);"></div>`,
          iconSize: [18, 18],
          iconAnchor: [9, 9],
        });
        const marker = L.marker([lat, lng], { icon });
        marker.bindPopup(
          `<div style="padding:10px 12px;min-width:200px;">
            <div style="font-family:monospace;font-size:11px;color:#0f766e;font-weight:700;">LIVE UNIT · ${vol.callSign}</div>
            <div style="font-weight:700;font-size:13px;color:#0b1f3a;margin-top:2px;">${vol.fullName}</div>
            <div style="font-size:11px;color:#475569;margin-top:4px;">Active assignment sharing${
              vol.liveAccuracyMeters ? ` (±${Math.round(vol.liveAccuracyMeters)} m)` : ''
            }</div>
          </div>`
        );
        marker.on('click', () => {
          setSelectedMarker({ type: 'volunteer', id: vol.id });
        });
        marker.addTo(group);
      });
    }
  }, [
    visibleIncidents,
    liveSharingVolunteers,
    isAdmin,
    supplyHubs,
    reliefGaps,
    showIncidents,
    showVolunteers,
    showHubs,
    showGapZones,
    selectedIncidentId,
    setSelectedIncidentId,
  ]);

  // Focus Leaflet viewport on selected incident when navigated from dashboard or dossier
  useEffect(() => {
    if (!selectedIncidentId || !mapInstanceRef.current) return;
    const target = incidents.find((i) => i.id === selectedIncidentId);
    if (!target) return;
    setSelectedMarker({ type: 'incident', id: target.id });
    mapInstanceRef.current.flyTo([target.latitude, target.longitude], 14, { duration: 0.7 });
    const marker = incidentMarkersRef.current[target.id];
    if (marker) {
      marker.openPopup();
    }
  }, [selectedIncidentId, incidents]);

  const flyToRegion = (center: [number, number], zoom: number) => {
    mapInstanceRef.current?.flyTo(center, zoom, { duration: 0.8 });
  };

  const inspectedIncident =
    selectedMarker?.type === 'incident'
      ? incidents.find((i) => i.id === selectedMarker.id)
      : incidents.find((i) => i.id === selectedIncidentId) || null;
  const inspectedHub =
    selectedMarker?.type === 'hub'
      ? supplyHubs.find((h) => h.id === selectedMarker.id)
      : null;
  const inspectedVolunteer =
    selectedMarker?.type === 'volunteer'
      ? volunteers.find((v) => v.id === selectedMarker.id)
      : null;

  return (
    <WorkspaceShell
      primaryAction={{
        label: 'Report New Incident',
        onClick: () => navigate('incidents'),
      }}
    >
      <div className="space-y-5">
        {/* Top Map Toolbar */}
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-navy-900 mr-2">
              <Navigation className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
              Focus Region:
            </span>
            {REGION_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => flyToRegion(preset.center, preset.zoom)}
                className="px-2.5 py-1.5 text-xs font-medium bg-slate-100 hover:bg-navy-900 hover:text-white text-slate-700 rounded-md transition-colors whitespace-nowrap"
              >
                {preset.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-navy-900">
              <Layers className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
              Layers:
            </span>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={showIncidents}
                onChange={(e) => setShowIncidents(e.target.checked)}
                className="accent-teal-700"
              />
              <span>Incidents ({visibleIncidents.length})</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={showHubs}
                onChange={(e) => setShowHubs(e.target.checked)}
                className="accent-teal-700"
              />
              <span>Depots ({supplyHubs.length})</span>
            </label>
            {isAdmin && (
              <>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showVolunteers}
                    onChange={(e) => setShowVolunteers(e.target.checked)}
                    className="accent-teal-700"
                  />
                  <span>Live Units ({liveSharingVolunteers.length})</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showGapZones}
                    onChange={(e) => setShowGapZones(e.target.checked)}
                    className="accent-teal-700"
                  />
                  <span>Gap Zones</span>
                </label>
              </>
            )}
          </div>
        </div>

        {/* Admin & Responder Filters */}
        <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-wrap items-center gap-2.5 text-xs">
          <span className="inline-flex items-center gap-1 font-semibold text-navy-900 mr-1">
            <Filter className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
            Map Filters:
          </span>
          <select
            value={filterState}
            onChange={(e) => {
              setFilterState(e.target.value);
              setFilterDistrict('all');
            }}
            aria-label="Filter map by State"
            className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
          >
            <option value="all">All States / UTs</option>
            {uniqueStates.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <select
            value={filterDistrict}
            onChange={(e) => setFilterDistrict(e.target.value)}
            aria-label="Filter map by District"
            className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
          >
            <option value="all">All Districts</option>
            {uniqueDistricts.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
          <select
            value={filterCategory}
            onChange={(e) => setFilterCategory(e.target.value)}
            aria-label="Filter map by Category"
            className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
          >
            <option value="all">All Categories</option>
            <option value="flood_waterlogging">Flood & Waterlogging</option>
            <option value="medical_emergency">Medical Emergency</option>
            <option value="road_obstruction">Road Obstruction</option>
            <option value="power_outage">Power Outage</option>
            <option value="structural_damage">Structural Damage</option>
            <option value="supply_shortage">Supply Shortage</option>
          </select>
          <select
            value={filterSeverity}
            onChange={(e) => setFilterSeverity(e.target.value)}
            aria-label="Filter map by Priority"
            className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
          >
            <option value="all">All Priorities</option>
            <option value="critical">Critical</option>
            <option value="high">High</option>
            <option value="moderate">Moderate</option>
            <option value="low">Low</option>
          </select>
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            aria-label="Filter map by Status"
            className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
          >
            <option value="all">All Statuses</option>
            <option value="reported">Reported</option>
            <option value="triaged">Triaged</option>
            <option value="dispatched">Dispatched</option>
            <option value="in_progress">In Progress</option>
            <option value="resolved">Resolved</option>
          </select>
          {isAdmin && (
            <select
              value={filterAssignment}
              onChange={(e) =>
                setFilterAssignment(e.target.value as 'all' | 'assigned' | 'unassigned')
              }
              aria-label="Filter map by Assignment Status"
              className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
            >
              <option value="all">All Assignments</option>
              <option value="assigned">Assigned Units</option>
              <option value="unassigned">Unassigned Only</option>
            </select>
          )}
        </div>

        {/* Map Canvas + Spatial Inspector */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
            <div
              ref={mapContainerRef}
              className="w-full h-[360px] sm:h-[460px] lg:h-[560px] z-0"
              aria-label="Interactive Leaflet emergency incident map"
            />
            <div className="px-4 py-2.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
              <div className="flex flex-wrap items-center gap-4">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-red-600 inline-block" />
                  Critical Incident
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-600 inline-block" />
                  High Priority
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-teal-700 inline-block" />
                  Volunteer Unit
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3.5 h-3.5 rounded bg-navy-900 text-white text-[10px] font-bold inline-flex items-center justify-center">
                    H
                  </span>
                  Relief Depot
                </span>
              </div>
              <span className="font-mono text-xs text-slate-500">
                OpenStreetMap Spatial Layer
              </span>
            </div>
          </div>

          <aside className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
            <div>
              <h2 className="font-display text-base font-bold text-navy-950 pb-3 border-b border-slate-100">
                Spatial Inspector
              </h2>

              {inspectedHub ? (
                <div className="mt-4 space-y-4">
                  <div className="flex items-center gap-2 text-xs text-teal-700 font-semibold">
                    <Package className="w-4 h-4" aria-hidden="true" />
                    Supply Depot
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-navy-950">{inspectedHub.name}</h3>
                    <p className="text-xs text-slate-600 mt-1">{inspectedHub.address}</p>
                  </div>
                  <div className="divide-y divide-slate-100 text-xs">
                    {inspectedHub.items.map((item) => (
                      <div key={item.sku} className="py-2 flex items-center justify-between">
                        <span className="text-slate-700">{item.name}</span>
                        <span className="font-mono font-semibold text-navy-950 tabular-nums">
                          {item.quantityAvailable} {item.unit}
                        </span>
                      </div>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate('coordination')}
                    className="w-full py-2 text-xs font-semibold bg-navy-900 text-white rounded-lg hover:bg-navy-800"
                  >
                    {user?.role === 'admin' ? 'Allocate Depot Supplies' : 'Request Depot Supplies'}
                  </button>
                </div>
              ) : inspectedVolunteer ? (
                <div className="mt-4 space-y-4">
                  <div className="flex items-center gap-2 text-xs text-teal-700 font-semibold">
                    <Users className="w-4 h-4" aria-hidden="true" />
                    Field Responder · {inspectedVolunteer.callSign}
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-navy-950">
                      {inspectedVolunteer.fullName}
                    </h3>
                    <p className="text-xs text-slate-600 mt-1">
                      {inspectedVolunteer.roleTitle} · {inspectedVolunteer.district}
                    </p>
                  </div>
                  <div className="text-xs space-y-1.5 text-slate-700">
                    <p>Credential: {inspectedVolunteer.verifiedCredential}</p>
                    <p>Skills: {inspectedVolunteer.skills.join(', ')}</p>
                    <p>Languages: {inspectedVolunteer.languages.join(', ')}</p>
                    <p className="font-mono">Phone: {inspectedVolunteer.phone}</p>
                    {inspectedVolunteer.isSharingLocation && inspectedVolunteer.liveLatitude != null && (
                      <div className="mt-2 p-2.5 rounded-lg bg-teal-50 border border-teal-200 text-teal-950 space-y-1">
                        <p className="font-semibold flex items-center gap-1.5 text-teal-800">
                          <Radio className="w-3.5 h-3.5" aria-hidden="true" />
                          Active Live Location Stream
                        </p>
                        <p className="font-mono text-[11px]">
                          {inspectedVolunteer.liveLatitude.toFixed(5)},{' '}
                          {inspectedVolunteer.liveLongitude?.toFixed(5)}
                          {inspectedVolunteer.liveAccuracyMeters
                            ? ` (±${Math.round(inspectedVolunteer.liveAccuracyMeters)} m)`
                            : ''}
                        </p>
                        {inspectedVolunteer.liveLocationUpdatedAt && (
                          <p className="text-[11px] text-teal-800">
                            Last updated {formatTimeAgo(inspectedVolunteer.liveLocationUpdatedAt)}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate('coordination')}
                    className="w-full py-2 text-xs font-semibold bg-navy-900 text-white rounded-lg hover:bg-navy-800"
                  >
                    Open Volunteer Roster
                  </button>
                </div>
              ) : inspectedIncident ? (
                <div className="mt-4 space-y-4">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-semibold text-teal-700">
                      {inspectedIncident.referenceCode}
                    </span>
                    <SeverityText severity={inspectedIncident.severity} />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-navy-950">
                      {inspectedIncident.title}
                    </h3>
                    <p className="text-xs text-slate-500 mt-1">
                      {inspectedIncident.district} · {formatCategoryLabel(inspectedIncident.category)}
                    </p>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {inspectedIncident.description}
                  </p>
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-1">
                    <p className="text-slate-600">
                      <span className="font-semibold text-navy-900">Address:</span>{' '}
                      {inspectedIncident.address}
                    </p>
                    <p className="font-mono text-slate-600">
                      {inspectedIncident.latitude.toFixed(5)}, {inspectedIncident.longitude.toFixed(5)}
                      {inspectedIncident.locationAccuracyMeters
                        ? ` (±${Math.round(inspectedIncident.locationAccuracyMeters)} m)`
                        : ''}
                    </p>
                    {inspectedIncident.locationRestricted && (
                      <p className="text-amber-800">
                        Approximate neighborhood pin shown; exact street GPS is restricted to responders.
                      </p>
                    )}
                  </div>
                  <div className="flex items-center justify-between text-xs pt-2 border-t border-slate-100">
                    <StatusText status={inspectedIncident.status} />
                    <span className="font-mono text-slate-600 tabular-nums">
                      {inspectedIncident.affectedPeople} affected
                    </span>
                  </div>
                  <div className="flex flex-col gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedIncidentId(inspectedIncident.id);
                        navigate('incidents');
                      }}
                      className="w-full py-2 text-xs font-semibold bg-navy-900 text-white rounded-lg hover:bg-navy-800"
                    >
                      Open Full Incident Dossier
                    </button>
                    {!inspectedIncident.locationRestricted && !inspectedIncident.isApproximateLocation && (
                      <div className="grid grid-cols-2 gap-2">
                        <a
                          href={`https://www.google.com/maps/dir/?api=1&destination=${inspectedIncident.latitude},${inspectedIncident.longitude}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="py-2 px-2 text-xs font-semibold text-center bg-teal-700 text-white rounded-lg hover:bg-teal-800"
                        >
                          Google Maps Nav
                        </a>
                        <a
                          href={`https://www.openstreetmap.org/directions?to=${inspectedIncident.latitude},${inspectedIncident.longitude}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="py-2 px-2 text-xs font-semibold text-center bg-teal-50 text-teal-800 border border-teal-200 rounded-lg hover:bg-teal-100"
                        >
                          OSM Directions
                        </a>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <p className="text-xs text-slate-500 mt-4">
                  Click any marker on the Leaflet map to inspect incident, depot, or unit details.
                </p>
              )}
            </div>

            {/* Quick Pin List */}
            <div className="mt-6 pt-4 border-t border-slate-200">
              <p className="text-xs font-semibold text-navy-900 mb-2">
                Jump to Active Incident
              </p>
              <div className="space-y-1.5 max-h-40 overflow-y-auto">
                {visibleIncidents.length === 0 ? (
                  <p className="text-xs text-slate-500 py-2">
                    No active incident pins match your filters.
                  </p>
                ) : (
                  visibleIncidents.map((inc) => (
                    <button
                      key={inc.id}
                      type="button"
                      onClick={() => {
                        setSelectedIncidentId(inc.id);
                        setSelectedMarker({ type: 'incident', id: inc.id });
                        flyToRegion([inc.latitude, inc.longitude], 13);
                      }}
                      className="w-full text-left px-2.5 py-1.5 rounded hover:bg-slate-100 text-xs flex items-center justify-between gap-2"
                    >
                      <span className="truncate font-medium text-navy-900 flex items-center gap-1.5">
                        <MapPin className="w-3 h-3 text-teal-700 shrink-0" aria-hidden="true" />
                        {inc.district}: {inc.title}
                      </span>
                    </button>
                  ))
                )}
              </div>
            </div>
          </aside>
        </div>
      </div>
    </WorkspaceShell>
  );
};

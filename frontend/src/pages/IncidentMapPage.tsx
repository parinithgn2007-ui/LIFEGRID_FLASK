import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Layers, MapPin, Navigation, Package, Users } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { WorkspaceShell } from '../components/WorkspaceShell';
import { SeverityText, StatusText, formatCategoryLabel } from '../components/SharedUi';

const REGION_PRESETS: { label: string; center: [number, number]; zoom: number }[] = [
  { label: 'Karnataka Corridor', center: [12.65, 76.2], zoom: 8 },
  { label: 'Bengaluru Urban', center: [12.9716, 77.5946], zoom: 12 },
  { label: 'Kodagu', center: [12.4244, 75.7382], zoom: 11 },
  { label: 'Dakshina Kannada', center: [12.9141, 74.856], zoom: 11 },
  { label: 'All India Overview', center: [20.5937, 78.9629], zoom: 5 },
];

type SelectedMarker =
  | { type: 'incident'; id: string }
  | { type: 'hub'; id: string }
  | { type: 'volunteer'; id: string }
  | null;

export const IncidentMapPage: React.FC = () => {
  const {
    incidents,
    volunteers,
    supplyHubs,
    reliefGaps,
    selectedIncidentId,
    setSelectedIncidentId,
    navigate,
  } = useApp();

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  const [showIncidents, setShowIncidents] = useState(true);
  const [showVolunteers, setShowVolunteers] = useState(true);
  const [showHubs, setShowHubs] = useState(true);
  const [showGapZones, setShowGapZones] = useState(true);
  const [selectedMarker, setSelectedMarker] = useState<SelectedMarker>(
    selectedIncidentId ? { type: 'incident', id: selectedIncidentId } : null
  );

  // Initialize Leaflet map once
  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [12.65, 76.2],
      zoom: 8,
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
      incidents.forEach((inc) => {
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
          html: `<div style="width:18px;height:18px;border-radius:9999px;background:${bg};border:3px solid #ffffff;box-shadow:0 2px 6px rgba(11,31,58,0.35);"></div>`,
          iconSize: [18, 18],
          iconAnchor: [9, 9],
        });

        const marker = L.marker([inc.latitude, inc.longitude], { icon });
        marker.bindPopup(
          `<div style="padding:10px 12px;min-width:210px;">
            <div style="font-family:monospace;font-size:11px;color:#0f766e;font-weight:600;">${inc.referenceCode}</div>
            <div style="font-weight:700;font-size:13px;color:#0b1f3a;margin-top:2px;">${inc.title}</div>
            <div style="font-size:12px;color:#475569;margin-top:4px;">${inc.district} · ${inc.affectedPeople} affected</div>
          </div>`
        );
        marker.on('click', () => {
          setSelectedIncidentId(inc.id);
          setSelectedMarker({ type: 'incident', id: inc.id });
        });
        marker.addTo(group);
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

    if (showVolunteers) {
      volunteers.forEach((vol) => {
        const icon = L.divIcon({
          className: '',
          html: `<div style="width:16px;height:16px;border-radius:9999px;background:#0f766e;border:2px solid #ffffff;box-shadow:0 2px 5px rgba(11,31,58,0.3);"></div>`,
          iconSize: [16, 16],
          iconAnchor: [8, 8],
        });
        const marker = L.marker([vol.latitude, vol.longitude], { icon });
        marker.bindPopup(
          `<div style="padding:10px 12px;min-width:190px;">
            <div style="font-family:monospace;font-size:11px;color:#0f766e;font-weight:600;">${vol.callSign}</div>
            <div style="font-weight:700;font-size:13px;color:#0b1f3a;margin-top:2px;">${vol.fullName}</div>
            <div style="font-size:12px;color:#475569;margin-top:4px;">${vol.roleTitle}</div>
          </div>`
        );
        marker.on('click', () => {
          setSelectedMarker({ type: 'volunteer', id: vol.id });
        });
        marker.addTo(group);
      });
    }
  }, [
    incidents,
    volunteers,
    supplyHubs,
    reliefGaps,
    showIncidents,
    showVolunteers,
    showHubs,
    showGapZones,
    setSelectedIncidentId,
  ]);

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
              <span>Incidents ({incidents.length})</span>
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
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={showVolunteers}
                onChange={(e) => setShowVolunteers(e.target.checked)}
                className="accent-teal-700"
              />
              <span>Units ({volunteers.length})</span>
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
          </div>
        </div>

        {/* Map Canvas + Spatial Inspector */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
            <div
              ref={mapContainerRef}
              className="w-full h-[460px] lg:h-[580px] z-0"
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
                  <span className="w-3 h-3 rounded bg-navy-900 text-white text-[9px] font-bold inline-flex items-center justify-center">
                    H
                  </span>
                  Relief Depot
                </span>
              </div>
              <span className="font-mono text-[11px] text-slate-500">
                Leaflet Spatial Engine · OpenStreetMap Tiles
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
                    Allocate Depot Supplies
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
                  <div className="flex items-center justify-between text-xs pt-2 border-t border-slate-100">
                    <StatusText status={inspectedIncident.status} />
                    <span className="font-mono text-slate-600 tabular-nums">
                      {inspectedIncident.affectedPeople} affected
                    </span>
                  </div>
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
                {incidents.map((inc) => (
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
                ))}
              </div>
            </div>
          </aside>
        </div>
      </div>
    </WorkspaceShell>
  );
};

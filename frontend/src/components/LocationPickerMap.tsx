
import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Crosshair, Loader2, MapPin, RotateCcw, ShieldCheck } from 'lucide-react';
import { DISTRICT_COORDS } from '../data/districts';
import { lifegridFlaskApi } from '../services/lifegridApi';
import { ApiConfig, LocationSource, ReverseGeocodeResult } from '../types/lifegrid';

export interface SelectedLocationValue {
  latitude: number | null;
  longitude: number | null;
  gpsLatitude?: number | null;
  gpsLongitude?: number | null;
  accuracyMeters: number | null;
  source: LocationSource;
  capturedAt: string | null;
  confirmed: boolean;
}

interface LocationPickerMapProps {
  district: string;
  value: SelectedLocationValue;
  onChange: (next: SelectedLocationValue) => void;
  apiConfig?: ApiConfig;
  onAddressDetected?: (result: ReverseGeocodeResult) => void;
}

export const LocationPickerMap: React.FC<LocationPickerMapProps> = ({
  district,
  value,
  onChange,
  apiConfig,
  onAddressDetected,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const accuracyCircleRef = useRef<L.Circle | null>(null);

  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const valueRef = useRef(value);
  valueRef.current = value;

  const onAddressDetectedRef = useRef(onAddressDetected);
  onAddressDetectedRef.current = onAddressDetected;

  const [locating, setLocating] = useState(false);
  const [geocoding, setGeocoding] = useState(false);
  const [geoWarning, setGeoWarning] = useState<string | null>(null);
  const [detectedAddress, setDetectedAddress] = useState<ReverseGeocodeResult | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [gpsNotice, setGpsNotice] = useState<string | null>(null);

  const [manualLat, setManualLat] = useState(
    value.latitude !== null ? value.latitude.toFixed(6) : ''
  );
  const [manualLng, setManualLng] = useState(
    value.longitude !== null ? value.longitude.toFixed(6) : ''
  );
  const [manualError, setManualError] = useState<string | null>(null);

  const centroid = DISTRICT_COORDS[district] || {
    lat: 20.5937,
    lng: 78.9629,
  };

  // Reverse-geocode the selected incident pin.
  const triggerReverseGeocode = async (lat: number, lng: number) => {
    if (!apiConfig || apiConfig.mode !== 'live_flask') {
      return;
    }

    setGeocoding(true);
    setGeoWarning(null);

    try {
      const geo = await lifegridFlaskApi.location.reverseGeocode(
        apiConfig,
        lat,
        lng
      );

      setDetectedAddress(geo);

      if (geo.source === 'unavailable') {
        setGeoWarning(
          geo.warning ||
            'Automatic address lookup is temporarily unavailable. Enter State / District / Town manually.'
        );
      } else {
        onAddressDetectedRef.current?.(geo);
      }
    } catch {
      setGeoWarning(
        'Could not reach address lookup service. Your coordinates are saved; please confirm State and District manually.'
      );
    } finally {
      setGeocoding(false);
    }
  };

  const triggerReverseGeocodeRef = useRef(triggerReverseGeocode);
  triggerReverseGeocodeRef.current = triggerReverseGeocode;

  // Keep coordinate inputs synchronized with the selected pin.
  useEffect(() => {
    setManualLat(
      value.latitude !== null ? value.latitude.toFixed(6) : ''
    );
    setManualLng(
      value.longitude !== null ? value.longitude.toFixed(6) : ''
    );
  }, [value.latitude, value.longitude]);

  // Initialize the Leaflet map once.
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const initialLat = value.latitude ?? centroid.lat;
    const initialLng = value.longitude ?? centroid.lng;

    const map = L.map(containerRef.current, {
      center: [initialLat, initialLng],
      zoom: value.latitude !== null ? 15 : DISTRICT_COORDS[district] ? 11 : 5,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    // Clicking the map changes the final incident pin.
    // Original GPS coordinates and accuracy are preserved.
    map.on('click', (evt: L.LeafletMouseEvent) => {
      setGpsError(null);
      setManualError(null);
      setGpsNotice(
        'Location confirmation pin placed on map. Drag pin to fine-tune.'
      );

      const lat = Number(evt.latlng.lat.toFixed(6));
      const lng = Number(evt.latlng.lng.toFixed(6));

      const current = valueRef.current;

      onChangeRef.current({
        latitude: lat,
        longitude: lng,
        gpsLatitude: current.gpsLatitude ?? null,
        gpsLongitude: current.gpsLongitude ?? null,
        accuracyMeters: current.accuracyMeters,
        source: 'map_pin',
        capturedAt: current.capturedAt || new Date().toISOString(),
        confirmed: false,
      });

      void triggerReverseGeocodeRef.current(lat, lng);
    });

    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
      accuracyCircleRef.current = null;
    };

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-center when the district changes if no exact pin exists.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (value.latitude === null || value.longitude === null) {
      map.setView(
        [centroid.lat, centroid.lng],
        DISTRICT_COORDS[district] ? 11 : 5
      );
    }
  }, [
    centroid.lat,
    centroid.lng,
    district,
    value.latitude,
    value.longitude,
  ]);

  // Synchronize the selected pin and original GPS accuracy circle.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (markerRef.current) {
      markerRef.current.remove();
      markerRef.current = null;
    }

    if (accuracyCircleRef.current) {
      accuracyCircleRef.current.remove();
      accuracyCircleRef.current = null;
    }

    if (value.latitude === null || value.longitude === null) {
      return;
    }

    const latlng: L.LatLngExpression = [
      value.latitude,
      value.longitude,
    ];

    const markerIcon = L.divIcon({
      className: '',
      html: `<div style="width:22px;height:22px;border-radius:9999px;background:#0f766e;border:3px solid #ffffff;box-shadow:0 2px 8px rgba(11,31,58,0.45);display:flex;align-items:center;justify-content:center;"><div style="width:6px;height:6px;border-radius:9999px;background:#ffffff;"></div></div>`,
      iconSize: [22, 22],
      iconAnchor: [11, 11],
    });

    const marker = L.marker(latlng, {
      icon: markerIcon,
      draggable: true,
    }).addTo(map);

    marker.bindPopup(
      `<div style="font-size:12px;padding:4px 6px;">
        <strong>Confirmed Incident Pin</strong><br/>
        <span style="font-family:monospace;">${value.latitude.toFixed(5)}, ${value.longitude.toFixed(5)}</span><br/>
        <span style="color:#475569;">Drag marker to adjust exact spot</span>
      </div>`
    );

    // Dragging changes the final pin, not the original GPS reading.
    marker.on('dragend', () => {
      const pos = marker.getLatLng();

      setGpsError(null);
      setManualError(null);
      setGpsNotice('Pin adjusted manually on map.');

      const lat = Number(pos.lat.toFixed(6));
      const lng = Number(pos.lng.toFixed(6));

      const current = valueRef.current;

      onChangeRef.current({
        latitude: lat,
        longitude: lng,
        gpsLatitude: current.gpsLatitude ?? null,
        gpsLongitude: current.gpsLongitude ?? null,
        accuracyMeters: current.accuracyMeters,
        source: 'map_pin',
        capturedAt: current.capturedAt || new Date().toISOString(),
        confirmed: true,
      });

      void triggerReverseGeocodeRef.current(lat, lng);
    });

    markerRef.current = marker;

    // GPS accuracy belongs to the original GPS position,
    // not the manually adjusted incident pin.
    const gpsAccuracyCenter =
      value.gpsLatitude != null && value.gpsLongitude != null
        ? ([value.gpsLatitude, value.gpsLongitude] as L.LatLngExpression)
        : null;

    if (
      gpsAccuracyCenter &&
      value.accuracyMeters != null &&
      value.accuracyMeters > 0
    ) {
      accuracyCircleRef.current = L.circle(gpsAccuracyCenter, {
        radius: Math.min(value.accuracyMeters, 2500),
        color: '#0f766e',
        weight: 1.5,
        fillColor: '#0d9488',
        fillOpacity: 0.14,
      }).addTo(map);
    }

    map.flyTo(
      latlng,
      value.source === 'gps' ? 16 : Math.max(map.getZoom(), 14),
      {
        duration: 0.6,
      }
    );
  }, [
    value.latitude,
    value.longitude,
    value.gpsLatitude,
    value.gpsLongitude,
    value.accuracyMeters,
    value.source,
  ]);

  // Request the device's current GPS location.
  const handleRequestGps = () => {
    setGpsError(null);
    setManualError(null);
    setGpsNotice(null);

    if (
      typeof navigator === 'undefined' ||
      !navigator.geolocation
    ) {
      setGpsError(
        'Browser geolocation is unavailable on this device. Click the map or enter coordinates manually below.'
      );
      return;
    }

    setLocating(true);

    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocating(false);

        const lat = Number(position.coords.latitude.toFixed(6));
        const lng = Number(position.coords.longitude.toFixed(6));

        const acc = Number.isFinite(position.coords.accuracy)
          ? Math.round(position.coords.accuracy)
          : null;

        onChange({
          latitude: lat,
          longitude: lng,
          gpsLatitude: lat,
          gpsLongitude: lng,
          accuracyMeters: acc,
          source: 'gps',
          capturedAt: new Date().toISOString(),
          confirmed: true,
        });

        setGpsNotice(
          acc !== null
            ? `GPS location captured (~${acc} m accuracy). Drag the marker to refine if needed.`
            : 'GPS location captured. Drag the marker to refine if needed.'
        );

        void triggerReverseGeocode(lat, lng);
      },
      (err) => {
        setLocating(false);

        if (err.code === err.PERMISSION_DENIED) {
          setGpsError(
            'Location permission was denied. You can still click on the map, enter latitude/longitude manually, or submit using your selected district.'
          );
        } else if (err.code === err.TIMEOUT) {
          setGpsError(
            'GPS lookup timed out. Retry GPS, click directly on the map, or enter coordinates manually.'
          );
        } else {
          setGpsError(
            'Unable to determine GPS position. Click on the map or enter coordinates manually.'
          );
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 12000,
        maximumAge: 0,
      }
    );
  };

  // Apply manually entered coordinates.
  const handleApplyManualCoords = () => {
    setManualError(null);
    setGpsError(null);

    const lat = Number(manualLat.trim());
    const lng = Number(manualLng.trim());

    if (
      !manualLat.trim() ||
      !manualLng.trim() ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < -90 ||
      lat > 90 ||
      lng < -180 ||
      lng > 180
    ) {
      setManualError(
        'Enter valid coordinates: latitude (-90 to 90) and longitude (-180 to 180).'
      );
      return;
    }

    const roundedLat = Number(lat.toFixed(6));
    const roundedLng = Number(lng.toFixed(6));

    const current = valueRef.current;

    onChange({
      latitude: roundedLat,
      longitude: roundedLng,
      gpsLatitude: current.gpsLatitude ?? null,
      gpsLongitude: current.gpsLongitude ?? null,
      accuracyMeters: current.accuracyMeters,
      source: 'manual',
      capturedAt: current.capturedAt || new Date().toISOString(),
      confirmed: true,
    });

    setGpsNotice('Manual coordinates applied and pinned on map.');

    void triggerReverseGeocode(roundedLat, roundedLng);
  };

  // Clear the selected pin and its associated GPS information.
  const handleClearExactPin = () => {
    setGpsError(null);
    setManualError(null);
    setDetectedAddress(null);
    setGeoWarning(null);

    setGpsNotice(
      'Exact pin cleared. We recommend clicking "Use My Current Location" or placing a pin on the map before submitting.'
    );

    onChange({
      latitude: null,
      longitude: null,
      gpsLatitude: null,
      gpsLongitude: null,
      accuracyMeters: null,
      source: 'district_centroid',
      capturedAt: null,
      confirmed: true,
    });
  };

  const hasOriginalGps =
    value.gpsLatitude != null &&
    value.gpsLongitude != null;

  return (
    <div className="border border-slate-200 rounded-xl p-4 bg-slate-50/70 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <p className="text-xs font-semibold text-navy-950 flex items-center gap-1.5">
            <MapPin
              className="w-3.5 h-3.5 text-teal-700"
              aria-hidden="true"
            />
            Step 1: Automatic GPS & Map Confirmation
          </p>

          <p className="text-xs text-slate-500 mt-0.5">
            Click &ldquo;Use My Current Location&rdquo; to detect your coordinates and auto-fill State, District, City/Village, and Postal Code anywhere in India, or tap the map to drop/drag a pin.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={locating}
            onClick={handleRequestGps}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-teal-700 text-white rounded-lg hover:bg-teal-800 disabled:opacity-60 whitespace-nowrap"
          >
            <Crosshair
              className={`w-3.5 h-3.5 ${locating ? 'animate-pulse' : ''}`}
              aria-hidden="true"
            />
            {locating ? 'Capturing GPS...' : 'Use My Current Location'}
          </button>

          {value.latitude !== null && (
            <button
              type="button"
              onClick={handleClearExactPin}
              className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-medium bg-white border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-100 whitespace-nowrap"
            >
              <RotateCcw
                className="w-3 h-3"
                aria-hidden="true"
              />
              Clear Pin
            </button>
          )}
        </div>
      </div>

      {gpsError && (
        <div
          role="alert"
          className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2"
        >
          {gpsError}
        </div>
      )}

      {gpsNotice && !gpsError && (
        <div className="text-xs text-teal-900 bg-teal-50 border border-teal-200 rounded-lg px-3 py-2">
          {gpsNotice}
        </div>
      )}

      {geocoding && (
        <div className="text-xs text-slate-600 bg-white border border-slate-200 rounded-lg px-3 py-2 flex items-center gap-2">
          <Loader2
            className="w-3.5 h-3.5 animate-spin text-teal-700"
            aria-hidden="true"
          />
          Reverse-geocoding coordinates via OpenStreetMap Nominatim...
        </div>
      )}

      {detectedAddress && detectedAddress.formattedAddress && (
        <div className="text-xs text-navy-900 bg-white border border-slate-200 rounded-lg px-3 py-2.5 space-y-1">
          <p className="font-semibold text-teal-800">
            Detected Address ({detectedAddress.source})
          </p>

          <p className="text-slate-700">
            {detectedAddress.formattedAddress}
          </p>

          <p className="text-[11px] text-slate-500">
            {[
              detectedAddress.street,
              detectedAddress.ward || detectedAddress.locality,
              detectedAddress.village ||
                detectedAddress.town ||
                detectedAddress.city ||
                detectedAddress.cityOrTown,
              detectedAddress.district,
              detectedAddress.state,
              detectedAddress.postcode,
              detectedAddress.country,
            ]
              .filter(Boolean)
              .join(' • ')}
          </p>
        </div>
      )}

      {geoWarning && (
        <div className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
          {geoWarning}
        </div>
      )}

      <div className="rounded-lg overflow-hidden border border-slate-200 bg-white">
        <div
          ref={containerRef}
          className="w-full h-56 z-0"
          aria-label="Interactive incident location confirmation map"
        />

        <div className="px-3 py-2 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
          <span className="font-mono">
            {value.latitude !== null && value.longitude !== null
              ? `Pin: ${value.latitude.toFixed(5)}, ${value.longitude.toFixed(5)}`
              : 'No exact pin selected yet — tap "Use My Current Location" or click on the map'}
          </span>

          <span className="inline-flex items-center gap-1 text-slate-600">
            <ShieldCheck
              className="w-3.5 h-3.5 text-teal-700"
              aria-hidden="true"
            />

            {value.latitude !== null ? (
              hasOriginalGps && value.accuracyMeters != null ? (
                `Pin: ${value.source.replace('_', ' ')} • GPS accuracy: ±${value.accuracyMeters} m (original GPS fix)`
              ) : (
                `Pin source: ${value.source.replace('_', ' ')}`
              )
            ) : (
              'Approximate region only if submitted without pin'
            )}
          </span>
        </div>
      </div>

      {/* Manual Coordinate Fallback */}
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
        <div className="sm:col-span-4">
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Latitude (Optional)
          </label>

          <input
            type="number"
            step="any"
            value={manualLat}
            onChange={(e) => setManualLat(e.target.value)}
            placeholder={String(centroid.lat)}
            className="w-full px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-lg bg-white"
          />
        </div>

        <div className="sm:col-span-4">
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Longitude (Optional)
          </label>

          <input
            type="number"
            step="any"
            value={manualLng}
            onChange={(e) => setManualLng(e.target.value)}
            placeholder={String(centroid.lng)}
            className="w-full px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-lg bg-white"
          />
        </div>

        <div className="sm:col-span-4">
          <button
            type="button"
            onClick={handleApplyManualCoords}
            className="w-full px-3 py-1.5 text-xs font-semibold bg-white border border-slate-300 text-navy-900 rounded-lg hover:bg-slate-100"
          >
            Set Manual Pin
          </button>
        </div>
      </div>

      {manualError && (
        <p className="text-xs text-red-700">{manualError}</p>
      )}

      {value.latitude !== null && value.longitude !== null && (
        <label className="flex items-start gap-2 pt-1 text-xs text-navy-900 cursor-pointer">
          <input
            type="checkbox"
            checked={value.confirmed}
            onChange={(e) =>
              onChange({
                ...value,
                confirmed: e.target.checked,
              })
            }
            className="mt-0.5 accent-teal-700"
          />

          <span>
            I confirm the placed marker accurately represents the incident location
            {value.capturedAt
              ? ` (captured ${new Date(value.capturedAt).toLocaleTimeString()})`
              : ''}
            .
          </span>
        </label>
      )}

      <p className="text-[11px] text-slate-500">
        Privacy notice: Location is captured only when you request it or place a pin. Exact street coordinates are shared only with authorized responders and administrators.
      </p>
    </div>
  );
};

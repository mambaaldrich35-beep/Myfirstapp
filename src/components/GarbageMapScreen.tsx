import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useApiIsLoaded,
  useApiLoadingStatus,
  APILoadingStatus,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  LocateFixed,
  MapPin,
  Navigation,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useAutocompleteSuggestions } from '../hooks/useAutocompleteSuggestions';
import type { GarbageReport, Municipality } from '../types';

interface GarbageMapScreenProps {
  municipalities: Municipality[];
  reports: GarbageReport[];
  onReportAtLocation: (lat: number, lng: number) => void;
}

type MarkerKind = 'illegal' | 'reported' | 'cleaned' | 'pending_collection';

function classifyMarker(report: GarbageReport): MarkerKind {
  if (report.status === 'Resolved') return 'cleaned';
  if (report.category === 'Illegal Dumping') return 'illegal';
  if (report.status === 'Pending' || report.status === 'Approved') return 'pending_collection';
  return 'reported';
}

const MARKER_META: Record<
  MarkerKind,
  {
    label: string;
    color: string;
    borderColor: string;
    bg: string;
    icon: React.FC<{ className?: string }>;
  }
> = {
  illegal: {
    label: 'Illegal Dumping',
    color: '#DC2626',
    borderColor: '#991B1B',
    bg: 'bg-[#DC2626]',
    icon: AlertTriangle,
  },
  reported: {
    label: 'Reported Garbage',
    color: '#2563EB',
    borderColor: '#1E40AF',
    bg: 'bg-[#2563EB]',
    icon: Trash2,
  },
  cleaned: {
    label: 'Cleaned Area',
    color: '#15803D',
    borderColor: '#064E3B',
    bg: 'bg-[#15803D]',
    icon: CheckCircle2,
  },
  pending_collection: {
    label: 'Pending Collection',
    color: '#D97706',
    borderColor: '#92400E',
    bg: 'bg-[#D97706]',
    icon: Clock,
  },
};

const ORIENTAL_MINDORO_CENTER = { lat: 13.05, lng: 121.30 };
const ORIENTAL_MINDORO_BIAS = {
  north: 13.58,
  south: 12.15,
  east: 121.65,
  west: 120.78,
};

interface ReportMarkerProps {
  report: GarbageReport;
  isSelected: boolean;
  onSelect: (report: GarbageReport) => void;
  onClose: () => void;
}

const ReportMarker: React.FC<ReportMarkerProps> = ({ report, isSelected, onSelect, onClose }) => {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const kind = classifyMarker(report);
  const meta = MARKER_META[kind];

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: report.lat, lng: report.lng }}
        title={`${report.category} — ${report.municipality_name}`}
        onClick={() => onSelect(report)}
      >
        <Pin
          background={meta.color}
          borderColor={meta.borderColor}
          glyphColor="#FFFFFF"
          scale={isSelected ? 1.25 : 1.0}
        />
      </AdvancedMarker>

      {isSelected && marker && (
        <InfoWindow anchor={marker} maxWidth={260} onCloseClick={onClose}>
          <div className="p-1 space-y-1 text-xs text-[#1F2937]">
            <p className="font-mono text-[10px] text-[#64748B]">{report.tracking_code}</p>
            <p className="font-bold text-sm text-[#064E3B]">{report.category}</p>
            <p className="text-[#64748B]">
              {report.barangay_name}, {report.municipality_name}
            </p>
            <p className="font-semibold text-[#15803D]">Status: {report.status}</p>
          </div>
        </InfoWindow>
      )}
    </>
  );
};

interface MapCameraControllerProps {
  targetCenter: { lat: number; lng: number } | null;
  targetZoom: number | null;
}

const MapCameraController: React.FC<MapCameraControllerProps> = ({ targetCenter, targetZoom }) => {
  const map = useMap('ecohub-mindoro-map');

  useEffect(() => {
    if (!map || !targetCenter) return;
    map.panTo(targetCenter);
    if (targetZoom !== null) {
      map.setZoom(targetZoom);
    }
  }, [map, targetCenter, targetZoom]);

  return null;
};

export const GarbageMapScreen: React.FC<GarbageMapScreenProps> = ({
  municipalities,
  reports,
  onReportAtLocation,
}) => {
  const isLoaded = useApiIsLoaded();
  const apiStatus = useApiLoadingStatus();
  const placesLib = useMapsLibrary('places');

  const [search, setSearch] = useState('');
  const [filterKind, setFilterKind] = useState<'all' | MarkerKind>('all');
  const [selectedMunicipalityId, setSelectedMunicipalityId] = useState<string>('all');
  const [selectedReport, setSelectedReport] = useState<GarbageReport | null>(reports[0] || null);
  const [mapTypeId, setMapTypeId] = useState<'roadmap' | 'hybrid' | 'terrain'>('roadmap');
  const [cameraTarget, setCameraTarget] = useState<{ center: { lat: number; lng: number }; zoom: number } | null>(null);
  const [userGpsPin, setUserGpsPin] = useState<{ lat: number; lng: number; label: string } | null>(null);
  const [droppedPin, setDroppedPin] = useState<{ lat: number; lng: number } | null>(null);

  const { suggestions, resetSession } = useAutocompleteSuggestions(search, {
    locationBias: ORIENTAL_MINDORO_BIAS,
    includedRegionCodes: ['PH'],
    language: 'en',
    region: 'PH',
  });

  const filteredReports = useMemo(() => {
    return reports.filter((r) => {
      const kind = classifyMarker(r);
      if (filterKind !== 'all' && kind !== filterKind) return false;
      if (selectedMunicipalityId !== 'all' && String(r.municipality_id) !== selectedMunicipalityId) return false;
      return true;
    });
  }, [reports, filterKind, selectedMunicipalityId]);

  const handleSelectPlacePrediction = useCallback(
    async (suggestion: google.maps.places.AutocompleteSuggestion) => {
      if (!placesLib || !suggestion.placePrediction) return;
      const place = suggestion.placePrediction.toPlace();
      try {
        await place.fetchFields({
          fields: ['displayName', 'formattedAddress', 'location'],
        });
        if (place.location) {
          const lat = place.location.lat();
          const lng = place.location.lng();
          setCameraTarget({ center: { lat, lng }, zoom: 14 });
          setDroppedPin({ lat, lng });
        }
        setSearch(place.displayName || suggestion.placePrediction.text.text);
        resetSession();
      } catch (err) {
        console.error('Place detail fetch halted:', err);
      }
    },
    [placesLib, resetSession]
  );

  const handleMunicipalityJump = (muniIdStr: string) => {
    setSelectedMunicipalityId(muniIdStr);
    if (muniIdStr === 'all') {
      setCameraTarget({ center: ORIENTAL_MINDORO_CENTER, zoom: 9.5 });
      return;
    }
    const found = municipalities.find((m) => String(m.id) === muniIdStr);
    if (found) {
      setCameraTarget({ center: { lat: found.lat, lng: found.lng }, zoom: 13 });
    }
  };

  const handleLocateMe = () => {
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const { latitude, longitude } = pos.coords;
          const inMindoro = latitude >= 12.1 && latitude <= 13.65 && longitude >= 120.7 && longitude <= 121.75;
          const target = inMindoro
            ? { lat: latitude, lng: longitude, label: 'Your Current GPS Position' }
            : { lat: 13.4117, lng: 121.1803, label: 'Calapan City, Oriental Mindoro' };
          setUserGpsPin(target);
          setCameraTarget({ center: { lat: target.lat, lng: target.lng }, zoom: 14 });
        },
        () => {
          const fallback = { lat: 13.4117, lng: 121.1803, label: 'Calapan City, Oriental Mindoro' };
          setUserGpsPin(fallback);
          setCameraTarget({ center: { lat: fallback.lat, lng: fallback.lng }, zoom: 13 });
        },
        { timeout: 6000 }
      );
    } else {
      const fallback = { lat: 13.4117, lng: 121.1803, label: 'Calapan City, Oriental Mindoro' };
      setUserGpsPin(fallback);
      setCameraTarget({ center: { lat: fallback.lat, lng: fallback.lng }, zoom: 13 });
    }
  };

  const handleSelectReport = (rep: GarbageReport) => {
    setSelectedReport(rep);
    setCameraTarget({ center: { lat: rep.lat, lng: rep.lng }, zoom: 14 });
  };

  const hasApiKey = Boolean(import.meta.env.VITE_GOOGLE_MAPS_API_KEY);

  return (
    <div className="space-y-4 pb-8">
      {/* Header & Search */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold text-[#1F2937]">Oriental Mindoro Waste Map</h1>
          <p className="text-xs text-[#64748B]">
            Live Google Maps view of Calapan City &amp; 14 Oriental Mindoro municipalities
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Google Places Search */}
          <div className="relative flex-1 sm:w-64 min-w-[210px]">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search place or barangay in Mindoro..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-emerald-950/15 bg-white text-sm min-h-[44px]"
            />
            {suggestions.length > 0 && (
              <ul className="absolute left-0 right-0 top-full mt-1 z-30 bg-white rounded-2xl border border-slate-200 shadow-lg max-h-56 overflow-y-auto divide-y divide-slate-100">
                {suggestions.map((s) => {
                  const pred = s.placePrediction;
                  if (!pred) return null;
                  return (
                    <li key={pred.placeId || pred.text.text}>
                      <button
                        type="button"
                        onClick={() => void handleSelectPlacePrediction(s)}
                        className="w-full px-3.5 py-2.5 text-left text-xs text-[#1F2937] hover:bg-[#F0FDF4] flex items-center gap-2"
                      >
                        <MapPin className="w-3.5 h-3.5 text-[#15803D] shrink-0" />
                        <span className="truncate">{pred.text.text}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <select
            value={selectedMunicipalityId}
            onChange={(e) => handleMunicipalityJump(e.target.value)}
            aria-label="Filter by municipality"
            className="px-3 py-2 rounded-xl border border-emerald-950/15 bg-white text-xs font-medium min-h-[44px]"
          >
            <option value="all">All Oriental Mindoro (15)</option>
            {municipalities.map((m) => (
              <option key={m.id} value={String(m.id)}>
                {m.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleLocateMe}
            aria-label="Current GPS Location"
            className="min-w-[44px] min-h-[44px] px-3.5 rounded-xl bg-[#15803D] hover:bg-[#064E3B] text-white inline-flex items-center gap-1.5 text-xs font-semibold shrink-0"
          >
            <LocateFixed className="w-4 h-4" />
            <span className="hidden sm:inline">My GPS</span>
          </button>
        </div>
      </div>

      {/* Filter Legend & Map Type Row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setFilterKind('all')}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 min-h-[40px] border transition-colors ${
              filterKind === 'all'
                ? 'bg-[#064E3B] text-white border-[#064E3B]'
                : 'bg-white text-[#1F2937] border-emerald-950/10 hover:bg-[#F0FDF4]'
            }`}
          >
            All ({reports.length})
          </button>
          {(Object.keys(MARKER_META) as MarkerKind[]).map((kind) => {
            const meta = MARKER_META[kind];
            const Icon = meta.icon;
            const count = reports.filter((r) => classifyMarker(r) === kind).length;
            return (
              <button
                key={kind}
                type="button"
                onClick={() => setFilterKind(kind)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 min-h-[40px] border transition-colors ${
                  filterKind === kind
                    ? 'bg-[#1F2937] text-white border-[#1F2937]'
                    : 'bg-white text-[#1F2937] border-emerald-950/10 hover:bg-[#F0FDF4]'
                }`}
              >
                <span className={`w-2.5 h-2.5 rounded-full ${meta.bg}`} />
                <Icon className="w-3.5 h-3.5" />
                <span>
                  {meta.label} ({count})
                </span>
              </button>
            );
          })}
        </div>

        {/* Map Layer Switcher */}
        <div className="flex items-center gap-1 p-1 bg-white rounded-xl border border-emerald-950/10 shrink-0">
          {(['roadmap', 'hybrid', 'terrain'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setMapTypeId(mode)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize min-h-[36px] transition-colors ${
                mapTypeId === mode ? 'bg-[#15803D] text-white' : 'text-[#64748B] hover:text-[#1F2937]'
              }`}
            >
              {mode}
            </button>
          ))}
        </div>
      </div>

      {/* Map + Details Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-8 relative rounded-3xl border border-emerald-950/15 bg-slate-100 overflow-hidden h-[460px] sm:h-[560px]">
          {!hasApiKey ? (
            <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-[#F0FDF4]">
              <MapPin className="w-10 h-10 text-[#15803D] mb-2" />
              <p className="font-display font-bold text-[#1F2937]">Google Maps API Key Required</p>
              <p className="text-xs text-[#64748B] mt-1 max-w-sm">
                Please configure <code className="font-mono">VITE_GOOGLE_MAPS_API_KEY</code> in Secrets to display the live Oriental Mindoro map.
              </p>
            </div>
          ) : apiStatus === APILoadingStatus.FAILED || apiStatus === APILoadingStatus.AUTH_FAILURE ? (
            <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-red-50">
              <AlertTriangle className="w-10 h-10 text-[#DC2626] mb-2" />
              <p className="font-display font-bold text-[#1F2937]">Unable to Load Google Maps</p>
              <p className="text-xs text-[#64748B] mt-1 max-w-sm">
                Please check your network connection or Google Maps API key restrictions.
              </p>
            </div>
          ) : (
            <>
              {!isLoaded && (
                <div className="absolute inset-0 z-10 flex items-center justify-center bg-[#F0FDF4]/85 text-xs font-medium text-[#064E3B]">
                  Loading Google Map of Oriental Mindoro...
                </div>
              )}
              <GoogleMap
                id="ecohub-mindoro-map"
                mapId="DEMO_MAP_ID"
                defaultCenter={ORIENTAL_MINDORO_CENTER}
                defaultZoom={9.5}
                mapTypeId={mapTypeId}
                gestureHandling="greedy"
                streetViewControl={false}
                mapTypeControl={false}
                fullscreenControl={true}
                internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                onClick={(ev) => {
                  const latLng = ev.detail.latLng;
                  if (latLng) {
                    setDroppedPin({ lat: latLng.lat, lng: latLng.lng });
                  }
                }}
                style={{ width: '100%', height: '100%' }}
              >
                <MapCameraController
                  targetCenter={cameraTarget?.center || null}
                  targetZoom={cameraTarget?.zoom ?? null}
                />

                {/* Garbage Report Markers */}
                {filteredReports.map((rep) => (
                  <ReportMarker
                    key={rep.id}
                    report={rep}
                    isSelected={selectedReport?.id === rep.id}
                    onSelect={handleSelectReport}
                    onClose={() => setSelectedReport(null)}
                  />
                ))}

                {/* Current GPS Position Marker */}
                {userGpsPin && (
                  <AdvancedMarker
                    position={{ lat: userGpsPin.lat, lng: userGpsPin.lng }}
                    title={userGpsPin.label}
                  >
                    <div className="w-5 h-5 rounded-full bg-[#064E3B] border-2 border-white shadow-md flex items-center justify-center">
                      <div className="w-2 h-2 rounded-full bg-[#22C55E]" />
                    </div>
                  </AdvancedMarker>
                )}

                {/* User Dropped Pin for Reporting */}
                {droppedPin && (
                  <AdvancedMarker position={droppedPin} title="Selected Location">
                    <Pin background="#064E3B" borderColor="#FFFFFF" glyphColor="#22C55E" />
                  </AdvancedMarker>
                )}
              </GoogleMap>

              {/* Dropped Pin Action Bar */}
              {droppedPin && (
                <div className="absolute bottom-3 left-3 right-3 sm:right-auto z-20 bg-white/95 backdrop-blur-md rounded-2xl border border-emerald-950/15 p-3 shadow-lg flex items-center justify-between gap-3">
                  <div className="text-xs">
                    <p className="font-semibold text-[#1F2937]">Pinned Location</p>
                    <p className="font-mono text-[11px] text-[#64748B] tabular-nums">
                      {droppedPin.lat.toFixed(5)}°N, {droppedPin.lng.toFixed(5)}°E
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onReportAtLocation(droppedPin.lat, droppedPin.lng)}
                      className="px-3 py-2 rounded-xl bg-[#15803D] text-white text-xs font-semibold min-h-[38px]"
                    >
                      Report Here
                    </button>
                    <button
                      type="button"
                      onClick={() => setDroppedPin(null)}
                      aria-label="Clear pin"
                      className="p-2 text-[#64748B] hover:text-[#1F2937]"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Selected Marker Detail Panel & Visible Pins List */}
        <div className="lg:col-span-4 space-y-4">
          {selectedReport ? (
            <div className="bg-white rounded-3xl border border-emerald-950/10 p-5 space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-mono text-xs text-[#64748B]">{selectedReport.tracking_code}</p>
                  <h2 className="font-display text-lg font-bold text-[#1F2937]">{selectedReport.category}</h2>
                  <p className="text-xs text-[#64748B] mt-0.5">
                    {selectedReport.barangay_name}, {selectedReport.municipality_name}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedReport(null)}
                  className="p-2 text-[#64748B] hover:text-[#1F2937]"
                  aria-label="Close details"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {selectedReport.image_url && (
                <img
                  src={selectedReport.image_url}
                  alt={selectedReport.category}
                  referrerPolicy="no-referrer"
                  className="w-full h-40 object-cover rounded-2xl"
                />
              )}

              <div className="space-y-2 text-xs">
                <div className="flex justify-between py-1.5 border-b border-slate-100">
                  <span className="text-[#64748B]">Marker Type</span>
                  <span className="font-semibold text-[#1F2937]">
                    {MARKER_META[classifyMarker(selectedReport)].label}
                  </span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-slate-100">
                  <span className="text-[#64748B]">Report Status</span>
                  <span className="font-semibold text-[#15803D]">{selectedReport.status}</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-slate-100">
                  <span className="text-[#64748B]">Coordinates</span>
                  <span className="font-mono tabular-nums text-[#1F2937]">
                    {selectedReport.lat.toFixed(4)}°N, {selectedReport.lng.toFixed(4)}°E
                  </span>
                </div>
              </div>

              <p className="text-xs text-[#1F2937] leading-relaxed">{selectedReport.description}</p>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onReportAtLocation(selectedReport.lat, selectedReport.lng)}
                  className="py-2.5 px-3 rounded-xl bg-[#15803D] hover:bg-[#064E3B] text-white text-xs font-semibold min-h-[44px] flex items-center justify-center gap-1.5"
                >
                  <MapPin className="w-3.5 h-3.5" />
                  <span>Report Nearby</span>
                </button>
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${selectedReport.lat},${selectedReport.lng}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="py-2.5 px-3 rounded-xl bg-[#DCFCE7] hover:bg-emerald-200/70 text-[#064E3B] text-xs font-semibold min-h-[44px] flex items-center justify-center gap-1.5"
                >
                  <Navigation className="w-3.5 h-3.5" />
                  <span>Directions</span>
                </a>
              </div>
            </div>
          ) : (
            <div className="bg-white rounded-3xl border border-emerald-950/10 p-6 text-center text-sm text-[#64748B]">
              Tap any pin on the Google Map to view report details, or click anywhere on the map to drop a new pin.
            </div>
          )}

          {/* Visible Pins List */}
          <div className="bg-white rounded-3xl border border-emerald-950/10 p-4">
            <h3 className="font-display text-sm font-bold text-[#1F2937] mb-2">
              Visible Pins ({filteredReports.length})
            </h3>
            <div className="max-h-60 overflow-y-auto divide-y divide-slate-100">
              {filteredReports.map((rep) => {
                const meta = MARKER_META[classifyMarker(rep)];
                return (
                  <button
                    key={rep.id}
                    type="button"
                    onClick={() => handleSelectReport(rep)}
                    className={`w-full py-2.5 px-2 text-left flex items-center justify-between gap-2 rounded-xl hover:bg-[#F0FDF4] ${
                      selectedReport?.id === rep.id ? 'bg-[#DCFCE7]/50' : ''
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#1F2937] truncate">
                        {rep.location_label || rep.barangay_name}
                      </p>
                      <p className="text-[11px] text-[#64748B] truncate">
                        {rep.municipality_name} · {rep.category}
                      </p>
                    </div>
                    <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${meta.bg}`} />
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

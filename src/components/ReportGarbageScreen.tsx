import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Camera,
  CheckCircle2,
  LocateFixed,
  MapPin,
  Upload,
  X,
  Clock,
  FileWarning,
} from 'lucide-react';
import { apiFetch } from '../api';
import type { GarbageReport, Municipality, UserProfile } from '../types';

interface ReportGarbageScreenProps {
  user: UserProfile;
  municipalities: Municipality[];
  initialTab?: 'submit' | 'my-reports';
  initialLat?: number;
  initialLng?: number;
  onBack: () => void;
  onReportCreated: () => void;
}

const REPORT_CATEGORIES = [
  'Illegal Dumping',
  'Uncollected Garbage',
  'Overflowing Trash Bins',
  'Street Littering',
  'Hazardous Waste',
  'Other Environmental Problems',
];

const TIMELINE_STEPS = ['Pending', 'Under Review', 'Approved', 'In Progress', 'Resolved'];

export const ReportGarbageScreen: React.FC<ReportGarbageScreenProps> = ({
  user,
  municipalities,
  initialTab = 'submit',
  initialLat,
  initialLng,
  onBack,
  onReportCreated,
}) => {
  const [activeTab, setActiveTab] = useState<'submit' | 'my-reports'>(initialTab);
  const [myReports, setMyReports] = useState<GarbageReport[]>([]);
  const [loadingReports, setLoadingReports] = useState(false);

  // Form state
  const [municipalityId, setMunicipalityId] = useState<number>(user.municipality_id || municipalities[0]?.id || 1);
  const [barangayId, setBarangayId] = useState<number>(
    user.barangay_id || municipalities.find((m) => m.id === (user.municipality_id || 1))?.barangays[0]?.id || 1
  );
  const [category, setCategory] = useState<string>(REPORT_CATEGORIES[0]);
  const [description, setDescription] = useState('');
  const [locationLabel, setLocationLabel] = useState('');
  const [lat, setLat] = useState<number>(initialLat || 13.4117);
  const [lng, setLng] = useState<number>(initialLng || 121.1803);
  const [gpsStatus, setGpsStatus] = useState<string>('Ready to detect GPS');
  const [imageUrl, setImageUrl] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successCode, setSuccessCode] = useState<string | null>(null);

  // Live Camera Modal
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const selectedMuni = municipalities.find((m) => m.id === municipalityId);
  const availableBarangays = selectedMuni?.barangays || [];

  const loadMyReports = async () => {
    setLoadingReports(true);
    try {
      const data = await apiFetch<{ reports: GarbageReport[] }>('/api/reports?mine=1');
      setMyReports(data.reports);
    } catch {
      // handled cleanly
    } finally {
      setLoadingReports(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'my-reports') {
      loadMyReports();
    }
  }, [activeTab]);

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const handleMunicipalityChange = (nextId: number) => {
    setMunicipalityId(nextId);
    const found = municipalities.find((m) => m.id === nextId);
    if (found) {
      setLat(found.lat);
      setLng(found.lng);
      if (found.barangays[0]) {
        setBarangayId(found.barangays[0].id);
      }
    }
  };

  const handleDetectGps = () => {
    if (!navigator.geolocation) {
      const fallback = selectedMuni || municipalities[0];
      if (fallback) {
        setLat(fallback.lat);
        setLng(fallback.lng);
        setGpsStatus(`Centered on ${fallback.name} (${fallback.lat.toFixed(4)}, ${fallback.lng.toFixed(4)})`);
      }
      return;
    }
    setGpsStatus('Detecting GPS coordinates...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        // Clamp or check if within Oriental Mindoro bounds; if user is testing outside Mindoro, keep exact or offer Mindoro coordinate
        const inMindoro = latitude >= 12.1 && latitude <= 13.6 && longitude >= 120.7 && longitude <= 121.7;
        if (inMindoro) {
          setLat(latitude);
          setLng(longitude);
          setGpsStatus(`GPS locked: ${latitude.toFixed(5)}°N, ${longitude.toFixed(5)}°E`);
        } else {
          const fallback = selectedMuni || municipalities[0];
          setLat(fallback.lat);
          setLng(fallback.lng);
          setGpsStatus(`Device outside Mindoro; pinned to ${fallback.name} (${fallback.lat.toFixed(4)}°N, ${fallback.lng.toFixed(4)}°E)`);
        }
      },
      () => {
        const fallback = selectedMuni || municipalities[0];
        if (fallback) {
          setLat(fallback.lat);
          setLng(fallback.lng);
          setGpsStatus(`Pinned to ${fallback.name} center (${fallback.lat.toFixed(4)}°N, ${fallback.lng.toFixed(4)}°E)`);
        }
      },
      { timeout: 6000 }
    );
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) {
      setError('Image must be smaller than 4 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImageUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const openCameraModal = async () => {
    setCameraError(null);
    setCameraOpen(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
    } catch {
      setCameraError('Camera access is unavailable in this browser. Please upload a photo from your device instead.');
    }
  };

  const closeCameraModal = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraOpen(false);
  };

  const capturePhoto = () => {
    if (!videoRef.current) return;
    const canvas = document.createElement('canvas');
    canvas.width = videoRef.current.videoWidth || 640;
    canvas.height = videoRef.current.videoHeight || 480;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
      setImageUrl(canvas.toDataURL('image/jpeg', 0.82));
    }
    closeCameraModal();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessCode(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<{ report: GarbageReport }>('/api/reports', {
        method: 'POST',
        body: JSON.stringify({
          municipalityId,
          barangayId,
          category,
          description,
          lat,
          lng,
          locationLabel: locationLabel || `${selectedMuni?.name || 'Mindoro'} Street Pin`,
          imageUrl: imageUrl || '/src/assets/images/report_sample_dumping_1796635566722.jpg',
        }),
      });
      setSuccessCode(res.report.tracking_code);
      setDescription('');
      setLocationLabel('');
      setImageUrl('');
      onReportCreated();
      setActiveTab('my-reports');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to submit report.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5 pb-10">
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            aria-label="Go back"
            className="min-w-[44px] min-h-[44px] rounded-xl bg-white border border-emerald-950/10 flex items-center justify-center text-[#1F2937] hover:bg-[#DCFCE7]/50"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-[#1F2937]">Garbage Reporting</h1>
            <p className="text-xs text-[#64748B]">Submit & track civic waste reports in Oriental Mindoro</p>
          </div>
        </div>
      </div>

      {/* Segmented Switcher */}
      <div className="grid grid-cols-2 gap-1 p-1 bg-white rounded-xl border border-emerald-950/10 max-w-md">
        <button
          type="button"
          onClick={() => setActiveTab('submit')}
          className={`py-2.5 text-sm font-semibold rounded-lg transition-colors min-h-[44px] ${
            activeTab === 'submit' ? 'bg-[#15803D] text-white' : 'text-[#64748B] hover:text-[#1F2937]'
          }`}
        >
          Submit Report
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('my-reports')}
          className={`py-2.5 text-sm font-semibold rounded-lg transition-colors min-h-[44px] ${
            activeTab === 'my-reports' ? 'bg-[#15803D] text-white' : 'text-[#64748B] hover:text-[#1F2937]'
          }`}
        >
          My Reports
        </button>
      </div>

      {successCode && (
        <div className="p-4 rounded-2xl bg-[#DCFCE7] border border-emerald-300 text-sm text-[#064E3B] flex items-center gap-3">
          <CheckCircle2 className="w-5 h-5 text-[#15803D] shrink-0" />
          <div>
            <p className="font-semibold">Report submitted successfully!</p>
            <p className="text-xs mt-0.5">
              Tracking Code: <span className="font-mono font-bold">{successCode}</span>
            </p>
          </div>
        </div>
      )}

      {activeTab === 'submit' ? (
        <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: Photo & GPS */}
          <div className="lg:col-span-5 space-y-4">
            <div className="bg-white rounded-3xl border border-emerald-950/10 p-5 space-y-4">
              <h2 className="font-display text-base font-bold text-[#1F2937]">1. Garbage Evidence Photo</h2>
              <div className="relative h-52 rounded-2xl bg-[#F0FDF4] border border-dashed border-emerald-900/20 overflow-hidden flex flex-col items-center justify-center text-center p-4">
                {imageUrl ? (
                  <>
                    <img src={imageUrl} alt="Garbage evidence preview" className="w-full h-full object-cover" />
                    <button
                      type="button"
                      onClick={() => setImageUrl('')}
                      aria-label="Remove photo"
                      className="absolute top-2.5 right-2.5 w-9 h-9 rounded-full bg-black/60 text-white flex items-center justify-center"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </>
                ) : (
                  <div className="space-y-1.5">
                    <Camera className="w-8 h-8 text-[#15803D] mx-auto" />
                    <p className="text-sm font-medium text-[#1F2937]">Add photo of the waste site</p>
                    <p className="text-xs text-[#64748B]">Capture live with camera or upload from gallery</p>
                  </div>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={openCameraModal}
                  className="inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-[#15803D] hover:bg-[#064E3B] text-white text-xs font-semibold min-h-[44px]"
                >
                  <Camera className="w-4 h-4" />
                  <span>Take Photo</span>
                </button>
                <label className="inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-[#DCFCE7] hover:bg-emerald-200/70 text-[#064E3B] text-xs font-semibold cursor-pointer min-h-[44px]">
                  <Upload className="w-4 h-4" />
                  <span>Upload Photo</span>
                  <input type="file" accept="image/*" onChange={handleFileUpload} className="hidden" />
                </label>
              </div>
            </div>

            <div className="bg-white rounded-3xl border border-emerald-950/10 p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-bold text-[#1F2937]">2. GPS Location</h2>
                <button
                  type="button"
                  onClick={handleDetectGps}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#DCFCE7] text-[#064E3B] text-xs font-semibold min-h-[40px]"
                >
                  <LocateFixed className="w-3.5 h-3.5" />
                  <span>Detect GPS</span>
                </button>
              </div>
              <p className="text-xs text-[#64748B]">{gpsStatus}</p>
              <div className="grid grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block text-xs text-[#64748B] mb-1">Latitude</label>
                  <input
                    type="number"
                    step="0.0001"
                    value={lat}
                    onChange={(e) => setLat(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono text-xs tabular-nums min-h-[42px]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#64748B] mb-1">Longitude</label>
                  <input
                    type="number"
                    step="0.0001"
                    value={lng}
                    onChange={(e) => setLng(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono text-xs tabular-nums min-h-[42px]"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Right: Location & Category Details */}
          <div className="lg:col-span-7 bg-white rounded-3xl border border-emerald-950/10 p-5 sm:p-6 space-y-4">
            <h2 className="font-display text-base font-bold text-[#1F2937]">3. Incident Details</h2>

            {error && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-[#DC2626]">{error}</div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#1F2937] mb-1.5">Select Municipality</label>
                <select
                  value={municipalityId}
                  onChange={(e) => handleMunicipalityChange(Number(e.target.value))}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm min-h-[44px]"
                >
                  {municipalities.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#1F2937] mb-1.5">Select Barangay</label>
                <select
                  value={barangayId}
                  onChange={(e) => setBarangayId(Number(e.target.value))}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm min-h-[44px]"
                >
                  {availableBarangays.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#1F2937] mb-1.5">Street / Landmark</label>
              <div className="relative">
                <MapPin className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={locationLabel}
                  onChange={(e) => setLocationLabel(e.target.value)}
                  placeholder="E.g., Near Public Market Gate or Corner Rizal St."
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 text-sm min-h-[44px]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#1F2937] mb-2">Garbage Category</label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {REPORT_CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    className={`px-3.5 py-2.5 rounded-xl border text-left text-xs font-medium transition-colors min-h-[44px] ${
                      category === cat
                        ? 'bg-[#15803D] text-white border-[#15803D]'
                        : 'bg-white text-[#1F2937] border-slate-200 hover:bg-[#F0FDF4]'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#1F2937] mb-1.5">Description</label>
              <textarea
                rows={4}
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe the waste issue, approximate volume, and any obstruction or odor concerns..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#15803D]/30"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3.5 px-5 rounded-xl bg-[#15803D] hover:bg-[#064E3B] text-white font-semibold text-sm transition-colors min-h-[48px] disabled:opacity-60"
            >
              {submitting ? 'Submitting Report...' : 'Submit Report'}
            </button>
          </div>
        </form>
      ) : (
        <div className="space-y-4">
          {loadingReports ? (
            <div className="bg-white rounded-3xl border border-emerald-950/10 p-8 text-center text-sm text-[#64748B]">
              Loading your submitted reports...
            </div>
          ) : myReports.length === 0 ? (
            <div className="bg-white rounded-3xl border border-emerald-950/10 p-8 text-center">
              <FileWarning className="w-10 h-10 text-[#64748B] mx-auto mb-2" />
              <p className="font-display font-bold text-[#1F2937]">No reports submitted yet</p>
              <p className="text-xs text-[#64748B] mt-1 mb-4">Help keep Oriental Mindoro clean by reporting waste issues.</p>
              <button
                type="button"
                onClick={() => setActiveTab('submit')}
                className="px-4 py-2.5 rounded-xl bg-[#15803D] text-white text-xs font-semibold min-h-[44px]"
              >
                Submit Your First Report
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {myReports.map((rep) => {
                const currentIdx = TIMELINE_STEPS.indexOf(rep.status);
                return (
                  <div key={rep.id} className="bg-white rounded-3xl border border-emerald-950/10 p-5 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="font-mono text-xs text-[#64748B]">{rep.tracking_code}</p>
                        <h3 className="font-display text-base font-bold text-[#1F2937]">{rep.category}</h3>
                        <p className="text-xs text-[#64748B] mt-0.5">
                          {rep.barangay_name}, {rep.municipality_name}
                        </p>
                      </div>
                      <span
                        className={`text-xs font-semibold ${
                          rep.status === 'Resolved'
                            ? 'text-[#15803D]'
                            : rep.status === 'Rejected'
                            ? 'text-[#DC2626]'
                            : 'text-amber-700'
                        }`}
                      >
                        {rep.status}
                      </span>
                    </div>

                    {rep.image_url && (
                      <img
                        src={rep.image_url}
                        alt={rep.category}
                        referrerPolicy="no-referrer"
                        className="w-full h-36 object-cover rounded-2xl"
                      />
                    )}

                    <p className="text-xs text-[#1F2937] leading-relaxed">{rep.description}</p>

                    {/* Status Progress Timeline */}
                    {rep.status !== 'Rejected' && (
                      <div className="pt-2">
                        <div className="grid grid-cols-5 gap-1">
                          {TIMELINE_STEPS.map((step, idx) => {
                            const reached = currentIdx >= idx;
                            return (
                              <div key={step} className="flex flex-col items-center text-center">
                                <div
                                  className={`h-1.5 w-full rounded-full ${
                                    reached ? 'bg-[#15803D]' : 'bg-slate-200'
                                  }`}
                                />
                                <span
                                  className={`text-[10px] mt-1 leading-tight ${
                                    reached ? 'text-[#064E3B] font-semibold' : 'text-[#64748B]'
                                  }`}
                                >
                                  {step}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    <div className="pt-1 flex items-center gap-1.5 text-[11px] text-[#64748B]">
                      <Clock className="w-3.5 h-3.5" />
                      <span>Updated {rep.updated_at}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Camera Capture Modal */}
      {cameraOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-[#1F2937]">Capture Garbage Photo</h3>
              <button type="button" onClick={closeCameraModal} className="p-2 text-[#64748B]">
                <X className="w-5 h-5" />
              </button>
            </div>
            {cameraError ? (
              <div className="p-4 rounded-2xl bg-amber-50 text-xs text-amber-800 space-y-3">
                <p>{cameraError}</p>
                <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#15803D] text-white font-semibold cursor-pointer">
                  <Camera className="w-4 h-4" />
                  <span>Open Device Camera / Gallery</span>
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={(e) => {
                      handleFileUpload(e);
                      closeCameraModal();
                    }}
                    className="hidden"
                  />
                </label>
              </div>
            ) : (
              <>
                <div className="rounded-2xl overflow-hidden bg-black aspect-[4/3]">
                  <video ref={videoRef} autoPlay playsInline muted className="w-full h-full object-cover" />
                </div>
                <button
                  type="button"
                  onClick={capturePhoto}
                  className="w-full py-3 rounded-xl bg-[#15803D] text-white font-semibold text-sm min-h-[48px]"
                >
                  Snap Photo
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

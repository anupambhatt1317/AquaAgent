import React, { useState, useRef } from 'react';
import {
  Camera,
  Upload,
  CheckCircle2,
  AlertTriangle,
  ShieldAlert,
  Eye,
  Info,
  Check,
  X,
  FileImage,
  History,
  Loader2,
} from 'lucide-react';

export default function DefectDetectionPanel({
  detections = [],
  onRefresh,
  api,
  t,
  lowBandwidth = false,
}) {
  const [selectedFile, setSelectedFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [activeResult, setActiveResult] = useState(detections[0] || null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [verifyingId, setVerifyingId] = useState(null);
  const fileInputRef = useRef(null);

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) {
      setErrorMsg('Image exceeds 8 MB limit. Please upload a smaller pipeline image.');
      return;
    }
    setErrorMsg('');
    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const handleAnalyzeUpload = async () => {
    if (!selectedFile) return;
    setIsAnalyzing(true);
    setErrorMsg('');
    try {
      const res = await api.analyzeDefectImage(selectedFile);
      setActiveResult(res.detection);
      if (onRefresh) await onRefresh();
    } catch (err) {
      setErrorMsg(err.message || 'Failed to analyze uploaded image.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleRunSample = async (kind) => {
    setIsAnalyzing(true);
    setErrorMsg('');
    try {
      const res = await api.analyzeSampleDefect(kind);
      setActiveResult(res.detection);
      setSelectedFile(null);
      setPreviewUrl(null);
      if (onRefresh) await onRefresh();
    } catch (err) {
      setErrorMsg(err.message || 'Failed to run sample image inspection.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleVerify = async (defectId, status) => {
    setVerifyingId(defectId);
    try {
      await api.verifyDefect(defectId, status, `Operator marked ${status}`);
      if (activeResult?.id === defectId) {
        setActiveResult((prev) => ({ ...prev, operator_verified: status }));
      }
      if (onRefresh) await onRefresh();
    } catch (err) {
      setErrorMsg(err.message || 'Failed to update verification status.');
    } finally {
      setVerifyingId(null);
    }
  };

  const currentDisplay = activeResult || detections[0] || null;
  const displayImageSrc = previewUrl && isAnalyzing ? previewUrl : currentDisplay?.thumbnail_b64 || previewUrl;

  const getBoxColor = (defectType) => {
    switch (defectType) {
      case 'SURFACE_CRACK':
        return { stroke: '#ef4444', bg: 'rgba(239,68,68,0.16)', text: '#b91c1c', badge: 'bg-red-600' };
      case 'CORROSION_RUST':
        return { stroke: '#f59e0b', bg: 'rgba(245,158,11,0.16)', text: '#b45309', badge: 'bg-amber-600' };
      default:
        return { stroke: '#0ea5e9', bg: 'rgba(14,165,233,0.16)', text: '#0369a1', badge: 'bg-sky-600' };
    }
  };

  const getDefectLabel = (code) => {
    switch (code) {
      case 'SURFACE_CRACK':
        return 'Surface Crack / Fracture';
      case 'CORROSION_RUST':
        return 'External Rust / Corrosion';
      case 'MOISTURE_SEEPAGE':
        return 'Moisture / Seepage Stain';
      case 'NONE':
        return 'No Visible Defect';
      default:
        return code;
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Honest Model Disclosure */}
      <div className="bg-white rounded-2xl border border-[#DCE8ED] shadow-sm p-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#063B5C] text-cyan-300 flex items-center justify-center shrink-0">
              <Camera className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-[#063B5C]">{t.defects.title}</h2>
              <p className="text-xs text-slate-500 mt-0.5">{t.defects.subtitle}</p>
            </div>
          </div>

          <div className="px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900 flex items-center gap-2 max-w-xl">
            <Info className="w-4 h-4 text-amber-600 shrink-0" />
            <span>{t.defects.transparency}</span>
          </div>
        </div>

        {/* Upload & Sample Action Row */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 mt-5">
          {/* Left: Upload & Controls */}
          <div className="lg:col-span-5 space-y-4">
            <div
              onClick={() => fileInputRef.current?.click()}
              className="border-2 border-dashed border-[#00A8C6]/50 hover:border-[#00A8C6] bg-[#F4F9FB] hover:bg-cyan-50/40 rounded-2xl p-6 text-center cursor-pointer transition"
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/bmp"
                capture="environment"
                onChange={handleFileChange}
                className="hidden"
              />
              <div className="w-11 h-11 rounded-full bg-cyan-100 text-[#00A8C6] mx-auto flex items-center justify-center mb-2">
                <Upload className="w-5 h-5" />
              </div>
              <p className="text-sm font-bold text-[#063B5C]">{t.defects.uploadBtn}</p>
              <p className="text-xs text-slate-500 mt-1">
                JPEG, PNG, WEBP (max 8 MB) • EXIF/GPS metadata automatically stripped
              </p>
              {selectedFile && (
                <div className="mt-3 inline-flex items-center gap-2 px-3 py-1 rounded-lg bg-white border border-slate-200 text-xs font-mono text-slate-700">
                  <FileImage className="w-3.5 h-3.5 text-[#00A8C6]" />
                  <span>{selectedFile.name}</span>
                </div>
              )}
            </div>

            <button
              onClick={handleAnalyzeUpload}
              disabled={!selectedFile || isAnalyzing}
              className={`w-full py-2.5 px-4 rounded-xl text-sm font-bold flex items-center justify-center gap-2 transition shadow-sm ${
                !selectedFile || isAnalyzing
                  ? 'bg-slate-200 text-slate-400 cursor-not-allowed'
                  : 'bg-[#063B5C] hover:bg-[#00A8C6] text-white'
              }`}
            >
              {isAnalyzing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Eye className="w-4 h-4" />}
              <span>{isAnalyzing ? 'Analyzing Pixels...' : t.defects.analyzeBtn}</span>
            </button>

            {/* Quick Sample Test Images */}
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
              <span className="text-xs font-bold text-slate-700 block">{t.defects.samplesTitle}</span>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <button
                  onClick={() => handleRunSample('crack')}
                  disabled={isAnalyzing}
                  className="px-2.5 py-2 rounded-lg bg-red-50 hover:bg-red-100 border border-red-200 text-red-800 text-xs font-semibold transition"
                >
                  {t.defects.sampleCrack}
                </button>
                <button
                  onClick={() => handleRunSample('corrosion')}
                  disabled={isAnalyzing}
                  className="px-2.5 py-2 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 text-xs font-semibold transition"
                >
                  {t.defects.sampleRust}
                </button>
                <button
                  onClick={() => handleRunSample('healthy')}
                  disabled={isAnalyzing}
                  className="px-2.5 py-2 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-xs font-semibold transition"
                >
                  {t.defects.sampleHealthy}
                </button>
              </div>
            </div>

            {errorMsg && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
                {errorMsg}
              </div>
            )}
          </div>

          {/* Right: Visual Bounding Box Result Viewer */}
          <div className="lg:col-span-7">
            {currentDisplay ? (
              <div className="rounded-2xl border border-[#DCE8ED] bg-[#F8FBFC] overflow-hidden">
                <div className="px-4 py-3 bg-[#063B5C] text-white flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {currentDisplay.status === 'DEFECT_DETECTED' ? (
                      <ShieldAlert className="w-4 h-4 text-red-400" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    )}
                    <span className="text-xs font-bold font-mono">{currentDisplay.filename}</span>
                    <span className="text-[11px] text-cyan-200 font-mono">({currentDisplay.timestamp})</span>
                  </div>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                      currentDisplay.status === 'DEFECT_DETECTED'
                        ? 'bg-red-500/20 text-red-200 border border-red-400/40'
                        : 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/40'
                    }`}
                  >
                    {getDefectLabel(currentDisplay.primary_defect)} • {Math.round((currentDisplay.confidence || 0) * 100)}% {t.defects.confidence}
                  </span>
                </div>

                {/* Image + SVG Bounding Box Overlay */}
                <div className="relative w-full bg-slate-900 flex items-center justify-center max-h-[340px] overflow-hidden">
                  {displayImageSrc ? (
                    <div className="relative inline-block w-full">
                      <img
                        src={displayImageSrc}
                        alt={currentDisplay.filename}
                        className="w-full max-h-[340px] object-contain mx-auto block"
                      />
                      {!lowBandwidth && currentDisplay.bounding_boxes?.length > 0 && (
                        <svg
                          viewBox="0 0 100 100"
                          preserveAspectRatio="none"
                          className="absolute inset-0 w-full h-full pointer-events-none"
                        >
                          {currentDisplay.bounding_boxes.map((box, idx) => {
                            const colors = getBoxColor(box.defect_type);
                            const labelText = `${box.defect_type.replace('_', ' ')} ${Math.round(box.confidence * 100)}%`;
                            const labelY = box.y > 7 ? box.y - 5.5 : box.y + 1;
                            return (
                              <g key={idx}>
                                <rect
                                  x={box.x}
                                  y={box.y}
                                  width={box.width}
                                  height={box.height}
                                  fill={colors.bg}
                                  stroke={colors.stroke}
                                  strokeWidth="0.9"
                                  strokeDasharray="2 1"
                                />
                                <rect
                                  x={box.x}
                                  y={labelY}
                                  width={Math.min(48, Math.max(24, labelText.length * 1.45))}
                                  height="5"
                                  rx="1"
                                  fill={colors.stroke}
                                />
                                <text
                                  x={box.x + 1.2}
                                  y={labelY + 3.6}
                                  fill="#ffffff"
                                  fontSize="3"
                                  fontWeight="700"
                                  fontFamily="monospace"
                                >
                                  {labelText}
                                </text>
                              </g>
                            );
                          })}
                        </svg>
                      )}
                    </div>
                  ) : (
                    <div className="py-16 text-xs text-slate-400">Image preview unavailable in compact mode</div>
                  )}
                </div>

                {/* Result Details + Metrics + Operator Verification */}
                <div className="p-4 space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="text-[11px] font-bold text-slate-400 uppercase block">Analysis Finding</span>
                      <p className="text-slate-800 font-semibold mt-0.5">{currentDisplay.summary}</p>
                    </div>
                    <span className="px-2 py-1 rounded bg-slate-200/70 text-slate-700 font-mono text-[10px]">
                      {currentDisplay.analysis_mode}
                    </span>
                  </div>

                  <div className="p-3 rounded-xl bg-white border border-slate-200">
                    <span className="text-[11px] font-bold text-[#063B5C] block">Recommended Inspection Action</span>
                    <p className="text-slate-700 mt-0.5">{currentDisplay.recommended_action}</p>
                  </div>

                  {/* Detected Regions Chips */}
                  {currentDisplay.bounding_boxes?.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {currentDisplay.bounding_boxes.map((box, i) => {
                        const colors = getBoxColor(box.defect_type);
                        return (
                          <span
                            key={i}
                            className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 font-mono text-[11px] flex items-center gap-1.5"
                          >
                            <span className={`w-2 h-2 rounded-full ${colors.badge}`}></span>
                            <span className="font-bold">{box.defect_type}</span>
                            <span className="text-slate-500">{Math.round(box.confidence * 100)}%</span>
                            <span className="text-slate-400">[{box.x}%, {box.y}%]</span>
                          </span>
                        );
                      })}
                    </div>
                  )}

                  {/* Pixel Evidence */}
                  {currentDisplay.metrics && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 font-mono text-[11px]">
                      <div className="p-2 rounded-lg bg-white border border-slate-200">
                        <span className="text-slate-400 block text-[10px]">Edge/Crack Px</span>
                        <strong>{currentDisplay.metrics.crack_pixel_pct ?? 0}%</strong>
                      </div>
                      <div className="p-2 rounded-lg bg-white border border-slate-200">
                        <span className="text-slate-400 block text-[10px]">Rust Hue Px</span>
                        <strong>{currentDisplay.metrics.rust_coverage_pct ?? 0}%</strong>
                      </div>
                      <div className="p-2 rounded-lg bg-white border border-slate-200">
                        <span className="text-slate-400 block text-[10px]">Moisture Px</span>
                        <strong>{currentDisplay.metrics.moisture_patch_pct ?? 0}%</strong>
                      </div>
                      <div className="p-2 rounded-lg bg-white border border-slate-200">
                        <span className="text-slate-400 block text-[10px]">EXIF Privacy</span>
                        <strong className="text-emerald-700">Stripped</strong>
                      </div>
                    </div>
                  )}

                  {/* Human Verification Row */}
                  {currentDisplay.id && (
                    <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-mono text-slate-500">
                        Human Verification:{' '}
                        <strong
                          className={
                            currentDisplay.operator_verified === 'CONFIRMED'
                              ? 'text-emerald-700'
                              : currentDisplay.operator_verified === 'DISMISSED'
                                ? 'text-slate-500'
                                : 'text-amber-700'
                          }
                        >
                          {currentDisplay.operator_verified || 'PENDING'}
                        </strong>
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => handleVerify(currentDisplay.id, 'CONFIRMED')}
                          disabled={verifyingId === currentDisplay.id}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] flex items-center gap-1 transition"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>{t.defects.confirmBtn}</span>
                        </button>
                        <button
                          onClick={() => handleVerify(currentDisplay.id, 'DISMISSED')}
                          disabled={verifyingId === currentDisplay.id}
                          className="px-3 py-1.5 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold text-[11px] flex items-center gap-1 transition"
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>{t.defects.dismissBtn}</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="h-full min-h-[280px] rounded-2xl border border-dashed border-slate-300 bg-slate-50 flex flex-col items-center justify-center p-6 text-center">
                <Camera className="w-8 h-8 text-slate-400 mb-2" />
                <p className="text-xs text-slate-500 max-w-sm">{t.defects.noDefects}</p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* SQLite Detection History */}
      <div className="bg-white rounded-2xl border border-[#DCE8ED] shadow-sm p-5">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-[#00A8C6]" />
            <h3 className="text-sm font-bold text-[#063B5C]">{t.defects.historyTitle}</h3>
          </div>
          <span className="text-xs font-mono text-slate-500">{detections.length} Records</span>
        </div>

        {detections.length === 0 ? (
          <p className="text-xs text-slate-400 text-center py-6">{t.defects.noDefects}</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {detections.map((item) => (
              <button
                key={item.id}
                onClick={() => {
                  setActiveResult(item);
                  setPreviewUrl(null);
                }}
                className={`text-left p-3 rounded-xl border transition flex items-start gap-3 ${
                  currentDisplay?.id === item.id
                    ? 'border-[#00A8C6] bg-cyan-50/40 ring-1 ring-[#00A8C6]/40'
                    : 'border-slate-200 hover:border-slate-300 bg-slate-50/60'
                }`}
              >
                {!lowBandwidth && item.thumbnail_b64 ? (
                  <img
                    src={item.thumbnail_b64}
                    alt={item.filename}
                    className="w-16 h-12 rounded-lg object-cover bg-slate-200 shrink-0 border border-slate-200"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-lg bg-slate-200 flex items-center justify-center shrink-0">
                    <FileImage className="w-5 h-5 text-slate-500" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-bold text-[#063B5C] truncate">{item.filename}</span>
                    <span className="text-[10px] font-mono text-slate-400 shrink-0">{item.timestamp}</span>
                  </div>
                  <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                        item.status === 'DEFECT_DETECTED'
                          ? 'bg-red-100 text-red-700'
                          : 'bg-emerald-100 text-emerald-700'
                      }`}
                    >
                      {item.primary_defect}
                    </span>
                    <span className="text-[10px] font-mono text-slate-500">
                      {Math.round((item.confidence || 0) * 100)}%
                    </span>
                    <span className="text-[10px] font-mono text-slate-400">• {item.operator_verified}</span>
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

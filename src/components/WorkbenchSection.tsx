import React, { useRef, useState } from 'react';
import {
  RotateCcw,
  Upload,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  Cpu,
} from 'lucide-react';
import {
  PredictionResult,
  RandomForestModel,
  RawReading,
} from '../ml/randomForest';

export interface TelemetryPoint {
  tick: number;
  timeLabel: string;
  reading: RawReading;
  prediction: PredictionResult;
  rawBytes: number;
  edgeBytesSent: number;
  sentReason: 'none' | 'alert' | 'summary' | 'alert+summary';
}

export type OperatingPreset =
  | 'nominal'
  | 'heat_dissipation'
  | 'power_overload'
  | 'overstrain'
  | 'tool_wear';

interface WorkbenchSectionProps {
  reading: RawReading;
  onChangeReading: (next: RawReading) => void;
  prediction: PredictionResult;
  model: RandomForestModel;
  serverLoadedAt: string;
  isRestartingServer: boolean;
  isTraining: boolean;
  uploadError: string | null;
  onRetrainSynthetic: () => void;
  onUploadCsv: (file: File) => void;
  onRestartServer: () => void;
  isStreaming: boolean;
  streamHz: 1 | 5;
  onChangeStreamHz: (hz: 1 | 5) => void;
  autoDrift: boolean;
  onToggleAutoDrift: () => void;
  onApplyPreset: (preset: OperatingPreset) => void;
  activePreset: OperatingPreset | 'custom';
  history: TelemetryPoint[];
  onResetSession: () => void;
}

export const WorkbenchSection: React.FC<WorkbenchSectionProps> = ({
  reading,
  onChangeReading,
  prediction,
  model,
  serverLoadedAt,
  isRestartingServer,
  isTraining,
  uploadError,
  onRetrainSynthetic,
  onUploadCsv,
  onRestartServer,
  isStreaming,
  streamHz,
  onChangeStreamHz,
  autoDrift,
  onToggleAutoDrift,
  onApplyPreset,
  activePreset,
  history,
  onResetSession,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const isFailure = prediction.status === 'FAILURE_LIKELY';
  const modelSizeKb = (model.serializedBytes / 1024).toFixed(1);

  const presets: { id: OperatingPreset; label: string }[] = [
    { id: 'nominal', label: 'Nominal Run' },
    { id: 'heat_dissipation', label: 'Heat Fault' },
    { id: 'power_overload', label: 'Power Overload' },
    { id: 'overstrain', label: 'Overstrain' },
    { id: 'tool_wear', label: 'Tool Wear' },
  ];

  // Build SVG coordinates for the live dual-trace chart (last 40 readings)
  const chartPoints = history.slice(-40);
  const chartWidth = 680;
  const chartHeight = 190;
  const padLeft = 42;
  const padRight = 18;
  const padTop = 16;
  const padBottom = 26;
  const plotW = chartWidth - padLeft - padRight;
  const plotH = chartHeight - padTop - padBottom;

  const getX = (idx: number, total: number) => {
    if (total <= 1) return padLeft + plotW;
    return padLeft + (idx / (total - 1)) * plotW;
  };
  const getProbY = (prob: number) => padTop + (1 - prob) * plotH;
  const getPowerY = (powerW: number) => {
    const clamped = Math.max(0, Math.min(12000, powerW));
    return padTop + (1 - clamped / 12000) * plotH;
  };

  const probPath = chartPoints
    .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${getX(idx, chartPoints.length).toFixed(1)} ${getProbY(pt.prediction.probability).toFixed(1)}`)
    .join(' ');

  const powerPath = chartPoints
    .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${getX(idx, chartPoints.length).toFixed(1)} ${getPowerY(pt.prediction.features.powerW).toFixed(1)}`)
    .join(' ');

  const inspectedPoint =
    hoveredIdx !== null && chartPoints[hoveredIdx]
      ? chartPoints[hoveredIdx]
      : chartPoints[chartPoints.length - 1] ?? null;

  const sliderConfigs: {
    key: keyof Omit<RawReading, 'timestamp'>;
    label: string;
    unit: string;
    min: number;
    max: number;
    step: number;
    value: number;
  }[] = [
    {
      key: 'airTempK',
      label: 'Air Temperature',
      unit: 'K',
      min: 295,
      max: 306,
      step: 0.1,
      value: reading.airTempK,
    },
    {
      key: 'processTempK',
      label: 'Process Temperature',
      unit: 'K',
      min: 304,
      max: 316,
      step: 0.1,
      value: reading.processTempK,
    },
    {
      key: 'rotationalSpeedRpm',
      label: 'Rotational Speed',
      unit: 'rpm',
      min: 1100,
      max: 2900,
      step: 5,
      value: reading.rotationalSpeedRpm,
    },
    {
      key: 'torqueNm',
      label: 'Torque',
      unit: 'Nm',
      min: 5,
      max: 80,
      step: 0.5,
      value: reading.torqueNm,
    },
    {
      key: 'toolWearMin',
      label: 'Tool Wear',
      unit: 'min',
      min: 0,
      max: 250,
      step: 1,
      value: reading.toolWearMin,
    },
  ];

  return (
    <section id="workbench" className="max-w-[1360px] mx-auto px-6 pt-8 pb-12">
      {/* Compact Editorial Intro Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <p className="text-xs font-medium text-slate-500 mb-1.5">
            Industrial IoT Edge Analytics · Local 50-Tree Random Forest · Zero Cloud Inference
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 max-w-3xl text-balance">
            Local Machine Failure Detection &amp; Edge Bandwidth Workbench
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 font-mono tabular-nums">
          <span>Model: {model.nTrees} trees ({modelSizeKb} KB)</span>
          <span aria-hidden="true">·</span>
          <span>Dataset: {model.sourceLabel} ({model.sampleCount} rows)</span>
          <span aria-hidden="true">·</span>
          <span>Server loaded: {serverLoadedAt}</span>
        </div>
      </div>

      {/* Main Two-Zone Scientific Console */}
      <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* LEFT COLUMN: Virtual Machine Sensor Controls & Edge Model Management */}
        <aside className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-6">
          <div className="space-y-5">
            <div>
              <div className="flex items-center justify-between gap-2 mb-3">
                <h2 className="text-sm font-semibold text-slate-900">
                  Virtual Machine Sensor Inputs
                </h2>
                <button
                  type="button"
                  onClick={onResetSession}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Reset Log</span>
                </button>
              </div>

              {/* Fault Injection / Operating Regime Selector */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 gap-1.5">
                {presets.map((p) => {
                  const isActive = activePreset === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => onApplyPreset(p.id)}
                      className={`px-2.5 py-2 text-xs font-medium rounded-lg border text-left transition-colors whitespace-nowrap truncate cursor-pointer ${
                        isActive
                          ? 'bg-sky-50 border-sky-300 text-sky-900'
                          : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {p.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 5 Calibrated Input Sliders */}
            <div className="space-y-4 pt-2 border-t border-slate-100">
              {sliderConfigs.map((cfg) => (
                <div key={cfg.key}>
                  <div className="flex items-baseline justify-between mb-1.5">
                    <label
                      htmlFor={`slider-${cfg.key}`}
                      className="text-xs font-medium text-slate-700"
                    >
                      {cfg.label}
                    </label>
                    <span className="text-sm font-mono font-semibold text-slate-900 tabular-nums">
                      {cfg.value} <span className="text-xs font-normal text-slate-500">{cfg.unit}</span>
                    </span>
                  </div>
                  <input
                    id={`slider-${cfg.key}`}
                    type="range"
                    min={cfg.min}
                    max={cfg.max}
                    step={cfg.step}
                    value={cfg.value}
                    onChange={(e) =>
                      onChangeReading({
                        ...reading,
                        timestamp: Date.now(),
                        [cfg.key]: parseFloat(e.target.value),
                      })
                    }
                    className="w-full edge-slider"
                  />
                  <div className="flex justify-between text-[11px] font-mono text-slate-400 mt-1 tabular-nums">
                    <span>{cfg.min} {cfg.unit}</span>
                    <span>{cfg.max} {cfg.unit}</span>
                  </div>
                </div>
              ))}
            </div>

            {/* Stream Cadence & Auto-Drift Controls */}
            <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => onChangeStreamHz(1)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    streamHz === 1
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  1 Hz (1s/read)
                </button>
                <button
                  type="button"
                  onClick={() => onChangeStreamHz(5)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    streamHz === 5
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  5 Hz (Fast)
                </button>
              </div>

              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={autoDrift}
                  onChange={onToggleAutoDrift}
                  className="w-4 h-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                />
                <span>Simulate Sensor Drift</span>
              </label>
            </div>
          </div>

          {/* Edge Model Training & Server Controls (Steps 1 & 2) */}
          <div className="pt-4 border-t border-slate-200 space-y-2.5">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Edge Model Controls (Steps 1–2)</span>
              <span className="font-mono tabular-nums">
                Val Acc: {model.testAccuracyPct}%
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onRetrainSynthetic}
                disabled={isTraining}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
              >
                <Cpu className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{isTraining ? 'Training...' : 'Retrain Synthetic'}</span>
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isTraining}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
              >
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Load ai4i2020.csv</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    onUploadCsv(file);
                    e.target.value = '';
                  }
                }}
              />
            </div>

            <button
              type="button"
              onClick={onRestartServer}
              disabled={isRestartingServer}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isRestartingServer ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>
                {isRestartingServer
                  ? 'Reloading Edge Model...'
                  : 'Restart Edge Server (Reload Model)'}
              </span>
            </button>

            {uploadError && (
              <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-2">
                {uploadError}
              </p>
            )}
          </div>
        </aside>

        {/* RIGHT STAGE: Live Edge Inference, Engineered Features, Time-Series & 50-Tree Ensemble */}
        <div className="lg:col-span-8 flex flex-col gap-5">
          {/* Primary Edge Alert / Healthy Decision Banner (Step 5 & 6) */}
          <div
            className={`rounded-xl border p-5 transition-colors ${
              isFailure
                ? 'bg-rose-50/70 border-rose-300'
                : 'bg-white border-slate-200'
            }`}
          >
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2.5">
                  {isFailure ? (
                    <AlertTriangle
                      className="w-5 h-5 text-rose-600 shrink-0"
                      aria-hidden="true"
                    />
                  ) : (
                    <CheckCircle2
                      className="w-5 h-5 text-emerald-600 shrink-0"
                      aria-hidden="true"
                    />
                  )}
                  <span
                    className={`text-lg font-bold font-mono tracking-tight ${
                      isFailure ? 'text-rose-700' : 'text-emerald-700'
                    }`}
                  >
                    {isFailure ? '▲ FAILURE_LIKELY' : '● HEALTHY'}
                  </span>
                  <span className="text-xs text-slate-500 font-mono tabular-nums">
                    · {isStreaming ? 'Live 1s stream active' : 'Manual probe'}
                  </span>
                </div>
                <p className="text-sm text-slate-700">
                  {prediction.likelyCause}
                </p>
              </div>

              <div className="flex items-center gap-6 shrink-0 border-t md:border-t-0 md:border-l border-slate-200 pt-3 md:pt-0 md:pl-6">
                <div>
                  <div className="text-[11px] font-medium text-slate-500">
                    Failure Probability
                  </div>
                  <div
                    className={`text-2xl font-mono font-bold tabular-nums ${
                      isFailure ? 'text-rose-700' : 'text-slate-900'
                    }`}
                  >
                    {(prediction.probability * 100).toFixed(1)}%
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-medium text-slate-500">
                    Processing Time
                  </div>
                  <div className="text-2xl font-mono font-bold text-slate-900 tabular-nums">
                    {prediction.latencyMs.toFixed(2)}{' '}
                    <span className="text-xs font-normal text-slate-500">ms</span>
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-medium text-slate-500">
                    Model Size
                  </div>
                  <div className="text-2xl font-mono font-bold text-slate-900 tabular-nums">
                    {modelSizeKb}{' '}
                    <span className="text-xs font-normal text-slate-500">KB</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Step 4: Edge-Engineered Features Strip */}
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
              <h2 className="text-sm font-semibold text-slate-900">
                Edge-Engineered Features (Step 4)
              </h2>
              <span className="text-xs text-slate-500">
                Computed locally from raw sensors prior to Random Forest inference
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-slate-100">
              <div>
                <div className="text-xs text-slate-500">
                  Temperature Difference (ΔT)
                </div>
                <div className="mt-1 text-2xl font-mono font-semibold text-slate-900 tabular-nums">
                  {prediction.features.tempDiffK.toFixed(2)}{' '}
                  <span className="text-xs font-normal text-slate-500">K</span>
                </div>
                <div className="mt-1 text-[11px] font-mono text-slate-500">
                  T_proc ({reading.processTempK}) − T_air ({reading.airTempK})
                </div>
              </div>

              <div>
                <div className="text-xs text-slate-500">
                  Mechanical Power (P = τ · ω)
                </div>
                <div className="mt-1 text-2xl font-mono font-semibold text-slate-900 tabular-nums">
                  {prediction.features.powerW.toLocaleString()}{' '}
                  <span className="text-xs font-normal text-slate-500">W</span>
                </div>
                <div className="mt-1 text-[11px] font-mono text-slate-500">
                  {reading.torqueNm} Nm × (2π · {reading.rotationalSpeedRpm} / 60)
                </div>
              </div>

              <div>
                <div className="text-xs text-slate-500">
                  Torque × Tool Wear
                </div>
                <div className="mt-1 text-2xl font-mono font-semibold text-slate-900 tabular-nums">
                  {prediction.features.torqueWearNmMin.toLocaleString()}{' '}
                  <span className="text-xs font-normal text-slate-500">Nm·min</span>
                </div>
                <div className="mt-1 text-[11px] font-mono text-slate-500">
                  {reading.torqueNm} Nm × {reading.toolWearMin} min
                </div>
              </div>
            </div>
          </div>

          {/* Dual-Channel Live Oscilloscope + 50-Tree Ensemble Matrix */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 flex-1">
            {/* Probability & Power Trace Chart */}
            <div className="xl:col-span-8 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Failure Probability &amp; Mechanical Power Trace
                  </h2>
                  <p className="text-xs text-slate-500">
                    Hover chart to inspect historical readings and tree probabilities
                  </p>
                </div>
                <div className="flex items-center gap-4 text-xs font-mono text-slate-600">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-0.5 bg-rose-600 inline-block" />
                    Failure Prob (%)
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-0.5 bg-sky-600 inline-block" />
                    Power (W)
                  </span>
                </div>
              </div>

              <div className="relative">
                <svg
                  viewBox={`0 0 ${chartWidth} ${chartHeight}`}
                  className="w-full h-48 cursor-crosshair select-none"
                  role="img"
                  aria-label="Live failure probability and power trace"
                  onMouseLeave={() => setHoveredIdx(null)}
                >
                  {/* Grid lines */}
                  {[0, 0.25, 0.5, 0.75, 1].map((pct) => {
                    const y = getProbY(pct);
                    return (
                      <g key={pct}>
                        <line
                          x1={padLeft}
                          y1={y}
                          x2={chartWidth - padRight}
                          y2={y}
                          stroke={pct === 0.5 ? '#fda4af' : '#e2e8f0'}
                          strokeDasharray={pct === 0.5 ? '4 4' : undefined}
                          strokeWidth={1}
                        />
                        <text
                          x={padLeft - 6}
                          y={y + 3}
                          textAnchor="end"
                          className="fill-slate-400 text-[10px] font-mono"
                        >
                          {Math.round(pct * 100)}%
                        </text>
                      </g>
                    );
                  })}

                  {/* Power trace */}
                  {chartPoints.length > 1 && (
                    <path
                      d={powerPath}
                      fill="none"
                      stroke="#0284c7"
                      strokeWidth={1.75}
                      strokeOpacity={0.75}
                    />
                  )}

                  {/* Probability trace */}
                  {chartPoints.length > 1 && (
                    <path
                      d={probPath}
                      fill="none"
                      stroke="#dc2626"
                      strokeWidth={2.25}
                    />
                  )}

                  {/* Interactive data points & hover columns */}
                  {chartPoints.map((pt, idx) => {
                    const cx = getX(idx, chartPoints.length);
                    const cy = getProbY(pt.prediction.probability);
                    const isHover = hoveredIdx === idx;
                    return (
                      <g
                        key={pt.tick}
                        onMouseEnter={() => setHoveredIdx(idx)}
                      >
                        <rect
                          x={cx - plotW / Math.max(20, chartPoints.length * 2)}
                          y={padTop}
                          width={plotW / Math.max(10, chartPoints.length)}
                          height={plotH}
                          fill="transparent"
                        />
                        {isHover && (
                          <line
                            x1={cx}
                            y1={padTop}
                            x2={cx}
                            y2={padTop + plotH}
                            stroke="#94a3b8"
                            strokeWidth={1}
                          />
                        )}
                        <circle
                          cx={cx}
                          cy={cy}
                          r={isHover ? 4.5 : pt.prediction.status === 'FAILURE_LIKELY' ? 3 : 2}
                          fill={
                            pt.prediction.status === 'FAILURE_LIKELY'
                              ? '#dc2626'
                              : '#059669'
                          }
                        />
                      </g>
                    );
                  })}

                  <text
                    x={padLeft}
                    y={chartHeight - 6}
                    className="fill-slate-400 text-[10px] font-mono"
                  >
                    {chartPoints[0]?.timeLabel ?? ''}
                  </text>
                  <text
                    x={chartWidth - padRight}
                    y={chartHeight - 6}
                    textAnchor="end"
                    className="fill-slate-400 text-[10px] font-mono"
                  >
                    {chartPoints[chartPoints.length - 1]?.timeLabel ?? ''}
                  </text>
                </svg>

                {/* Compact Inspection HUD */}
                {inspectedPoint && (
                  <div className="mt-2 pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-slate-600 tabular-nums">
                    <span>
                      Tick #{inspectedPoint.tick} ({inspectedPoint.timeLabel})
                    </span>
                    <span>
                      Prob: {(inspectedPoint.prediction.probability * 100).toFixed(1)}% · Power:{' '}
                      {inspectedPoint.prediction.features.powerW} W · ΔT:{' '}
                      {inspectedPoint.prediction.features.tempDiffK} K
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* 50-Tree Random Forest Vote Grid */}
            <div className="xl:col-span-4 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
              <div>
                <div className="flex items-baseline justify-between gap-2 mb-1">
                  <h2 className="text-sm font-semibold text-slate-900">
                    50-Tree Ensemble Votes
                  </h2>
                  <span className="text-xs font-mono font-semibold text-slate-700 tabular-nums">
                    {prediction.failureVoteCount}/50 failure
                  </span>
                </div>
                <p className="text-xs text-slate-500 mb-3">
                  Each cell represents 1 decision tree voting on the current reading
                </p>

                <div
                  className="grid grid-cols-10 gap-1.5"
                  role="img"
                  aria-label={`${prediction.failureVoteCount} of 50 decision trees voted failure`}
                >
                  {prediction.treeVotes.map((vote, idx) => (
                    <div
                      key={idx}
                      title={`Tree #${idx + 1}: ${vote === 1 ? 'FAILURE_LIKELY' : 'HEALTHY'}`}
                      className={`h-6 rounded flex items-center justify-center text-[10px] font-mono font-medium transition-colors ${
                        vote === 1
                          ? 'bg-rose-600 text-white'
                          : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                      }`}
                    >
                      {idx + 1}
                    </div>
                  ))}
                </div>
              </div>

              <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
                <span>Healthy: {50 - prediction.failureVoteCount} trees</span>
                <span>Failure: {prediction.failureVoteCount} trees</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

import React, { useState } from 'react';
import { Download, Copy, Check } from 'lucide-react';
import { TelemetryPoint } from './WorkbenchSection';

interface BandwidthLabSectionProps {
  history: TelemetryPoint[];
  summaryIntervalSec: number;
  onChangeSummaryInterval: (sec: number) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(2)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const BandwidthLabSection: React.FC<BandwidthLabSectionProps> = ({
  history,
  summaryIntervalSec,
  onChangeSummaryInterval,
}) => {
  const [machineCount, setMachineCount] = useState<number>(10);
  const [hoursWindow, setHoursWindow] = useState<number>(24);
  const [copiedSummary, setCopiedSummary] = useState(false);

  // Real live telemetry totals from the current session
  const totalReadings = history.length;
  const totalAlerts = history.filter(
    (pt) => pt.prediction.status === 'FAILURE_LIKELY'
  ).length;

  const liveRawBytes = history.reduce((sum, pt) => sum + pt.rawBytes, 0);
  const liveEdgeBytes = history.reduce((sum, pt) => sum + pt.edgeBytesSent, 0);
  const liveSavedBytes = Math.max(0, liveRawBytes - liveEdgeBytes);
  const liveReductionPct =
    liveRawBytes > 0 ? ((liveSavedBytes / liveRawBytes) * 100).toFixed(1) : '0.0';

  const latest = history[history.length - 1];

  const sampleRawPayload = latest
    ? JSON.stringify({
        ts: latest.reading.timestamp,
        air_k: latest.reading.airTempK,
        proc_k: latest.reading.processTempK,
        rpm: latest.reading.rotationalSpeedRpm,
        torque: latest.reading.torqueNm,
        wear: latest.reading.toolWearMin,
      })
    : '{"ts":1765093620000,"air_k":300.2,"proc_k":310.1,"rpm":1520,"torque":41.5,"wear":72}';

  const sampleAlertPayload = latest
    ? JSON.stringify({
        alert: 'FAILURE_LIKELY',
        prob: Number(latest.prediction.probability.toFixed(2)),
        power: latest.prediction.features.powerW,
        tw: latest.prediction.features.torqueWearNmMin,
      })
    : '{"alert":"FAILURE_LIKELY","prob":0.84,"power":9140.2,"tw":11420}';

  const sampleSummaryPayload = JSON.stringify({
    window_s: summaryIntervalSec,
    n: summaryIntervalSec,
    alerts: totalAlerts,
    max_p: latest ? Number(latest.prediction.probability.toFixed(2)) : 0.42,
  });

  const avgRawPacketBytes =
    totalReadings > 0
      ? Math.round(liveRawBytes / totalReadings)
      : new Blob([sampleRawPayload]).size;
  const avgAlertBytes = new Blob([sampleAlertPayload]).size;
  const avgSummaryBytes = new Blob([sampleSummaryPayload]).size;

  // Fleet projection math (1 reading/sec per machine)
  const observedFailureRate =
    totalReadings >= 10 ? totalAlerts / totalReadings : 0.04;
  const totalFleetReadings = machineCount * hoursWindow * 3600;
  const projectedRawBytes = totalFleetReadings * avgRawPacketBytes;
  const projectedAlerts = Math.round(totalFleetReadings * observedFailureRate);
  const projectedSummaries = Math.floor(totalFleetReadings / summaryIntervalSec);
  const projectedEdgeBytes =
    projectedAlerts * avgAlertBytes + projectedSummaries * avgSummaryBytes;
  const projectedSavedBytes = Math.max(0, projectedRawBytes - projectedEdgeBytes);
  const projectedReductionPct =
    projectedRawBytes > 0
      ? ((projectedSavedBytes / projectedRawBytes) * 100).toFixed(1)
      : '0.0';

  const handleDownloadCsv = () => {
    const header =
      'tick,time,air_temp_k,process_temp_k,rpm,torque_nm,tool_wear_min,temp_diff_k,power_w,torque_wear,status,probability,latency_ms,raw_bytes,edge_bytes_sent,edge_packet_type\n';
    const rows = history
      .map((pt) =>
        [
          pt.tick,
          pt.timeLabel,
          pt.reading.airTempK,
          pt.reading.processTempK,
          pt.reading.rotationalSpeedRpm,
          pt.reading.torqueNm,
          pt.reading.toolWearMin,
          pt.prediction.features.tempDiffK,
          pt.prediction.features.powerW,
          pt.prediction.features.torqueWearNmMin,
          pt.prediction.status,
          pt.prediction.probability.toFixed(3),
          pt.prediction.latencyMs.toFixed(3),
          pt.rawBytes,
          pt.edgeBytesSent,
          pt.sentReason,
        ].join(',')
      )
      .join('\n');

    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'edgepulse_bandwidth_log.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleCopySummary = () => {
    const report = [
      'EdgePulse IIoT — Student Bandwidth Comparison Report',
      `Live Session Readings: ${totalReadings} (${totalAlerts} FAILURE_LIKELY alerts)`,
      `Summary Interval: Every ${summaryIntervalSec}s`,
      `Strategy A (Forward Every Reading): ${liveRawBytes} bytes (${formatBytes(liveRawBytes)})`,
      `Strategy B (Alerts + Summaries Only): ${liveEdgeBytes} bytes (${formatBytes(liveEdgeBytes)})`,
      `Bandwidth Reduction: ${liveReductionPct}% saved (${formatBytes(liveSavedBytes)})`,
      `Fleet Projection (${machineCount} machines x ${hoursWindow}h): ${formatBytes(projectedRawBytes)} vs ${formatBytes(projectedEdgeBytes)} (${projectedReductionPct}% saved)`,
    ].join('\n');

    navigator.clipboard.writeText(report).then(() => {
      setCopiedSummary(true);
      setTimeout(() => setCopiedSummary(false), 2000);
    });
  };

  const rawBarPct = 100;
  const edgeBarPct =
    liveRawBytes > 0
      ? Math.max(2, Math.round((liveEdgeBytes / liveRawBytes) * 100))
      : 6;

  return (
    <section
      id="bandwidth-lab"
      className="max-w-[1360px] mx-auto px-6 py-12 border-t border-slate-200"
    >
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
        <div>
          <p className="text-xs font-semibold text-sky-700 mb-1">
            Student Task · Telemetry Payload Analysis
          </p>
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
            Forward Every Reading vs. Edge Alerts &amp; Summaries
          </h2>
          <p className="mt-1 text-sm text-slate-600 max-w-2xl">
            Compare cumulative network bytes when streaming every 1-second sensor reading to the cloud versus filtering locally and transmitting only failure alerts and periodic window summaries.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleCopySummary}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-200 bg-white text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap cursor-pointer"
          >
            {copiedSummary ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                <span>Copied Report</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Copy Lab Summary</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleDownloadCsv}
            disabled={history.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-sky-600 text-white hover:bg-sky-700 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Download CSV Log</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left: Live Session Byte Counter & Bar Comparison */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between gap-6">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Live Session Telemetry Volume ({totalReadings} readings)
                </h3>
                <p className="text-xs text-slate-500">
                  Measured byte-for-byte from JSON payloads generated during this session
                </p>
              </div>

              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                {[15, 30, 60].map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => onChangeSummaryInterval(sec)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      summaryIntervalSec === sec
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Summary / {sec}s
                  </button>
                ))}
              </div>
            </div>

            {/* Visual Byte Comparison Bars */}
            <div className="space-y-4">
              <div>
                <div className="flex items-baseline justify-between text-xs mb-1.5">
                  <span className="font-medium text-slate-700">
                    Strategy A — Forward Every Reading (1 Hz raw stream)
                  </span>
                  <span className="font-mono font-semibold text-slate-900 tabular-nums">
                    {liveRawBytes.toLocaleString()} bytes ({formatBytes(liveRawBytes)})
                  </span>
                </div>
                <div className="w-full h-7 bg-slate-100 rounded-lg overflow-hidden">
                  <div
                    className="h-full bg-slate-800 rounded-lg transition-all duration-200"
                    style={{ width: `${rawBarPct}%` }}
                  />
                </div>
              </div>

              <div>
                <div className="flex items-baseline justify-between text-xs mb-1.5">
                  <span className="font-medium text-slate-700">
                    Strategy B — Edge Alerts ({totalAlerts}) + Periodic Summaries
                  </span>
                  <span className="font-mono font-semibold text-sky-700 tabular-nums">
                    {liveEdgeBytes.toLocaleString()} bytes ({formatBytes(liveEdgeBytes)})
                  </span>
                </div>
                <div className="w-full h-7 bg-slate-100 rounded-lg overflow-hidden">
                  <div
                    className="h-full bg-sky-600 rounded-lg transition-all duration-200"
                    style={{ width: `${edgeBarPct}%` }}
                  />
                </div>
              </div>
            </div>

            {/* Highlighted Savings Strip */}
            <div className="mt-6 grid grid-cols-3 gap-4 pt-5 border-t border-slate-100">
              <div>
                <div className="text-xs text-slate-500">Bytes Saved</div>
                <div className="mt-1 text-2xl font-mono font-bold text-emerald-700 tabular-nums">
                  {formatBytes(liveSavedBytes)}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Traffic Reduction</div>
                <div className="mt-1 text-2xl font-mono font-bold text-slate-900 tabular-nums">
                  {liveReductionPct}%
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Alerts Raised</div>
                <div className="mt-1 text-2xl font-mono font-bold text-slate-900 tabular-nums">
                  {totalAlerts}
                </div>
              </div>
            </div>
          </div>

          {/* Exact Packet Inspection */}
          <div className="pt-4 border-t border-slate-200 space-y-3">
            <div className="text-xs font-semibold text-slate-800">
              Sample Packet Payloads Inspected
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[11px] font-mono">
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                <div className="flex justify-between text-slate-500 mb-1">
                  <span>Raw Sensor Packet (every 1s)</span>
                  <span className="tabular-nums">{avgRawPacketBytes} B</span>
                </div>
                <code className="block text-slate-800 break-all leading-relaxed">
                  {sampleRawPayload}
                </code>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                <div className="flex justify-between text-slate-500 mb-1">
                  <span>Edge Alert / Summary Packet</span>
                  <span className="tabular-nums">
                    {avgAlertBytes} B / {avgSummaryBytes} B
                  </span>
                </div>
                <code className="block text-slate-800 break-all leading-relaxed">
                  {sampleAlertPayload}
                </code>
              </div>
            </div>
          </div>
        </div>

        {/* Right: Fleet Scale Projection Calculator */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between gap-5">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Factory Fleet Bandwidth Projection
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Scale the observed {(observedFailureRate * 100).toFixed(1)}% failure rate across multiple factory machines and shift durations.
            </p>

            <div className="mt-5 space-y-4">
              <div>
                <div className="flex justify-between text-xs mb-1.5">
                  <label htmlFor="fleet-machines" className="font-medium text-slate-700">
                    Factory Machines (1 Hz each)
                  </label>
                  <span className="font-mono font-semibold text-slate-900 tabular-nums">
                    {machineCount} machines
                  </span>
                </div>
                <input
                  id="fleet-machines"
                  type="range"
                  min={1}
                  max={200}
                  step={1}
                  value={machineCount}
                  onChange={(e) => setMachineCount(parseInt(e.target.value, 10))}
                  className="w-full edge-slider"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1.5">
                  <span className="font-medium text-slate-700">Observation Window</span>
                  <span className="font-mono font-semibold text-slate-900 tabular-nums">
                    {hoursWindow} hours
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1.5 p-1 bg-slate-100 rounded-lg">
                  {[
                    { h: 1, label: '1 hr' },
                    { h: 8, label: '8 hr shift' },
                    { h: 24, label: '24 hr' },
                    { h: 720, label: '30 days' },
                  ].map((opt) => (
                    <button
                      key={opt.h}
                      type="button"
                      onClick={() => setHoursWindow(opt.h)}
                      className={`py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                        hoursWindow === opt.h
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 space-y-3 text-sm">
            <div className="flex items-baseline justify-between">
              <span className="text-slate-600">Total sensor readings</span>
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {totalFleetReadings.toLocaleString()}
              </span>
            </div>
            <div className="flex items-baseline justify-between">
              <span className="text-slate-600">Forward Every Reading</span>
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {formatBytes(projectedRawBytes)}
              </span>
            </div>
            <div className="flex items-baseline justify-between">
              <span className="text-slate-600">Edge Alerts + Summaries</span>
              <span className="font-mono font-semibold text-sky-700 tabular-nums">
                {formatBytes(projectedEdgeBytes)}
              </span>
            </div>
            <div className="pt-3 border-t border-slate-100 flex items-baseline justify-between">
              <span className="font-semibold text-slate-900">Net Cloud Bandwidth Saved</span>
              <span className="font-mono text-lg font-bold text-emerald-700 tabular-nums">
                {formatBytes(projectedSavedBytes)} ({projectedReductionPct}%)
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

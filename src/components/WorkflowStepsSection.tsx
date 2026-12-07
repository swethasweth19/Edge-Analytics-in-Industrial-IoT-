import React from 'react';
import { Play, RefreshCw, Cpu, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { RandomForestModel } from '../ml/randomForest';
import { TelemetryPoint } from './WorkbenchSection';

interface WorkflowStepsSectionProps {
  model: RandomForestModel;
  serverLoadedAt: string;
  isStreaming: boolean;
  history: TelemetryPoint[];
  onRetrainSynthetic: () => void;
  onRestartServer: () => void;
  onToggleStream: () => void;
  onInjectFaultDemo: () => void;
}

export const WorkflowStepsSection: React.FC<WorkflowStepsSectionProps> = ({
  model,
  serverLoadedAt,
  isStreaming,
  history,
  onRetrainSynthetic,
  onRestartServer,
  onToggleStream,
  onInjectFaultDemo,
}) => {
  const avgLatencyMs =
    history.length > 0
      ? (
          history.reduce((acc, pt) => acc + pt.prediction.latencyMs, 0) /
          history.length
        ).toFixed(3)
      : '0.000';

  const latestPoint = history[history.length - 1] ?? null;
  const recentRows = [...history].slice(-10).reverse();

  const steps = [
    {
      num: '01',
      title: 'Prepare the data',
      command: 'python train.py',
      detail:
        'Generates synthetic machine data (or loads UCI ai4i2020.csv) and trains a 50-tree Random Forest.',
      metric: `Val Acc: ${model.testAccuracyPct}% (${model.sampleCount} rows)`,
      actionLabel: 'Retrain 50 Trees',
      onAction: onRetrainSynthetic,
      icon: Cpu,
    },
    {
      num: '02',
      title: 'Restart the edge server',
      command: 'python edge_server.py',
      detail:
        'Reloads the serialized 50-tree model on the local laptop/gateway with zero cloud inference calls.',
      metric: `Loaded at ${serverLoadedAt}`,
      actionLabel: 'Restart Server',
      onAction: onRestartServer,
      icon: RefreshCw,
    },
    {
      num: '03',
      title: 'Start the virtual machine',
      command: 'python simulate.py machine',
      detail:
        'Publishes one set of 5 raw sensor values (temperatures, speed, torque, wear) every second.',
      metric: isStreaming
        ? `Streaming (${history.length} ticks)`
        : `Paused (${history.length} ticks)`,
      actionLabel: isStreaming ? 'Pause VM' : 'Start VM',
      onAction: onToggleStream,
      icon: Play,
    },
    {
      num: '04',
      title: 'Create features',
      command: 'ΔT, Power, Torque × Wear',
      detail:
        'Edge node computes temperature difference, mechanical power (W), and torque × wear before inference.',
      metric: latestPoint
        ? `ΔT=${latestPoint.prediction.features.tempDiffK} K · P=${latestPoint.prediction.features.powerW} W`
        : 'Waiting for reading',
      actionLabel: 'Inject Fault Sample',
      onAction: onInjectFaultDemo,
      icon: AlertTriangle,
    },
    {
      num: '05',
      title: 'Detect failures',
      command: 'HEALTHY | FAILURE_LIKELY',
      detail:
        'Each reading is classified locally with an exact probability derived from 50 tree votes.',
      metric: latestPoint
        ? `${latestPoint.prediction.status} (${(latestPoint.prediction.probability * 100).toFixed(1)}%)`
        : 'No predictions yet',
      actionLabel: null,
      onAction: null,
      icon: CheckCircle2,
    },
    {
      num: '06',
      title: 'Measure performance',
      command: 'latency (ms) & size (KB)',
      detail:
        'Records per-reading edge processing time in milliseconds and serialized model file size.',
      metric: `${avgLatencyMs} ms avg · ${(model.serializedBytes / 1024).toFixed(1)} KB`,
      actionLabel: null,
      onAction: null,
      icon: Cpu,
    },
  ];

  return (
    <section
      id="workflow-steps"
      className="max-w-[1360px] mx-auto px-6 py-12 border-t border-slate-200"
    >
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
            Six-Step Edge Pipeline &amp; Performance Log
          </h2>
          <p className="mt-1 text-sm text-slate-600 max-w-2xl">
            Execute every step of the edge analytics workflow locally in the browser or mirror it with the Python scripts below.
          </p>
        </div>
        <div className="text-xs font-mono text-slate-500 tabular-nums">
          Mean inference latency: {avgLatencyMs} ms · Model footprint:{' '}
          {(model.serializedBytes / 1024).toFixed(1)} KB
        </div>
      </div>

      {/* 6-Step Execution Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {steps.map((step) => {
          const Icon = step.icon;
          return (
            <div
              key={step.num}
              className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-xs font-mono font-semibold text-sky-700">
                    Step {step.num}
                  </span>
                  <code className="text-[11px] font-mono text-slate-500 bg-slate-100 px-2 py-0.5 rounded">
                    {step.command}
                  </code>
                </div>
                <h3 className="text-base font-semibold text-slate-900">
                  {step.title}
                </h3>
                <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
                  {step.detail}
                </p>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
                <span className="text-xs font-mono text-slate-700 tabular-nums truncate">
                  {step.metric}
                </span>
                {step.actionLabel && step.onAction && (
                  <button
                    type="button"
                    onClick={step.onAction}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{step.actionLabel}</span>
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Expected Result & Synthetic vs Real Factory Generalization Caveat */}
      <div className="mt-6 bg-slate-100/80 border border-slate-200 rounded-xl p-5 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-6">
          <h3 className="text-sm font-semibold text-slate-900">
            Expected Result: Local Inference Without Cloud Dependency
          </h3>
          <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
            Failure alerts are raised directly on the laptop or edge gateway in under a millisecond—even if the internet connection drops. Your current 50-tree model occupies{' '}
            <span className="font-mono font-medium text-slate-800">
              {(model.serializedBytes / 1024).toFixed(1)} KB
            </span>{' '}
            and scores readings in{' '}
            <span className="font-mono font-medium text-slate-800">
              {avgLatencyMs} ms
            </span>{' '}
            on average.
          </p>
        </div>

        <div className="lg:col-span-6 lg:border-l lg:border-slate-200 lg:pl-6">
          <h3 className="text-sm font-semibold text-slate-900">
            Why Synthetic Scores ({model.testAccuracyPct}%) Do Not Predict Factory Performance
          </h3>
          <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
            Synthetic training generators encode clean mathematical thresholds (such as exact ΔT or torque × wear cutoffs). Real factory equipment exhibits sensor calibration drift, ambient thermal lag, unmodeled bearing vibration, and rare failure modes absent from synthetic rules—so field validation on real logs like{' '}
            <code className="font-mono text-xs bg-white px-1.5 py-0.5 rounded border border-slate-200">
              ai4i2020.csv
            </code>{' '}
            is essential.
          </p>
        </div>
      </div>

      {/* Live Telemetry & Performance Log Table */}
      <div className="mt-6 bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900">
            Recent Edge Inference Readings
          </h3>
          <span className="text-xs font-mono text-slate-500 tabular-nums">
            Showing latest {recentRows.length} of {history.length} total readings
          </span>
        </div>

        {recentRows.length === 0 ? (
          <div className="px-5 py-8 text-center text-sm text-slate-500">
            No sensor readings logged yet. Click Start Machine to publish readings at 1 Hz.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                  <th className="py-2.5 px-4">Tick</th>
                  <th className="py-2.5 px-4">Air / Proc (K)</th>
                  <th className="py-2.5 px-4">Speed (rpm)</th>
                  <th className="py-2.5 px-4">Torque (Nm)</th>
                  <th className="py-2.5 px-4">Wear (min)</th>
                  <th className="py-2.5 px-4">ΔT (K)</th>
                  <th className="py-2.5 px-4">Power (W)</th>
                  <th className="py-2.5 px-4">T×Wear</th>
                  <th className="py-2.5 px-4">Edge Verdict</th>
                  <th className="py-2.5 px-4 text-right">Prob</th>
                  <th className="py-2.5 px-4 text-right">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs font-mono tabular-nums">
                {recentRows.map((row) => {
                  const fail = row.prediction.status === 'FAILURE_LIKELY';
                  return (
                    <tr key={row.tick} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 text-slate-500">
                        #{row.tick} · {row.timeLabel}
                      </td>
                      <td className="py-2.5 px-4 text-slate-800">
                        {row.reading.airTempK} / {row.reading.processTempK}
                      </td>
                      <td className="py-2.5 px-4 text-slate-800">
                        {row.reading.rotationalSpeedRpm}
                      </td>
                      <td className="py-2.5 px-4 text-slate-800">
                        {row.reading.torqueNm}
                      </td>
                      <td className="py-2.5 px-4 text-slate-800">
                        {row.reading.toolWearMin}
                      </td>
                      <td className="py-2.5 px-4 text-slate-700">
                        {row.prediction.features.tempDiffK}
                      </td>
                      <td className="py-2.5 px-4 text-slate-700">
                        {row.prediction.features.powerW}
                      </td>
                      <td className="py-2.5 px-4 text-slate-700">
                        {row.prediction.features.torqueWearNmMin}
                      </td>
                      <td
                        className={`py-2.5 px-4 font-semibold ${
                          fail ? 'text-rose-700' : 'text-emerald-700'
                        }`}
                      >
                        {fail ? '▲ FAILURE_LIKELY' : '● HEALTHY'}
                      </td>
                      <td className="py-2.5 px-4 text-right text-slate-900">
                        {(row.prediction.probability * 100).toFixed(1)}%
                      </td>
                      <td className="py-2.5 px-4 text-right text-slate-700">
                        {row.prediction.latencyMs.toFixed(2)} ms
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
};

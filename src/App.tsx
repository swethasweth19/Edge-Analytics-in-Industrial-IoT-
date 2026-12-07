import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  generateSyntheticAI4I,
  parseAI4I2020Csv,
  predictWithForest,
  RandomForestModel,
  RawReading,
  trainRandomForest,
} from './ml/randomForest';
import { TopBar } from './components/TopBar';
import {
  OperatingPreset,
  TelemetryPoint,
  WorkbenchSection,
} from './components/WorkbenchSection';
import { WorkflowStepsSection } from './components/WorkflowStepsSection';
import { BandwidthLabSection } from './components/BandwidthLabSection';
import { PythonSourceSection } from './components/PythonSourceSection';
import { AboutProjectSection } from './components/AboutProjectSection';

const PRESET_READINGS: Record<OperatingPreset, Omit<RawReading, 'timestamp'>> = {
  nominal: {
    airTempK: 300.2,
    processTempK: 310.4,
    rotationalSpeedRpm: 1520,
    torqueNm: 40.5,
    toolWearMin: 68,
  },
  heat_dissipation: {
    airTempK: 303.1,
    processTempK: 310.3,
    rotationalSpeedRpm: 1275,
    torqueNm: 48.0,
    toolWearMin: 94,
  },
  power_overload: {
    airTempK: 300.8,
    processTempK: 311.2,
    rotationalSpeedRpm: 2340,
    torqueNm: 44.5,
    toolWearMin: 112,
  },
  overstrain: {
    airTempK: 300.5,
    processTempK: 310.4,
    rotationalSpeedRpm: 1410,
    torqueNm: 62.0,
    toolWearMin: 215,
  },
  tool_wear: {
    airTempK: 299.9,
    processTempK: 309.8,
    rotationalSpeedRpm: 1510,
    torqueNm: 42.0,
    toolWearMin: 238,
  },
};

function computePacketBytes(
  reading: RawReading,
  tick: number,
  summaryIntervalSec: number,
  status: 'HEALTHY' | 'FAILURE_LIKELY',
  probability: number,
  powerW: number,
  torqueWearNmMin: number,
  windowAlerts: number
) {
  const rawPayload = JSON.stringify({
    ts: reading.timestamp,
    air_k: reading.airTempK,
    proc_k: reading.processTempK,
    rpm: reading.rotationalSpeedRpm,
    torque: reading.torqueNm,
    wear: reading.toolWearMin,
  });
  const rawBytes = new Blob([rawPayload]).size;

  const isAlert = status === 'FAILURE_LIKELY';
  const isSummary = tick > 0 && tick % summaryIntervalSec === 0;

  let edgeBytesSent = 0;
  if (isAlert) {
    const alertPayload = JSON.stringify({
      alert: 'FAILURE_LIKELY',
      prob: Number(probability.toFixed(2)),
      power: powerW,
      tw: torqueWearNmMin,
    });
    edgeBytesSent += new Blob([alertPayload]).size;
  }
  if (isSummary) {
    const summaryPayload = JSON.stringify({
      window_s: summaryIntervalSec,
      n: summaryIntervalSec,
      alerts: windowAlerts,
      max_p: Number(probability.toFixed(2)),
    });
    edgeBytesSent += new Blob([summaryPayload]).size;
  }

  let sentReason: TelemetryPoint['sentReason'] = 'none';
  if (isAlert && isSummary) sentReason = 'alert+summary';
  else if (isAlert) sentReason = 'alert';
  else if (isSummary) sentReason = 'summary';

  return { rawBytes, edgeBytesSent, sentReason };
}

function buildInitialHistory(
  model: RandomForestModel,
  summaryIntervalSec: number
): { history: TelemetryPoint[]; latestReading: RawReading } {
  const now = Date.now();
  const points: TelemetryPoint[] = [];
  let latestReading: RawReading = {
    timestamp: now,
    ...PRESET_READINGS.nominal,
  };

  for (let i = 1; i <= 10; i++) {
    const ts = now - (10 - i) * 1000;
    const isFaultSample = i === 7 || i === 8;
    const r: RawReading = isFaultSample
      ? {
          timestamp: ts,
          airTempK: 302.9,
          processTempK: 310.1,
          rotationalSpeedRpm: 1280,
          torqueNm: 51.0,
          toolWearMin: 90 + i,
        }
      : {
          timestamp: ts,
          airTempK: Number((300.0 + Math.sin(i * 0.6) * 0.4).toFixed(1)),
          processTempK: Number((310.3 + Math.cos(i * 0.5) * 0.3).toFixed(1)),
          rotationalSpeedRpm: Math.round(1510 + Math.sin(i) * 45),
          torqueNm: Number((40.2 + Math.cos(i) * 2.1).toFixed(1)),
          toolWearMin: 60 + i,
        };

    const pred = predictWithForest(model, r);
    const { rawBytes, edgeBytesSent, sentReason } = computePacketBytes(
      r,
      i,
      summaryIntervalSec,
      pred.status,
      pred.probability,
      pred.features.powerW,
      pred.features.torqueWearNmMin,
      isFaultSample ? 1 : 0
    );

    points.push({
      tick: i,
      timeLabel: new Date(ts).toLocaleTimeString(),
      reading: r,
      prediction: pred,
      rawBytes,
      edgeBytesSent,
      sentReason,
    });
    latestReading = r;
  }

  return { history: points, latestReading };
}

export default function App() {
  const initialSetup = useMemo(() => {
    const samples = generateSyntheticAI4I(1600, 2026);
    const forest = trainRandomForest(samples, 'Synthetic AI4I Data', 50, 7);
    const { history, latestReading } = buildInitialHistory(forest, 30);
    return { forest, history, latestReading };
  }, []);

  const [model, setModel] = useState<RandomForestModel>(initialSetup.forest);
  const [serverLoadedAt, setServerLoadedAt] = useState<string>(() =>
    new Date().toLocaleTimeString()
  );
  const [isRestartingServer, setIsRestartingServer] = useState(false);
  const [isTraining, setIsTraining] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [reading, setReading] = useState<RawReading>(initialSetup.latestReading);
  const [history, setHistory] = useState<TelemetryPoint[]>(initialSetup.history);
  const [isStreaming, setIsStreaming] = useState(true);
  const [streamHz, setStreamHz] = useState<1 | 5>(1);
  const [autoDrift, setAutoDrift] = useState(true);
  const [activePreset, setActivePreset] = useState<OperatingPreset | 'custom'>('nominal');
  const [summaryIntervalSec, setSummaryIntervalSec] = useState<number>(30);

  const tickRef = useRef<number>(initialSetup.history.length);
  const readingRef = useRef<RawReading>(reading);
  const modelRef = useRef<RandomForestModel>(model);
  const autoDriftRef = useRef<boolean>(autoDrift);
  const summaryIntervalRef = useRef<number>(summaryIntervalSec);
  const windowAlertsRef = useRef<number>(0);

  readingRef.current = reading;
  modelRef.current = model;
  autoDriftRef.current = autoDrift;
  summaryIntervalRef.current = summaryIntervalSec;

  const currentPrediction = useMemo(
    () => predictWithForest(model, reading),
    [model, reading]
  );

  const emitTick = useCallback(() => {
    const nextTick = tickRef.current + 1;
    tickRef.current = nextTick;
    const now = Date.now();
    let nextReading = { ...readingRef.current, timestamp: now };

    if (autoDriftRef.current) {
      // Simulate realistic 1 Hz machine sensor evolution with periodic thermal/torque excursions
      const cyclePos = nextTick % 24;
      const inFaultWindow = cyclePos >= 17 && cyclePos <= 20;

      if (inFaultWindow) {
        nextReading = {
          timestamp: now,
          airTempK: Number((302.6 + (Math.random() - 0.5) * 0.6).toFixed(1)),
          processTempK: Number((310.1 + (Math.random() - 0.5) * 0.5).toFixed(1)),
          rotationalSpeedRpm: Math.round(1265 + (Math.random() - 0.5) * 70),
          torqueNm: Number((54.5 + (Math.random() - 0.5) * 5.0).toFixed(1)),
          toolWearMin: Math.min(250, nextReading.toolWearMin + (nextTick % 3 === 0 ? 1 : 0)),
        };
      } else {
        const baseWear =
          nextReading.toolWearMin >= 245 ? 45 : nextReading.toolWearMin + (nextTick % 4 === 0 ? 1 : 0);
        nextReading = {
          timestamp: now,
          airTempK: Number((300.1 + Math.sin(nextTick * 0.25) * 0.6 + (Math.random() - 0.5) * 0.3).toFixed(1)),
          processTempK: Number((310.4 + Math.cos(nextTick * 0.2) * 0.5 + (Math.random() - 0.5) * 0.3).toFixed(1)),
          rotationalSpeedRpm: Math.round(1530 + Math.sin(nextTick * 0.3) * 65 + (Math.random() - 0.5) * 25),
          torqueNm: Number((40.0 + Math.cos(nextTick * 0.3) * 3.5 + (Math.random() - 0.5) * 1.5).toFixed(1)),
          toolWearMin: baseWear,
        };
      }
      setReading(nextReading);
    }

    const pred = predictWithForest(modelRef.current, nextReading);
    if (pred.status === 'FAILURE_LIKELY') {
      windowAlertsRef.current += 1;
    }

    const { rawBytes, edgeBytesSent, sentReason } = computePacketBytes(
      nextReading,
      nextTick,
      summaryIntervalRef.current,
      pred.status,
      pred.probability,
      pred.features.powerW,
      pred.features.torqueWearNmMin,
      windowAlertsRef.current
    );

    if (nextTick % summaryIntervalRef.current === 0) {
      windowAlertsRef.current = 0;
    }

    const point: TelemetryPoint = {
      tick: nextTick,
      timeLabel: new Date(now).toLocaleTimeString(),
      reading: nextReading,
      prediction: pred,
      rawBytes,
      edgeBytesSent,
      sentReason,
    };

    setHistory((prev) => {
      const updated = [...prev, point];
      return updated.length > 360 ? updated.slice(updated.length - 360) : updated;
    });
  }, []);

  useEffect(() => {
    if (!isStreaming) return;
    const intervalMs = streamHz === 5 ? 200 : 1000;
    const timer = window.setInterval(emitTick, intervalMs);
    return () => window.clearInterval(timer);
  }, [isStreaming, streamHz, emitTick]);

  const handleApplyPreset = (preset: OperatingPreset) => {
    setActivePreset(preset);
    setAutoDrift(false);
    setReading({
      timestamp: Date.now(),
      ...PRESET_READINGS[preset],
    });
  };

  const handleManualChange = (next: RawReading) => {
    setActivePreset('custom');
    setAutoDrift(false);
    setReading(next);
  };

  const handleRetrainSynthetic = () => {
    setIsTraining(true);
    setUploadError(null);
    window.setTimeout(() => {
      const samples = generateSyntheticAI4I(1600, Date.now());
      const nextModel = trainRandomForest(samples, 'Synthetic AI4I Data', 50, 7);
      setModel(nextModel);
      setServerLoadedAt(new Date().toLocaleTimeString());
      setIsTraining(false);
    }, 60);
  };

  const handleUploadCsv = async (file: File) => {
    setIsTraining(true);
    setUploadError(null);
    try {
      const text = await file.text();
      const samples = parseAI4I2020Csv(text);
      const nextModel = trainRandomForest(samples, file.name, 50, 7);
      setModel(nextModel);
      setServerLoadedAt(new Date().toLocaleTimeString());
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : 'Unable to parse CSV dataset.'
      );
    } finally {
      setIsTraining(false);
    }
  };

  const handleRestartServer = () => {
    setIsRestartingServer(true);
    window.setTimeout(() => {
      setServerLoadedAt(new Date().toLocaleTimeString());
      setIsRestartingServer(false);
    }, 350);
  };

  const handleResetSession = () => {
    tickRef.current = 0;
    windowAlertsRef.current = 0;
    setHistory([]);
  };

  const handleInjectFaultDemo = () => {
    handleApplyPreset('overstrain');
    const el = document.getElementById('workbench');
    el?.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-slate-900">
      <TopBar
        isStreaming={isStreaming}
        onToggleStream={() => setIsStreaming((prev) => !prev)}
      />

      <main className="flex-1">
        <WorkbenchSection
          reading={reading}
          onChangeReading={handleManualChange}
          prediction={currentPrediction}
          model={model}
          serverLoadedAt={serverLoadedAt}
          isRestartingServer={isRestartingServer}
          isTraining={isTraining}
          uploadError={uploadError}
          onRetrainSynthetic={handleRetrainSynthetic}
          onUploadCsv={handleUploadCsv}
          onRestartServer={handleRestartServer}
          isStreaming={isStreaming}
          streamHz={streamHz}
          onChangeStreamHz={setStreamHz}
          autoDrift={autoDrift}
          onToggleAutoDrift={() => setAutoDrift((prev) => !prev)}
          onApplyPreset={handleApplyPreset}
          activePreset={activePreset}
          history={history}
          onResetSession={handleResetSession}
        />

        <WorkflowStepsSection
          model={model}
          serverLoadedAt={serverLoadedAt}
          isStreaming={isStreaming}
          history={history}
          onRetrainSynthetic={handleRetrainSynthetic}
          onRestartServer={handleRestartServer}
          onToggleStream={() => setIsStreaming((prev) => !prev)}
          onInjectFaultDemo={handleInjectFaultDemo}
        />

        <BandwidthLabSection
          history={history}
          summaryIntervalSec={summaryIntervalSec}
          onChangeSummaryInterval={setSummaryIntervalSec}
        />

        <PythonSourceSection />

        <AboutProjectSection />
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="max-w-[1360px] mx-auto px-6 py-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-slate-500">
          <span>
            EdgePulse IIoT · Local 50-Tree Random Forest Predictive Maintenance Lab
          </span>
          <span>
            Compatible with UCI AI4I 2020 Predictive Maintenance Dataset (ai4i2020.csv)
          </span>
        </div>
      </footer>
    </div>
  );
}

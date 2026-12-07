export interface RawReading {
  timestamp: number;
  airTempK: number;
  processTempK: number;
  rotationalSpeedRpm: number;
  torqueNm: number;
  toolWearMin: number;
}

export interface EngineeredFeatures {
  tempDiffK: number;
  powerW: number;
  torqueWearNmMin: number;
}

export interface LabeledSample extends RawReading, EngineeredFeatures {
  failure: 0 | 1;
  cause: 'NONE' | 'TWF' | 'HDF' | 'PWF' | 'OSF';
}

export interface TreeNode {
  isLeaf: boolean;
  prediction?: 0 | 1;
  featureIndex?: number;
  threshold?: number;
  left?: TreeNode;
  right?: TreeNode;
}

export interface RandomForestModel {
  id: string;
  trainedAt: string;
  sourceLabel: string;
  nTrees: number;
  maxDepth: number;
  sampleCount: number;
  failureRatePct: number;
  trainAccuracyPct: number;
  testAccuracyPct: number;
  testPrecisionPct: number;
  testRecallPct: number;
  trainingDurationMs: number;
  serializedBytes: number;
  trees: TreeNode[];
  featureNames: string[];
}

export interface PredictionResult {
  status: 'HEALTHY' | 'FAILURE_LIKELY';
  probability: number;
  failureVoteCount: number;
  treeVotes: (0 | 1)[];
  latencyMs: number;
  features: EngineeredFeatures;
  likelyCause: string;
}

export const FEATURE_NAMES = [
  'airTempK',
  'processTempK',
  'rotationalSpeedRpm',
  'torqueNm',
  'toolWearMin',
  'tempDiffK',
  'powerW',
  'torqueWearNmMin',
];

export function engineerFeatures(reading: RawReading): EngineeredFeatures {
  const tempDiffK = Number((reading.processTempK - reading.airTempK).toFixed(2));
  const omega = (reading.rotationalSpeedRpm * 2 * Math.PI) / 60;
  const powerW = Number((reading.torqueNm * omega).toFixed(1));
  const torqueWearNmMin = Number((reading.torqueNm * reading.toolWearMin).toFixed(1));
  return { tempDiffK, powerW, torqueWearNmMin };
}

function sampleToVector(s: RawReading & EngineeredFeatures): number[] {
  return [
    s.airTempK,
    s.processTempK,
    s.rotationalSpeedRpm,
    s.torqueNm,
    s.toolWearMin,
    s.tempDiffK,
    s.powerW,
    s.torqueWearNmMin,
  ];
}

// Deterministic seeded PRNG so reproducible synthetic runs work smoothly
function createRng(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function gaussian(rng: () => number, mean: number, std: number): number {
  const u1 = Math.max(1e-7, rng());
  const u2 = rng();
  const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  return mean + z * std;
}

export function generateSyntheticAI4I(count = 1600, seed = Date.now()): LabeledSample[] {
  const rng = createRng(seed);
  const samples: LabeledSample[] = [];

  for (let i = 0; i < count; i++) {
    // Inject targeted fault regimes (~14% failure prevalence so the 50 trees learn crisp boundaries)
    const regimeRoll = rng();
    let airTempK = gaussian(rng, 300.0, 2.0);
    let tempDelta = gaussian(rng, 10.0, 1.0);
    let rotationalSpeedRpm = Math.max(1150, Math.min(2900, gaussian(rng, 1538, 179)));
    let torqueNm = Math.max(4, Math.min(82, gaussian(rng, 40.0, 9.8)));
    let toolWearMin = Math.floor(rng() * 250);

    if (regimeRoll < 0.045) {
      // Heat dissipation failure regime
      airTempK = 301.8 + rng() * 2.4;
      tempDelta = 6.2 + rng() * 2.2;
      rotationalSpeedRpm = 1210 + rng() * 155;
    } else if (regimeRoll < 0.09) {
      // Power overload or under-power regime
      rotationalSpeedRpm = 1850 + rng() * 650;
      torqueNm = 52 + rng() * 22;
    } else if (regimeRoll < 0.135) {
      // Overstrain / tool wear regime
      toolWearMin = 195 + Math.floor(rng() * 58);
      torqueNm = 50 + rng() * 20;
    }

    const processTempK = Number((airTempK + tempDelta).toFixed(2));
    airTempK = Number(airTempK.toFixed(2));
    rotationalSpeedRpm = Math.round(rotationalSpeedRpm);
    torqueNm = Number(torqueNm.toFixed(1));

    const base: RawReading = {
      timestamp: Date.now(),
      airTempK,
      processTempK,
      rotationalSpeedRpm,
      torqueNm,
      toolWearMin,
    };
    const feats = engineerFeatures(base);

    let cause: LabeledSample['cause'] = 'NONE';
    let failure: 0 | 1 = 0;

    if (feats.tempDiffK < 8.6 && rotationalSpeedRpm < 1380) {
      failure = 1;
      cause = 'HDF';
    } else if (feats.powerW < 3500 || feats.powerW > 9000) {
      failure = 1;
      cause = 'PWF';
    } else if (feats.torqueWearNmMin > 11000) {
      failure = 1;
      cause = 'OSF';
    } else if (toolWearMin >= 220 && rng() < 0.72) {
      failure = 1;
      cause = 'TWF';
    }

    samples.push({ ...base, ...feats, failure, cause });
  }

  return samples;
}

export function parseAI4I2020Csv(csvText: string): LabeledSample[] {
  const lines = csvText.trim().split(/\r?\n/);
  if (lines.length < 2) {
    throw new Error('CSV file must contain a header row and data rows.');
  }

  const headers = lines[0].split(',').map((h) => h.trim().toLowerCase());
  const findCol = (keywords: string[]) =>
    headers.findIndex((h) => keywords.every((k) => h.includes(k)));

  const airIdx = findCol(['air', 'temp']);
  const procIdx = findCol(['process', 'temp']);
  const rpmIdx = findCol(['rotational', 'speed']);
  const torqueIdx = findCol(['torque']);
  const wearIdx = findCol(['tool', 'wear']);
  const failIdx = findCol(['machine', 'failure']);

  if ([airIdx, procIdx, rpmIdx, torqueIdx, wearIdx, failIdx].some((idx) => idx === -1)) {
    throw new Error(
      'Missing required UCI AI4I 2020 columns (Air temperature [K], Process temperature [K], Rotational speed [rpm], Torque [Nm], Tool wear [min], Machine failure).'
    );
  }

  const samples: LabeledSample[] = [];
  const maxRows = Math.min(lines.length, 4001); // cap at 4,000 rows for sub-second in-browser training

  for (let i = 1; i < maxRows; i++) {
    const row = lines[i].split(',');
    if (row.length < headers.length) continue;

    const airTempK = parseFloat(row[airIdx]);
    const processTempK = parseFloat(row[procIdx]);
    const rotationalSpeedRpm = parseFloat(row[rpmIdx]);
    const torqueNm = parseFloat(row[torqueIdx]);
    const toolWearMin = parseFloat(row[wearIdx]);
    const failure = parseInt(row[failIdx], 10) === 1 ? 1 : 0;

    if (
      [airTempK, processTempK, rotationalSpeedRpm, torqueNm, toolWearMin].some((v) =>
        Number.isNaN(v)
      )
    ) {
      continue;
    }

    const base: RawReading = {
      timestamp: Date.now(),
      airTempK,
      processTempK,
      rotationalSpeedRpm,
      torqueNm,
      toolWearMin,
    };
    const feats = engineerFeatures(base);

    let cause: LabeledSample['cause'] = 'NONE';
    if (failure === 1) {
      if (feats.tempDiffK < 8.6 && rotationalSpeedRpm < 1380) cause = 'HDF';
      else if (feats.powerW < 3500 || feats.powerW > 9000) cause = 'PWF';
      else if (feats.torqueWearNmMin > 11000) cause = 'OSF';
      else cause = 'TWF';
    }

    samples.push({ ...base, ...feats, failure, cause });
  }

  if (samples.length < 50) {
    throw new Error('Fewer than 50 valid rows parsed from CSV.');
  }

  return samples;
}

function giniImpurity(ones: number, total: number): number {
  if (total === 0) return 0;
  const p1 = ones / total;
  const p0 = 1 - p1;
  return 1 - p1 * p1 - p0 * p0;
}

function buildTree(
  vectors: number[][],
  labels: (0 | 1)[],
  indices: number[],
  depth: number,
  maxDepth: number,
  minSamplesSplit: number,
  rng: () => number
): TreeNode {
  let ones = 0;
  for (let i = 0; i < indices.length; i++) {
    ones += labels[indices[i]];
  }
  const total = indices.length;
  const majority: 0 | 1 = ones * 2 >= total ? 1 : 0;

  if (depth >= maxDepth || total < minSamplesSplit || ones === 0 || ones === total) {
    return { isLeaf: true, prediction: majority };
  }

  const numFeatures = vectors[0].length;
  // mtry = floor(sqrt(8)) + 1 = 3 random candidate features per split
  const featurePool = Array.from({ length: numFeatures }, (_, idx) => idx);
  for (let i = featurePool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [featurePool[i], featurePool[j]] = [featurePool[j], featurePool[i]];
  }
  const candidateFeatures = featurePool.slice(0, 3);

  let bestGini = Infinity;
  let bestFeature = -1;
  let bestThreshold = 0;

  for (const fIdx of candidateFeatures) {
    let minVal = Infinity;
    let maxVal = -Infinity;
    for (let i = 0; i < total; i++) {
      const val = vectors[indices[i]][fIdx];
      if (val < minVal) minVal = val;
      if (val > maxVal) maxVal = val;
    }
    if (maxVal - minVal < 1e-6) continue;

    // Evaluate 10 quantile-like candidate thresholds for rapid, accurate CART splits
    const steps = 10;
    for (let s = 1; s < steps; s++) {
      const threshold = minVal + ((maxVal - minVal) * s) / steps;
      let leftOnes = 0;
      let leftCount = 0;
      for (let i = 0; i < total; i++) {
        const idx = indices[i];
        if (vectors[idx][fIdx] <= threshold) {
          leftCount++;
          leftOnes += labels[idx];
        }
      }
      const rightCount = total - leftCount;
      if (leftCount === 0 || rightCount === 0) continue;

      const rightOnes = ones - leftOnes;
      const weightedGini =
        (leftCount / total) * giniImpurity(leftOnes, leftCount) +
        (rightCount / total) * giniImpurity(rightOnes, rightCount);

      if (weightedGini < bestGini) {
        bestGini = weightedGini;
        bestFeature = fIdx;
        bestThreshold = threshold;
      }
    }
  }

  if (bestFeature === -1) {
    return { isLeaf: true, prediction: majority };
  }

  const leftIndices: number[] = [];
  const rightIndices: number[] = [];
  for (let i = 0; i < total; i++) {
    const idx = indices[i];
    if (vectors[idx][bestFeature] <= bestThreshold) {
      leftIndices.push(idx);
    } else {
      rightIndices.push(idx);
    }
  }

  if (leftIndices.length === 0 || rightIndices.length === 0) {
    return { isLeaf: true, prediction: majority };
  }

  return {
    isLeaf: false,
    featureIndex: bestFeature,
    threshold: Number(bestThreshold.toFixed(4)),
    left: buildTree(vectors, labels, leftIndices, depth + 1, maxDepth, minSamplesSplit, rng),
    right: buildTree(vectors, labels, rightIndices, depth + 1, maxDepth, minSamplesSplit, rng),
  };
}

function evalTree(node: TreeNode, vec: number[]): 0 | 1 {
  let curr = node;
  while (!curr.isLeaf) {
    if (vec[curr.featureIndex!] <= curr.threshold!) {
      curr = curr.left!;
    } else {
      curr = curr.right!;
    }
  }
  return curr.prediction!;
}

export function trainRandomForest(
  samples: LabeledSample[],
  sourceLabel: string,
  nTrees = 50,
  maxDepth = 7
): RandomForestModel {
  const tStart = performance.now();
  const rng = createRng(42 + samples.length);

  // Shuffle indices for 80/20 train-test split
  const allIndices = Array.from({ length: samples.length }, (_, i) => i);
  for (let i = allIndices.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [allIndices[i], allIndices[j]] = [allIndices[j], allIndices[i]];
  }

  const splitPoint = Math.floor(samples.length * 0.8);
  const trainIndices = allIndices.slice(0, splitPoint);
  const testIndices = allIndices.slice(splitPoint);

  const vectors = samples.map(sampleToVector);
  const labels = samples.map((s) => s.failure);

  const trees: TreeNode[] = [];
  for (let t = 0; t < nTrees; t++) {
    // Bootstrap sample from trainIndices
    const bag: number[] = [];
    for (let i = 0; i < trainIndices.length; i++) {
      const pick = trainIndices[Math.floor(rng() * trainIndices.length)];
      bag.push(pick);
    }
    trees.push(buildTree(vectors, labels, bag, 0, maxDepth, 6, rng));
  }

  const scoreSet = (idxList: number[]) => {
    let correct = 0;
    let tp = 0;
    let fp = 0;
    let fn = 0;
    for (const idx of idxList) {
      const vec = vectors[idx];
      let votes = 0;
      for (let t = 0; t < trees.length; t++) {
        votes += evalTree(trees[t], vec);
      }
      const pred: 0 | 1 = votes * 2 >= trees.length ? 1 : 0;
      const actual = labels[idx];
      if (pred === actual) correct++;
      if (pred === 1 && actual === 1) tp++;
      if (pred === 1 && actual === 0) fp++;
      if (pred === 0 && actual === 1) fn++;
    }
    const accuracy = idxList.length ? (correct / idxList.length) * 100 : 0;
    const precision = tp + fp > 0 ? (tp / (tp + fp)) * 100 : 100;
    const recall = tp + fn > 0 ? (tp / (tp + fn)) * 100 : 100;
    return { accuracy, precision, recall };
  };

  const trainScores = scoreSet(trainIndices);
  const testScores = scoreSet(testIndices);
  const totalFailures = labels.reduce<number>((acc, l) => acc + l, 0);

  const tEnd = performance.now();

  const serializedString = JSON.stringify(trees);
  const serializedBytes = new Blob([serializedString]).size;

  return {
    id: `rf50-${Math.random().toString(36).slice(2, 7)}`,
    trainedAt: new Date().toLocaleTimeString(),
    sourceLabel,
    nTrees,
    maxDepth,
    sampleCount: samples.length,
    failureRatePct: Number(((totalFailures / samples.length) * 100).toFixed(1)),
    trainAccuracyPct: Number(trainScores.accuracy.toFixed(1)),
    testAccuracyPct: Number(testScores.accuracy.toFixed(1)),
    testPrecisionPct: Number(testScores.precision.toFixed(1)),
    testRecallPct: Number(testScores.recall.toFixed(1)),
    trainingDurationMs: Number((tEnd - tStart).toFixed(1)),
    serializedBytes,
    trees,
    featureNames: FEATURE_NAMES,
  };
}

export function predictWithForest(
  model: RandomForestModel,
  reading: RawReading
): PredictionResult {
  const t0 = performance.now();
  const features = engineerFeatures(reading);
  const vec = sampleToVector({ ...reading, ...features });

  const treeVotes: (0 | 1)[] = new Array(model.trees.length);
  let failureVoteCount = 0;

  for (let i = 0; i < model.trees.length; i++) {
    const v = evalTree(model.trees[i], vec);
    treeVotes[i] = v;
    failureVoteCount += v;
  }

  const probability = failureVoteCount / model.trees.length;
  const status: PredictionResult['status'] =
    probability >= 0.5 ? 'FAILURE_LIKELY' : 'HEALTHY';

  const t1 = performance.now();
  const latencyMs = Number(Math.max(0.04, t1 - t0).toFixed(3));

  // Diagnostic attribution explaining why features triggered the forest
  let likelyCause = 'All mechanical parameters within nominal operating envelope';
  if (status === 'FAILURE_LIKELY') {
    const triggers: string[] = [];
    if (features.tempDiffK < 8.6 && reading.rotationalSpeedRpm < 1380) {
      triggers.push(`Heat Dissipation Fault (ΔT=${features.tempDiffK} K < 8.6 K at ${reading.rotationalSpeedRpm} rpm)`);
    }
    if (features.powerW > 9000 || features.powerW < 3500) {
      triggers.push(`Power Anomaly (P=${features.powerW} W outside 3500–9000 W band)`);
    }
    if (features.torqueWearNmMin > 11000) {
      triggers.push(`Overstrain (Torque×Wear=${features.torqueWearNmMin.toLocaleString()} > 11,000 Nm·min)`);
    }
    if (reading.toolWearMin >= 210) {
      triggers.push(`Tool Wear Critical (${reading.toolWearMin} min)`);
    }
    likelyCause =
      triggers.length > 0
        ? triggers.join(' · ')
        : 'Combined multi-feature boundary crossed in Random Forest trees';
  }

  return {
    status,
    probability,
    failureVoteCount,
    treeVotes,
    latencyMs,
    features,
    likelyCause,
  };
}

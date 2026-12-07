# EdgePulse IIoT — Edge Analytics in Industrial IoT

An interactive Industrial IoT (IIoT) predictive maintenance and edge analytics workbench demonstrating how local on-device machine learning inference compares against streaming raw sensor telemetry to the cloud.

## Overview

Industrial machinery telemetry can generate continuous high-frequency payloads across an entire factory floor. Instead of transmitting every raw sensor reading over the network, **EdgePulse IIoT** runs feature engineering and a **50-tree Random Forest classifier** locally at the edge to detect likely machine failures in real time and transmit only failure alerts and periodic summary packets.

## Key Features

- **Real-Time Telemetry Workbench (`src/components/WorkbenchSection.tsx`)**
  - Simulates 1 Hz (or 5 Hz) machine sensor streams with 5 raw inputs: air temperature (K), process temperature (K), rotational speed (rpm), torque (Nm), and tool wear (min).
  - Includes operating condition presets (`Nominal Run`, `Heat Fault`, `Power Overload`, `Overstrain`, `Tool Wear`) as well as manual controls and auto-drift simulation.
- **On-Device Feature Engineering & 50-Tree Random Forest (`src/ml/randomForest.ts`)**
  - Computes engineered mechanical features locally: temperature difference (ΔT), mechanical power (W), and torque × wear (Nm·min).
  - Trains a 50-tree Random Forest (`maxDepth = 7`) in-browser on synthetic AI4I data (1,600 samples) or an uploaded UCI AI4I 2020 dataset CSV (`ai4i2020.csv`).
  - Reports per-reading `HEALTHY` / `FAILURE_LIKELY` predictions, tree-vote probabilities, inference latency (ms), and serialized model footprint (KB).
- **Six-Step Edge Pipeline & Performance Log (`src/components/WorkflowStepsSection.tsx`)**
  - Walks through data preparation, local edge server reload, virtual machine streaming, feature creation, local failure detection, and latency/footprint evaluation.
- **Bandwidth Lab (`src/components/BandwidthLabSection.tsx`)**
  - Compares raw telemetry payload sizes against alert + periodic summary edge transmission, projects fleet-wide bandwidth savings across multiple machines and time windows, and exports session logs as CSV (`edgepulse_bandwidth_log.csv`).
- **Companion Python Edge Scripts (`src/components/PythonSourceSection.tsx`, `src/data/pythonTemplates.ts`)**
  - View, copy, or download `train.py`, `edge_server.py`, and `simulate.py` to run the same workflow locally with Python.

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite
- **Styling & Icons:** Tailwind CSS v4, Lucide React
- **ML Engine:** Custom TypeScript 50-tree Random Forest implementation (`src/ml/randomForest.ts`)

## Getting Started

### Prerequisites

- Node.js
- npm

### Run Locally

1. Install dependencies:
   ```bash
   npm install
   ```
2. Start the development server:
   ```bash
   npm run dev
   ```
   The app runs on `http://localhost:3000`.

### Build & Type Check

```bash
npm run lint     # TypeScript type check (tsc --noEmit)
npm run build    # Production bundle (vite build)
npm run preview  # Preview production build
```

## Project Structure

```text
.
├── index.html
├── package.json
├── tsconfig.json
├── vite.config.ts
└── src/
    ├── App.tsx
    ├── main.tsx
    ├── index.css
    ├── components/
    │   ├── AboutProjectSection.tsx
    │   ├── BandwidthLabSection.tsx
    │   ├── PythonSourceSection.tsx
    │   ├── TopBar.tsx
    │   ├── WorkbenchSection.tsx
    │   └── WorkflowStepsSection.tsx
    ├── data/
    │   └── pythonTemplates.ts
    └── ml/
        └── randomForest.ts
```

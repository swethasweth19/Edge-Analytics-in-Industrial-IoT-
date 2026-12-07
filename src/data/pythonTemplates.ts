export interface PythonScriptFile {
  filename: string;
  stepLabel: string;
  description: string;
  code: string;
}

export const PYTHON_SCRIPTS: PythonScriptFile[] = [
  {
    filename: 'train.py',
    stepLabel: 'Step 1 — Prepare the data & train 50-tree Random Forest',
    description:
      'Loads UCI ai4i2020.csv if present in the working directory; otherwise generates synthetic machine telemetry, engineers temperature difference, power, and torque × wear, trains a 50-tree RandomForestClassifier, and records model file size.',
    code: `import os
import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestClassifier
from sklearn.model_selection import train_test_split
from sklearn.metrics import classification_report, accuracy_score

MODEL_PATH = "edge_rf_model.joblib"
CSV_PATH = "ai4i2020.csv"

def add_edge_features(df: pd.DataFrame) -> pd.DataFrame:
    df = df.copy()
    df["temp_diff"] = df["Process temperature [K]"] - df["Air temperature [K]"]
    omega = df["Rotational speed [rpm]"] * (2.0 * np.pi / 60.0)
    df["power"] = df["Torque [Nm]"] * omega
    df["torque_wear"] = df["Torque [Nm]"] * df["Tool wear [min]"]
    return df

def generate_synthetic_data(n_samples: int = 3000, seed: int = 42) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    air_temp = rng.normal(300.0, 2.0, n_samples)
    temp_delta = rng.normal(10.0, 1.1, n_samples)
    rpm = np.clip(rng.normal(1538, 180, n_samples), 1150, 2900)
    torque = np.clip(rng.normal(40.0, 9.8, n_samples), 4.0, 82.0)
    wear = rng.integers(0, 250, n_samples)

    # Inject edge-case regimes so failure boundaries are well represented
    fault_mask = rng.random(n_samples) < 0.12
    temp_delta[fault_mask] = rng.uniform(6.0, 8.8, fault_mask.sum())
    rpm[fault_mask] = rng.uniform(1180, 1400, fault_mask.sum())
    torque[fault_mask] = rng.uniform(48, 72, fault_mask.sum())
    wear[fault_mask] = rng.integers(180, 250, fault_mask.sum())

    df = pd.DataFrame({
        "Air temperature [K]": air_temp,
        "Process temperature [K]": air_temp + temp_delta,
        "Rotational speed [rpm]": rpm,
        "Torque [Nm]": torque,
        "Tool wear [min]": wear,
    })
    df = add_edge_features(df)

    hdf = (df["temp_diff"] < 8.6) & (df["Rotational speed [rpm]"] < 1380)
    pwf = (df["power"] < 3500) | (df["power"] > 9000)
    osf = df["torque_wear"] > 11000
    twf = df["Tool wear [min]"] >= 225
    df["Machine failure"] = (hdf | pwf | osf | twf).astype(int)
    return df

def main():
    if os.path.exists(CSV_PATH):
        print(f"Loading real UCI dataset: {CSV_PATH}")
        df = pd.read_csv(CSV_PATH)
        df = add_edge_features(df)
    else:
        print("ai4i2020.csv not found — generating synthetic machine dataset...")
        df = generate_synthetic_data()

    feature_cols = [
        "Air temperature [K]",
        "Process temperature [K]",
        "Rotational speed [rpm]",
        "Torque [Nm]",
        "Tool wear [min]",
        "temp_diff",
        "power",
        "torque_wear",
    ]
    X = df[feature_cols]
    y = df["Machine failure"]

    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.2, random_state=42, stratify=y
    )

    model = RandomForestClassifier(n_estimators=50, random_state=42, n_jobs=-1)
    model.fit(X_train, y_train)

    preds = model.predict(X_test)
    acc = accuracy_score(y_test, preds)
    print(f"Validation Accuracy (50 trees): {acc * 100:.2f}%")
    print(classification_report(y_test, preds, target_names=["HEALTHY", "FAILURE_LIKELY"]))
    print("NOTE: High scores on synthetic data do not guarantee real factory generalization.")

    joblib.dump(model, MODEL_PATH, compress=3)
    size_kb = os.path.getsize(MODEL_PATH) / 1024.0
    print(f"Saved {MODEL_PATH} ({size_kb:.2f} KB)")

if __name__ == "__main__":
    main()`,
  },
  {
    filename: 'edge_server.py',
    stepLabel: 'Step 2, 4, 5 & 6 — Edge inference server & byte tracker',
    description:
      'Loads edge_rf_model.joblib locally, receives raw sensor payloads, computes temp_diff, power, and torque_wear on the edge, classifies HEALTHY vs FAILURE_LIKELY with probability, and measures processing latency in ms.',
    code: `import json
import math
import os
import time
from http.server import BaseHTTPRequestHandler, HTTPServer
import joblib
import numpy as np

MODEL_PATH = "edge_rf_model.joblib"
SUMMARY_INTERVAL = 60  # seconds

model = joblib.load(MODEL_PATH)
model_size_kb = os.path.getsize(MODEL_PATH) / 1024.0
print(f"Loaded {MODEL_PATH} ({model_size_kb:.2f} KB, {model.n_estimators} trees)")

stats = {
    "readings": 0,
    "failures": 0,
    "bytes_forward_all": 0,
    "bytes_alerts_summaries": 0,
}

class EdgeHandler(BaseHTTPRequestHandler):
    def do_POST(self):
        if self.path != "/ingest":
            self.send_response(404)
            self.end_headers()
            return

        length = int(self.headers.get("Content-Length", 0))
        raw_body = self.rfile.read(length)
        reading = json.loads(raw_body.decode("utf-8"))

        t0 = time.perf_counter()

        # Step 4: Create engineered features at the edge
        air_t = reading["air_temp_k"]
        proc_t = reading["process_temp_k"]
        rpm = reading["rotational_speed_rpm"]
        torque = reading["torque_nm"]
        wear = reading["tool_wear_min"]

        temp_diff = proc_t - air_t
        power = torque * (rpm * 2.0 * math.pi / 60.0)
        torque_wear = torque * wear

        X = np.array([[air_t, proc_t, rpm, torque, wear, temp_diff, power, torque_wear]])

        # Step 5: Detect failures locally
        prob_failure = float(model.predict_proba(X)[0][1])
        label = "FAILURE_LIKELY" if prob_failure >= 0.5 else "HEALTHY"

        # Step 6: Measure processing latency in milliseconds
        latency_ms = (time.perf_counter() - t0) * 1000.0

        # Bandwidth accounting (Forward All vs Alerts + Summaries)
        stats["readings"] += 1
        stats["bytes_forward_all"] += len(raw_body)

        if label == "FAILURE_LIKELY":
            stats["failures"] += 1
            alert_payload = json.dumps({
                "alert": label,
                "prob": round(prob_failure, 3),
                "power": round(power, 1),
                "torque_wear": round(torque_wear, 1),
            }).encode("utf-8")
            stats["bytes_alerts_summaries"] += len(alert_payload)

        if stats["readings"] % SUMMARY_INTERVAL == 0:
            summary_payload = json.dumps({
                "window_readings": SUMMARY_INTERVAL,
                "failures": stats["failures"],
                "avg_wear": wear,
            }).encode("utf-8")
            stats["bytes_alerts_summaries"] += len(summary_payload)

        print(
            f"[{stats['readings']:04d}] {label:<14} p={prob_failure:.2f} | "
            f"dT={temp_diff:.1f}K P={power:.0f}W TxW={torque_wear:.0f} | "
            f"{latency_ms:.3f} ms | Raw={stats['bytes_forward_all']}B vs Edge={stats['bytes_alerts_summaries']}B"
        )

        response = json.dumps({
            "status": label,
            "probability": round(prob_failure, 4),
            "latency_ms": round(latency_ms, 3),
            "model_size_kb": round(model_size_kb, 2),
        }).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(response)

    def log_message(self, format, *args):
        return  # Keep console telemetry clean

if __name__ == "__main__":
    server = HTTPServer(("127.0.0.1", 8000), EdgeHandler)
    print("Edge server listening on http://127.0.0.1:8000/ingest")
    server.serve_forever()`,
  },
  {
    filename: 'simulate.py',
    stepLabel: 'Step 3 — Virtual machine 1 Hz sensor publisher',
    description:
      'Publishes one set of raw machine sensor readings (air temp, process temp, rotational speed, torque, tool wear) every second to the local edge server.',
    code: `import json
import random
import sys
import time
import urllib.request

EDGE_URL = "http://127.0.0.1:8000/ingest"

def run_machine():
    wear = 40
    tick = 0
    print("Virtual machine started — publishing 1 reading/second to edge server...")
    while True:
        tick += 1
        wear = min(250, wear + (1 if tick % 5 == 0 else 0))

        # Periodically inject realistic industrial fault drift
        inject_fault = (tick % 25 >= 18)
        air_temp = round(random.gauss(300.5, 0.8), 2)
        temp_delta = random.uniform(6.4, 8.1) if inject_fault else random.uniform(9.4, 11.2)
        process_temp = round(air_temp + temp_delta, 2)
        rpm = random.randint(1220, 1340) if inject_fault else random.randint(1450, 1680)
        torque = round(random.uniform(54.0, 68.0) if inject_fault else random.uniform(34.0, 46.0), 1)

        payload = json.dumps({
            "air_temp_k": air_temp,
            "process_temp_k": process_temp,
            "rotational_speed_rpm": rpm,
            "torque_nm": torque,
            "tool_wear_min": wear,
        }).encode("utf-8")

        req = urllib.request.Request(
            EDGE_URL,
            data=payload,
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=2) as resp:
            res = json.loads(resp.read().decode("utf-8"))
            print(f"Sent {len(payload)}B -> {res['status']} ({res['probability']*100:.1f}%) in {res['latency_ms']} ms")

        time.sleep(1.0)

if __name__ == "__main__":
    target = sys.argv[1] if len(sys.argv) > 1 else "machine"
    if target == "machine":
        run_machine()
    else:
        print("Usage: python simulate.py machine")`,
  },
];

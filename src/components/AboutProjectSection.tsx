import React from 'react';

export const AboutProjectSection: React.FC = () => {
  return (
    <section
      id="about-project"
      className="max-w-[1360px] mx-auto px-6 py-12 border-t border-slate-200"
    >
      <div className="max-w-3xl mb-8">
        <p className="text-xs font-semibold text-sky-700 mb-1">
          Project Overview &amp; Architecture
        </p>
        <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 text-balance">
          About This Industrial IoT Edge Analytics Project
        </h2>
        <p className="mt-2 text-sm text-slate-600 leading-relaxed">
          This project demonstrates how industrial machinery can be monitored in real time by running machine learning directly on a local edge node instead of streaming every raw sensor reading to a remote cloud server.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="text-xs font-mono font-semibold text-slate-500 mb-2">
            01. Sensor Inputs &amp; Feature Creation
          </div>
          <h3 className="text-base font-semibold text-slate-900">
            Physical Signals at 1 Hz
          </h3>
          <p className="mt-2 text-sm text-slate-600 leading-relaxed">
            A virtual machine publishes five measurements every second: air temperature (K), process temperature (K), rotational speed (rpm), torque (Nm), and tool wear (min). Before classification, the edge node derives temperature difference (ΔT), mechanical power (τ · ω), and overstrain (torque × wear).
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="text-xs font-mono font-semibold text-slate-500 mb-2">
            02. Local 50-Tree Random Forest
          </div>
          <h3 className="text-base font-semibold text-slate-900">
            Sub-Millisecond Edge Inference
          </h3>
          <p className="mt-2 text-sm text-slate-600 leading-relaxed">
            Trained on synthetic data or the UCI AI4I 2020 dataset, an ensemble of 50 decision trees evaluates each reading locally and flags it as HEALTHY or FAILURE_LIKELY with an exact vote probability—raising alerts on the laptop even without cloud connectivity.
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="text-xs font-mono font-semibold text-slate-500 mb-2">
            03. Generalization &amp; Bandwidth Study
          </div>
          <h3 className="text-base font-semibold text-slate-900">
            Empirical Evaluation
          </h3>
          <p className="mt-2 text-sm text-slate-600 leading-relaxed">
            Students measure model file size (KB), inference latency (ms), and network payload savings when forwarding only failure alerts and periodic summaries rather than every raw reading—while examining why high synthetic accuracy does not guarantee real factory performance.
          </p>
        </div>
      </div>
    </section>
  );
};

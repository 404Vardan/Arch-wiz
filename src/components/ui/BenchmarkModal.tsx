import React, { useState } from 'react';
import { X, Gauge, Zap, BarChart3, Clock, TrendingUp, ShieldAlert } from 'lucide-react';
import { audio } from '../../utils/audio';
import { amdahlSpeedup, CACHE_MISS_PENALTY, executionTimeMs, pipelinedCpi } from '../../engine/performanceModel';
import { MISPREDICT_PENALTY } from '../../engine/pipelineModel';
import { useDialog, useScrollLock } from '../../utils/useModal';

interface BenchmarkModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const BenchmarkModal: React.FC<BenchmarkModalProps> = ({ isOpen, onClose }) => {
  const [instructionCount, setInstructionCount] = useState<number>(100000); // 100k instructions
  const [cacheMissRate, setCacheMissRate] = useState<number>(5); // 5%
  const [branchHazardRate, setBranchHazardRate] = useState<number>(10); // 10%
  const [amdahlFraction, setAmdahlFraction] = useState<number>(70); // 70% of execution enhanced
  const [amdahlSpeedupFactor, setAmdahlSpeedupFactor] = useState<number>(4); // 4x speedup on enhanced portion

  useDialog(isOpen, onClose);
  useScrollLock(isOpen);

  if (!isOpen) return null;

  // Single-Cycle: Tclk = 850 ps (0.85 ns), CPI = 1.0
  const singleCycleTimeNs = 0.85;
  const singleCycleCPI = 1.0;
  const singleCycleTotalMs = executionTimeMs(instructionCount, singleCycleCPI, singleCycleTimeNs);

  // Multi-Cycle: Tclk = 200 ps (0.20 ns), Average CPI = 4.2
  const multiCycleTimeNs = 0.20;
  const multiCycleCPI = 4.2;
  const multiCycleTotalMs = executionTimeMs(instructionCount, multiCycleCPI, multiCycleTimeNs);

  // 5-Stage Pipelined (with forwarding): Tclk = 220 ps (0.22 ns)
  const pipelinedCPI = pipelinedCpi(cacheMissRate, branchHazardRate);
  const pipelinedTimeNs = 0.22;
  const pipelinedTotalMs = executionTimeMs(instructionCount, pipelinedCPI, pipelinedTimeNs);

  // Speedup relative to Single-Cycle baseline
  const speedup = (singleCycleTotalMs / pipelinedTotalMs).toFixed(2);

  // Normalization for visual bars (max bar = 100%)
  const maxTime = Math.max(singleCycleTotalMs, multiCycleTotalMs, pipelinedTotalMs);

  // Amdahl's Law Interactive Model: Speedup = 1 / ((1 - f) + (f / s))
  const f = amdahlFraction / 100;
  const s = amdahlSpeedupFactor;
  const amdahlOverallSpeedup = amdahlSpeedup(f, s).toFixed(2);
  const amdahlTheoreticalMax = (1 / (1 - f)).toFixed(2);

  return (
    <div
      role="dialog"
      aria-label="Performance benchmark"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 100,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'rgba(5, 6, 8, 0.88)',
        backdropFilter: 'blur(16px)',
        padding: '20px'
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '980px',
          maxHeight: '92vh',
          background: 'var(--bg-secondary)',
          border: '1px solid rgba(255, 106, 0, 0.35)',
          boxShadow: '0 24px 60px rgba(0, 0, 0, 0.9), 0 0 35px rgba(255, 106, 0, 0.18)',
          borderRadius: '6px',
          overflowY: 'auto',
          display: 'flex',
          flexDirection: 'column'
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: '18px 28px',
            borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            background: 'rgba(255, 255, 255, 0.02)'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
            <div
              style={{
                width: '36px',
                height: '36px',
                background: 'rgba(255, 106, 0, 0.12)',
                border: '1px solid #ff6a00',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: '4px'
              }}
            >
              <Gauge size={18} color="#ff6a00" />
            </div>
            <div>
              <div
                style={{
                  fontFamily: "'Space Grotesk', sans-serif",
                  fontWeight: 700,
                  fontSize: '18px',
                  color: '#ffffff',
                  letterSpacing: '0.04em'
                }}
              >
                CPU PERFORMANCE BENCHMARK & AMDAHL'S LAW CALCULATOR
              </div>
              <div
                style={{
                  fontFamily: "'JetBrains Mono', monospace",
                  fontSize: '11px',
                  color: '#8b949e',
                  letterSpacing: '0.08em'
                }}
              >
                IRON LAW (T = I × CPI × t_clk) & AMDAHL'S LAW SPEEDUP MODEL
              </div>
            </div>
          </div>

          <button
            data-autofocus
            aria-label="Close"
            onClick={() => {
              audio.playClick();
              onClose();
            }}
            style={{
              background: 'none',
              border: 'none',
              color: '#8b949e',
              cursor: 'pointer',
              padding: '6px',
              display: 'flex',
              alignItems: 'center'
            }}
          >
            <X size={20} />
          </button>
        </div>

        {/* Modal Body */}
        <div style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '22px' }}>
          {/* Section 1: The Iron Law */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', color: '#ff6a00', fontWeight: 600 }}>
              SECTION 1: THE IRON LAW OF PROCESSOR PERFORMANCE (T = I × CPI × t_clk)
            </div>

            {/* Tuning Sliders */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
                gap: '16px',
                background: 'rgba(0, 0, 0, 0.3)',
                padding: '16px',
                borderRadius: '4px',
                border: '1px solid rgba(255, 255, 255, 0.08)'
              }}
            >
              {/* Instruction Count */}
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
                  <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', color: '#8b949e' }}>
                    INSTRUCTION COUNT (I)
                  </span>
                  <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '12px', color: '#ff6a00', fontWeight: 600 }}>
                    {instructionCount.toLocaleString()}
                  </span>
                </div>
                <input
                  type="range"
                  min="10000"
                  max="500000"
                  step="10000"
                  aria-label="Instruction count"
                  value={instructionCount}
                  onChange={(e) => setInstructionCount(Number(e.target.value))}
                  style={{ width: '100%', accentColor: '#ff6a00' }}
                />
              </div>

              {/* Cache Miss Rate */}
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
                  <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', color: '#8b949e' }}>
                    CACHE MISS RATE (%)
                  </span>
                  <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '12px', color: '#38bdf8', fontWeight: 600 }}>
                    {cacheMissRate}%
                  </span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="25"
                  step="1"
                  aria-label="Cache miss rate"
                  value={cacheMissRate}
                  onChange={(e) => setCacheMissRate(Number(e.target.value))}
                  style={{ width: '100%', accentColor: '#38bdf8' }}
                />
              </div>

              {/* Branch Misprediction Rate */}
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
                  <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', color: '#8b949e' }}>
                    BRANCH MISPREDICT RATE (%)
                  </span>
                  <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '12px', color: '#e5a93c', fontWeight: 600 }}>
                    {branchHazardRate}%
                  </span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="30"
                  step="2"
                  aria-label="Branch mispredict rate"
                  value={branchHazardRate}
                  onChange={(e) => setBranchHazardRate(Number(e.target.value))}
                  style={{ width: '100%', accentColor: '#e5a93c' }}
                />
              </div>
            </div>

            <div style={{ fontFamily: "'Inter', sans-serif", fontSize: '11px', color: '#8b949e', lineHeight: 1.5 }}>
              Both rates are a share of all instructions and affect the pipelined design only: CPI = 1 + mispredicts × {MISPREDICT_PENALTY} cycles + misses × {CACHE_MISS_PENALTY} cycles. The other two datapaths assume ideal memory.
            </div>

            {/* Comparative Results Matrix */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  fontFamily: "'JetBrains Mono', monospace",
                  fontSize: '11px',
                  color: '#8b949e'
                }}
              >
                <span>DATAPATH TIMING COMPARISON</span>
                <span>
                  PIPELINE SPEEDUP VS SINGLE-CYCLE: <strong style={{ color: '#ff6a00', fontSize: '14px' }}>{speedup}x</strong>
                </span>
              </div>

              {/* Architecture 1: Single-Cycle */}
              <div
                style={{
                  background: 'rgba(255, 255, 255, 0.02)',
                  border: '1px solid rgba(255, 255, 255, 0.08)',
                  padding: '12px 14px',
                  borderRadius: '4px'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
                  <div>
                    <span style={{ fontFamily: "'Space Grotesk', sans-serif", fontWeight: 700, fontSize: '13px', color: '#ffffff' }}>
                      1. Single-Cycle Datapath
                    </span>
                    <span style={{ marginLeft: '10px', fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', color: '#8b949e' }}>
                      t_clk = 850 ps (1.18 GHz) | CPI = 1.00
                    </span>
                  </div>
                  <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '12px', fontWeight: 600, color: '#f87171' }}>
                    {singleCycleTotalMs.toFixed(3)} ms
                  </div>
                </div>
                <div style={{ width: '100%', height: '6px', background: 'rgba(255, 255, 255, 0.06)', borderRadius: '3px', overflow: 'hidden' }}>
                  <div
                    style={{
                      width: `${(singleCycleTotalMs / maxTime) * 100}%`,
                      height: '100%',
                      background: '#f87171',
                      borderRadius: '3px',
                      transition: 'width 0.2s ease'
                    }}
                  />
                </div>
              </div>

              {/* Architecture 2: Multi-Cycle */}
              <div
                style={{
                  background: 'rgba(255, 255, 255, 0.02)',
                  border: '1px solid rgba(255, 255, 255, 0.08)',
                  padding: '12px 14px',
                  borderRadius: '4px'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
                  <div>
                    <span style={{ fontFamily: "'Space Grotesk', sans-serif", fontWeight: 700, fontSize: '13px', color: '#ffffff' }}>
                      2. Multi-Cycle Datapath
                    </span>
                    <span style={{ marginLeft: '10px', fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', color: '#8b949e' }}>
                      t_clk = 200 ps (5.00 GHz) | CPI = 4.20
                    </span>
                  </div>
                  <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '12px', fontWeight: 600, color: '#e5a93c' }}>
                    {multiCycleTotalMs.toFixed(3)} ms
                  </div>
                </div>
                <div style={{ width: '100%', height: '6px', background: 'rgba(255, 255, 255, 0.06)', borderRadius: '3px', overflow: 'hidden' }}>
                  <div
                    style={{
                      width: `${(multiCycleTotalMs / maxTime) * 100}%`,
                      height: '100%',
                      background: '#e5a93c',
                      borderRadius: '3px',
                      transition: 'width 0.2s ease'
                    }}
                  />
                </div>
              </div>

              {/* Architecture 3: 5-Stage Pipelined */}
              <div
                style={{
                  background: 'rgba(255, 106, 0, 0.08)',
                  border: '1px solid #ff6a00',
                  padding: '12px 14px',
                  borderRadius: '4px'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
                  <div>
                    <span style={{ fontFamily: "'Space Grotesk', sans-serif", fontWeight: 700, fontSize: '13px', color: '#ff6a00' }}>
                      3. 5-Stage Pipelined (With Forwarding & Cache Model)
                    </span>
                    <span style={{ marginLeft: '10px', fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', color: '#d0d7de' }}>
                      t_clk = 220 ps (4.55 GHz) | Effective CPI = {pipelinedCPI.toFixed(2)}
                    </span>
                  </div>
                  <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '13px', fontWeight: 700, color: '#ff6a00' }}>
                    {pipelinedTotalMs.toFixed(3)} ms
                  </div>
                </div>
                <div style={{ width: '100%', height: '6px', background: 'rgba(255, 255, 255, 0.06)', borderRadius: '3px', overflow: 'hidden' }}>
                  <div
                    style={{
                      width: `${(pipelinedTotalMs / maxTime) * 100}%`,
                      height: '100%',
                      background: '#ff6a00',
                      borderRadius: '3px',
                      transition: 'width 0.2s ease'
                    }}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Section 2: Amdahl's Law Calculator */}
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '12px',
              background: 'rgba(56, 189, 248, 0.04)',
              border: '1px solid rgba(56, 189, 248, 0.2)',
              padding: '16px',
              borderRadius: '4px'
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
              <div>
                <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', color: '#38bdf8', fontWeight: 600 }}>
                  SECTION 2: AMDAHL'S LAW SPEEDUP CALCULATOR
                </div>
                <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', color: '#8b949e', marginTop: '2px' }}>
                  Speedup = 1 / ((1 - f) + (f / s))
                </div>
              </div>

              <div style={{ textAlign: 'right' }}>
                <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', color: '#8b949e' }}>OVERALL SPEEDUP: </span>
                <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '18px', fontWeight: 700, color: '#38bdf8' }}>
                  {amdahlOverallSpeedup}x
                </span>
                <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', color: '#8b949e', marginLeft: '8px' }}>
                  (Theoretical Limit: {amdahlTheoreticalMax}x)
                </span>
              </div>
            </div>

            {/* Visual Stacked Execution Bar Comparison */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: "'JetBrains Mono', monospace", fontSize: '10px', color: '#8b949e' }}>
                <span>EXECUTION TIME FRACTION BREAKDOWN</span>
                <span>BASELINE (100%) vs ACCELERATED ({((1 - f) * 100 + (f / s) * 100).toFixed(1)}%)</span>
              </div>

              {/* Baseline Bar */}
              <div style={{ display: 'flex', height: '14px', borderRadius: '3px', overflow: 'hidden', border: '1px solid rgba(255, 255, 255, 0.1)' }}>
                <div
                  style={{
                    width: `${amdahlFraction}%`,
                    background: '#38bdf8',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '10px',
                    fontFamily: "'JetBrains Mono', monospace",
                    color: '#000000',
                    fontWeight: 700
                  }}
                  title={`Enhanced Portion: ${amdahlFraction}%`}
                >
                  {amdahlFraction >= 15 && `ENHANCED (${amdahlFraction}%)`}
                </div>
                <div
                  style={{
                    width: `${100 - amdahlFraction}%`,
                    background: '#64748b',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '10px',
                    fontFamily: "'JetBrains Mono', monospace",
                    color: '#ffffff',
                    fontWeight: 600
                  }}
                  title={`Unenhanced Portion: ${100 - amdahlFraction}%`}
                >
                  {amdahlFraction <= 80 && `UNENHANCED (${100 - amdahlFraction}%)`}
                </div>
              </div>

              {/* Accelerated Bar */}
              <div style={{ display: 'flex', height: '14px', borderRadius: '3px', overflow: 'hidden', border: '1px solid rgba(56, 189, 248, 0.4)', background: 'rgba(0,0,0,0.3)' }}>
                <div
                  style={{
                    width: `${(f / s) * 100}%`,
                    background: '#22c55e',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '10px',
                    fontFamily: "'JetBrains Mono', monospace",
                    color: '#000000',
                    fontWeight: 700
                  }}
                  title={`Accelerated time: ${((f / s) * 100).toFixed(1)}%`}
                >
                  {((f / s) * 100) > 8 ? `${((f / s) * 100).toFixed(1)}%` : ''}
                </div>
                <div
                  style={{
                    width: `${(1 - f) * 100}%`,
                    background: '#64748b',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '10px',
                    fontFamily: "'JetBrains Mono', monospace",
                    color: '#ffffff',
                    fontWeight: 600
                  }}
                  title={`Unchanged time: ${((1 - f) * 100).toFixed(1)}%`}
                >
                  {(1 - f) * 100 > 8 ? `UNENHANCED (${100 - amdahlFraction}%)` : ''}
                </div>
              </div>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                gap: '16px'
              }}
            >
              {/* Fraction Enhanced f */}
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
                  <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', color: '#8b949e' }}>
                    ENHANCED FRACTION f (%)
                  </span>
                  <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', color: '#38bdf8', fontWeight: 600 }}>
                    {amdahlFraction}% (f = {f.toFixed(2)})
                  </span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="95"
                  step="5"
                  aria-label="Enhanced fraction"
                  value={amdahlFraction}
                  onChange={(e) => setAmdahlFraction(Number(e.target.value))}
                  style={{ width: '100%', accentColor: '#38bdf8' }}
                />
              </div>

              {/* Speedup on fraction s */}
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
                  <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', color: '#8b949e' }}>
                    ACCELERATOR SPEEDUP FACTOR s
                  </span>
                  <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', color: '#38bdf8', fontWeight: 600 }}>
                    {amdahlSpeedupFactor}x
                  </span>
                </div>
                <input
                  type="range"
                  min="1"
                  max="16"
                  step="1"
                  aria-label="Accelerator speedup factor"
                  value={amdahlSpeedupFactor}
                  onChange={(e) => setAmdahlSpeedupFactor(Number(e.target.value))}
                  style={{ width: '100%', accentColor: '#38bdf8' }}
                />
              </div>
            </div>

            <div style={{ fontFamily: "'Inter', sans-serif", fontSize: '11px', color: '#8b949e', lineHeight: 1.4 }}>
              <strong>Amdahl's Principle:</strong> The overall system speedup is strictly bounded by the proportion of time spent executing the unenhanced task portion: <strong style={{ color: '#ffffff' }}>{amdahlTheoreticalMax}x max</strong> (<span style={{ fontFamily: "'JetBrains Mono', monospace" }}>1 / (1 - {f.toFixed(2)})</span>).
            </div>

            {/* Explicit Pedagogical Disclaimer */}
            <div
              style={{
                fontFamily: "'JetBrains Mono', monospace",
                fontSize: '10px',
                color: '#8b949e',
                borderTop: '1px solid rgba(255, 255, 255, 0.06)',
                paddingTop: '6px'
              }}
            >
              * Educational Notice: Theoretical architectural models for Computer Organization & Architecture learning. Values are mathematically computed from user parameters, not physical silicon benchmark measurements.
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

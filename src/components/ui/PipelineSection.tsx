import React, { useState } from 'react';
import { SkipForward, Layers, Zap, AlertTriangle, ShieldCheck, GitBranch, RefreshCw, CheckCircle2, XCircle, ArrowRight } from 'lucide-react';
import { isZoneActive } from '../../data/sceneZones';
import {
  BranchOutcome,
  BranchState,
  HazardMode,
  MISPREDICT_PENALTY,
  nextBranchState,
  PIPELINE_TIMELINES,
  predictBranch
} from '../../engine/pipelineModel';
import { audio } from '../../utils/audio';

interface PipelineSectionProps {
  scrollProgress: number;
  isInspectorOpen?: boolean;
}

type PipelineTab = 'DATA_HAZARDS' | 'BRANCH_PREDICTOR';

const INSTRUCTIONS: Record<HazardMode, { label: string; color: string }[]> = {
  IDEAL: [
    { label: 'I1: ADD x1, x2, x3', color: '#ff8533' },
    { label: 'I2: SUB x4, x9, x5', color: '#38bdf8' },
    { label: 'I3: AND x6, x7, x8', color: '#9aa3af' }
  ],
  STALL: [
    { label: 'I1: ADD x1, x2, x3', color: '#ff8533' },
    { label: 'I2: SUB x4, x1, x5', color: '#38bdf8' },
    { label: 'I3: AND x6, x7, x8', color: '#9aa3af' }
  ],
  FORWARDING: [
    { label: 'I1: ADD x1, x2, x3', color: '#ff8533' },
    { label: 'I2: SUB x4, x1, x5', color: '#38bdf8' },
    { label: 'I3: AND x6, x7, x8', color: '#9aa3af' }
  ]
};

interface BranchHistoryItem {
  id: number;
  fromState: BranchState;
  toState: BranchState;
  action: BranchOutcome;
  predicted: BranchOutcome;
  hit: boolean;
}

export const PipelineSection: React.FC<PipelineSectionProps> = ({ scrollProgress, isInspectorOpen = false }) => {
  // Mutually exclusive scene zone check: strictly active in PIPELINE zone (0.89 to 0.95)
  const isVisible = isZoneActive(scrollProgress, 'PIPELINE') && !isInspectorOpen;

  const [activeTab, setActiveTab] = useState<PipelineTab>('DATA_HAZARDS');
  const [hazardMode, setHazardMode] = useState<HazardMode>('FORWARDING');
  const [cycleNum, setCycleNum] = useState<number>(4);

  // Branch Predictor State
  const [branchState, setBranchState] = useState<BranchState>(3); // Default Strongly Taken (11)
  const [branchHistory, setBranchHistory] = useState<BranchHistoryItem[]>([]);
  const [stats, setStats] = useState({
    total: 0,
    hits: 0,
    flushes: 0,
    cyclesPenalized: 0
  });

  if (!isVisible) return null;

  const timeline = PIPELINE_TIMELINES[hazardMode];
  const cycles = timeline[0].map((_, i) => i + 1);
  const laneColumns = `minmax(118px, 1.6fr) repeat(${cycles.length}, minmax(38px, 1fr))`;

  const handleCycleChange = (c: number) => {
    audio.playClockTick();
    setCycleNum(c);
  };

  const handleAdvance = () => {
    audio.playClockTick();
    setCycleNum((prev) => (prev >= cycles.length ? 1 : prev + 1));
  };

  const handleModeChange = (mode: HazardMode) => {
    audio.playClick();
    setHazardMode(mode);
    setCycleNum(mode === 'FORWARDING' ? 4 : 3);
  };

  const executeBranch = (outcome: BranchOutcome) => {
    const predicted = predictBranch(branchState);
    const isHit = predicted === outcome;

    if (isHit) {
      audio.playCacheHit();
    } else {
      audio.playCacheMiss();
    }

    const nextState = nextBranchState(branchState, outcome);

    setBranchState(nextState);

    setStats((prev) => ({
      total: prev.total + 1,
      hits: prev.hits + (isHit ? 1 : 0),
      flushes: prev.flushes + (isHit ? 0 : 1),
      cyclesPenalized: prev.cyclesPenalized + (isHit ? 0 : MISPREDICT_PENALTY)
    }));

    setBranchHistory((prev) => [
      {
        id: stats.total + 1,
        fromState: branchState,
        toState: nextState,
        action: outcome,
        predicted,
        hit: isHit
      },
      ...prev.slice(0, 3)
    ]);
  };

  const resetBranchPredictor = () => {
    audio.playClick();
    setBranchState(3);
    setStats({ total: 0, hits: 0, flushes: 0, cyclesPenalized: 0 });
    setBranchHistory([]);
  };

  const stateLabels = [
    { code: '00', name: 'STRONGLY NOT TAKEN', short: 'SNT', color: '#ef4444' },
    { code: '01', name: 'WEAKLY NOT TAKEN', short: 'WNT', color: '#f59e0b' },
    { code: '10', name: 'WEAKLY TAKEN', short: 'WT', color: '#38bdf8' },
    { code: '11', name: 'STRONGLY TAKEN', short: 'ST', color: '#22c55e' }
  ];

  return (
    <aside
      className="tech-panel edu-panel-dock"
      style={{
        position: 'fixed',
        left: '28px',
        bottom: '24px',
        width: '580px',
        maxWidth: 'calc(100vw - 56px)',
        maxHeight: 'calc(100vh - 100px)',
        zIndex: 40,
        borderRadius: '4px',
        padding: '20px',
        display: 'flex',
        flexDirection: 'column',
        gap: '12px',
        borderLeft: '3px solid #ff6a00',
        animation: 'fadeIn 0.25s ease-out',
        overflowY: 'auto'
      }}
    >
      {/* 1. Top Tab Selector */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
          paddingBottom: '8px'
        }}
      >
        <div style={{ display: 'flex', gap: '6px' }}>
          <button
            onClick={() => {
              audio.playClick();
              setActiveTab('DATA_HAZARDS');
            }}
            style={{
              padding: '5px 10px',
              background: activeTab === 'DATA_HAZARDS' ? 'rgba(255, 106, 0, 0.16)' : 'rgba(255, 255, 255, 0.03)',
              border: `1px solid ${activeTab === 'DATA_HAZARDS' ? '#ff6a00' : 'rgba(255, 255, 255, 0.08)'}`,
              color: activeTab === 'DATA_HAZARDS' ? '#ff6a00' : '#8b949e',
              fontFamily: "'JetBrains Mono', monospace",
              fontSize: '11px',
              fontWeight: 600,
              cursor: 'pointer',
              borderRadius: '2px',
              display: 'flex',
              alignItems: 'center',
              gap: '5px'
            }}
          >
            <Layers size={11} />
            PIPELINE LANES & FORWARDING
          </button>

          <button
            onClick={() => {
              audio.playClick();
              setActiveTab('BRANCH_PREDICTOR');
            }}
            style={{
              padding: '5px 10px',
              background: activeTab === 'BRANCH_PREDICTOR' ? 'rgba(255, 106, 0, 0.16)' : 'rgba(255, 255, 255, 0.03)',
              border: `1px solid ${activeTab === 'BRANCH_PREDICTOR' ? '#ff6a00' : 'rgba(255, 255, 255, 0.08)'}`,
              color: activeTab === 'BRANCH_PREDICTOR' ? '#ff6a00' : '#8b949e',
              fontFamily: "'JetBrains Mono', monospace",
              fontSize: '11px',
              fontWeight: 600,
              cursor: 'pointer',
              borderRadius: '2px',
              display: 'flex',
              alignItems: 'center',
              gap: '5px'
            }}
          >
            <GitBranch size={11} />
            2-BIT BRANCH PREDICTOR
          </button>
        </div>

        <div
          style={{
            padding: '3px 8px',
            background: 'rgba(255, 106, 0, 0.1)',
            border: '1px solid rgba(255, 106, 0, 0.3)',
            borderRadius: '2px',
            fontFamily: "'JetBrains Mono', monospace",
            fontSize: '10px',
            color: '#ff6a00',
            fontWeight: 700
          }}
        >
          {activeTab === 'DATA_HAZARDS' ? `CYCLE ${cycleNum} / ${cycles.length}` : '2-BIT FSM'}
        </div>
      </div>

      {/* TAB 1: DATA HAZARDS & PIPELINE LANES */}
      {activeTab === 'DATA_HAZARDS' && (
        <>
          {/* Header */}
          <div>
            <div
              style={{
                fontFamily: "'JetBrains Mono', monospace",
                fontSize: '10px',
                letterSpacing: '0.12em',
                color: '#ff6a00',
                textTransform: 'uppercase'
              }}
            >
              INSTRUCTION OVERLAP & HAZARD MITIGATION
            </div>
            <h2
              style={{
                fontFamily: "'Space Grotesk', sans-serif",
                fontSize: '20px',
                fontWeight: 700,
                color: '#ffffff',
                marginTop: '1px'
              }}
            >
              5-STAGE PIPELINE TIMING LANES
            </h2>
          </div>

          {/* Mode Selector */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(3, 1fr)',
              gap: '6px'
            }}
          >
            <button
              onClick={() => handleModeChange('IDEAL')}
              style={{
                padding: '6px',
                background: hazardMode === 'IDEAL' ? '#ff6a00' : 'rgba(255, 255, 255, 0.04)',
                color: hazardMode === 'IDEAL' ? '#000000' : '#ffffff',
                border: hazardMode === 'IDEAL' ? '1px solid #ff6a00' : '1px solid rgba(255, 255, 255, 0.08)',
                fontFamily: "'JetBrains Mono', monospace",
                fontSize: '10px',
                fontWeight: 700,
                cursor: 'pointer',
                borderRadius: '2px',
                textAlign: 'center'
              }}
            >
              1. IDEAL (CPI = 1.0)
            </button>

            <button
              onClick={() => handleModeChange('STALL')}
              style={{
                padding: '6px',
                background: hazardMode === 'STALL' ? '#ef4444' : 'rgba(255, 255, 255, 0.04)',
                color: hazardMode === 'STALL' ? '#ffffff' : '#ffffff',
                border: hazardMode === 'STALL' ? '1px solid #ef4444' : '1px solid rgba(255, 255, 255, 0.08)',
                fontFamily: "'JetBrains Mono', monospace",
                fontSize: '10px',
                fontWeight: 700,
                cursor: 'pointer',
                borderRadius: '2px',
                textAlign: 'center'
              }}
            >
              2. RAW STALLS (+2 NOPs)
            </button>

            <button
              onClick={() => handleModeChange('FORWARDING')}
              style={{
                padding: '6px',
                background: hazardMode === 'FORWARDING' ? '#ff6a00' : 'rgba(255, 255, 255, 0.04)',
                color: hazardMode === 'FORWARDING' ? '#000000' : '#ffffff',
                border: hazardMode === 'FORWARDING' ? '1px solid #ff6a00' : '1px solid rgba(255, 255, 255, 0.08)',
                fontFamily: "'JetBrains Mono', monospace",
                fontSize: '10px',
                fontWeight: 700,
                cursor: 'pointer',
                borderRadius: '2px',
                textAlign: 'center'
              }}
            >
              3. FORWARDING (BYPASS)
            </button>
          </div>

          {/* Explanatory Banner */}
          <div
            style={{
              padding: '8px 10px',
              background:
                hazardMode === 'FORWARDING'
                  ? 'rgba(34, 197, 94, 0.08)'
                  : hazardMode === 'STALL'
                  ? 'rgba(239, 68, 68, 0.08)'
                  : 'rgba(255, 255, 255, 0.02)',
              border: `1px solid ${
                hazardMode === 'FORWARDING'
                  ? 'rgba(34, 197, 94, 0.3)'
                  : hazardMode === 'STALL'
                  ? 'rgba(239, 68, 68, 0.3)'
                  : 'rgba(255, 255, 255, 0.08)'
              }`,
              borderRadius: '2px',
              display: 'flex',
              alignItems: 'center',
              gap: '8px'
            }}
          >
            {hazardMode === 'FORWARDING' ? (
              <ShieldCheck size={16} color="#4ade80" style={{ flexShrink: 0 }} />
            ) : hazardMode === 'STALL' ? (
              <AlertTriangle size={16} color="#f87171" style={{ flexShrink: 0 }} />
            ) : (
              <Zap size={16} color="#ff6a00" style={{ flexShrink: 0 }} />
            )}

            <div style={{ fontFamily: "'Inter', sans-serif", fontSize: '11px', color: '#cbd5e1', lineHeight: 1.45 }}>
              {hazardMode === 'FORWARDING' && (
                <>
                  <strong style={{ color: '#4ade80' }}>BYPASS HARDWARE ACTIVE:</strong> I1 computes x1 in Cycle 3. Forwarding unit routes <span style={{ fontFamily: "'JetBrains Mono', monospace", color: '#ff6a00' }}>EX/MEM.ALUOut → ALU input A</span> at Cycle 4, removing both stall cycles.
                </>
              )}
              {hazardMode === 'STALL' && (
                <>
                  <strong style={{ color: '#f87171' }}>READ-AFTER-WRITE (RAW) HAZARD:</strong> I2 needs x1. Because forwarding is disabled, I2 waits in Cycles 3 and 4 until I1 writes x1 back in Cycle 5, and I3 waits behind it. The last instruction finishes 2 cycles later.
                </>
              )}
              {hazardMode === 'IDEAL' && (
                <>
                  <strong style={{ color: '#ff6a00' }}>IDEAL EXECUTION:</strong> These instructions share no registers, so one enters every cycle. Once the pipeline is full, one finishes per cycle (CPI approaches 1.0).
                </>
              )}
            </div>
          </div>

          {/* Multi-Instruction Timing Lanes Diagram */}
          <div
            style={{
              background: 'rgba(0, 0, 0, 0.4)',
              padding: '10px',
              borderRadius: '3px',
              border: '1px solid rgba(255, 255, 255, 0.08)',
              display: 'flex',
              flexDirection: 'column',
              gap: '5px',
              overflowX: 'auto'
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', marginBottom: '2px' }}>
              <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '10px', color: '#8b949e', fontWeight: 700 }}>
                INSTRUCTIONS × CLOCK CYCLES
              </span>
              <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '10px', color: '#ff6a00' }}>
                CURRENT: CYCLE C{cycleNum}
              </span>
            </div>

            {/* Cycle Header Columns */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: laneColumns,
                gap: '3px',
                borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
                paddingBottom: '4px',
                textAlign: 'center'
              }}
            >
              <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '10px', color: '#8b949e', textAlign: 'left' }}>
                INSTRUCTION
              </div>
              {cycles.map((c) => (
                <div
                  key={c}
                  style={{
                    fontFamily: "'JetBrains Mono', monospace",
                    fontSize: '10px',
                    fontWeight: 700,
                    color: c === cycleNum ? '#ff6a00' : '#8b949e',
                    background: c === cycleNum ? 'rgba(255, 106, 0, 0.15)' : 'transparent',
                    padding: '2px 0',
                    borderRadius: '2px'
                  }}
                >
                  C{c}
                </div>
              ))}
            </div>

            {/* Instruction Rows */}
            {INSTRUCTIONS[hazardMode].map((inst, row) => (
              <div
                key={row}
                style={{
                  display: 'grid',
                  gridTemplateColumns: laneColumns,
                  gap: '3px',
                  alignItems: 'center'
                }}
              >
                <div
                  style={{
                    fontFamily: "'JetBrains Mono', monospace",
                    fontSize: '10px',
                    color: inst.color,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis'
                  }}
                  title={inst.label}
                >
                  {inst.label}
                </div>

                {cycles.map((c) => {
                  const cell = timeline[row][c - 1];
                  const isCurrentCycle = c === cycleNum;
                  const isActiveCell = isCurrentCycle && cell.kind !== 'empty';

                  return (
                    <div
                      key={c}
                      style={{
                        padding: '4px 2px',
                        textAlign: 'center',
                        borderRadius: '2px',
                        fontFamily: "'JetBrains Mono', monospace",
                        fontSize: '10px',
                        fontWeight: 700,
                        background: isActiveCell
                          ? cell.kind === 'stall'
                            ? '#ef4444'
                            : cell.kind === 'bypass'
                            ? '#22c55e'
                            : '#ff6a00'
                          : cell.kind === 'stall'
                          ? 'rgba(239, 68, 68, 0.18)'
                          : cell.kind === 'bypass'
                          ? 'rgba(34, 197, 94, 0.18)'
                          : cell.kind !== 'empty'
                          ? 'rgba(255, 255, 255, 0.04)'
                          : 'transparent',
                        color: isActiveCell
                          ? cell.kind === 'stall'
                            ? '#ffffff'
                            : '#000000'
                          : cell.kind === 'stall'
                          ? '#f87171'
                          : cell.kind === 'bypass'
                          ? '#4ade80'
                          : cell.kind !== 'empty'
                          ? '#d0d7de'
                          : '#475569',
                        border: `1px solid ${
                          isCurrentCycle
                            ? '#ff6a00'
                            : cell.kind === 'stall'
                            ? 'rgba(239, 68, 68, 0.3)'
                            : 'rgba(255, 255, 255, 0.05)'
                        }`,
                        boxShadow: isActiveCell ? '0 0 8px rgba(255, 106, 0, 0.4)' : 'none'
                      }}
                    >
                      {cell.text}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>

          {/* Forwarding Bypass Callout Banner (when forwarding mode) */}
          {hazardMode === 'FORWARDING' && (
            <div
              style={{
                padding: '6px 10px',
                background: 'rgba(34, 197, 94, 0.06)',
                border: '1px dashed #22c55e',
                borderRadius: '2px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                fontFamily: "'JetBrains Mono', monospace",
                fontSize: '10px'
              }}
            >
              <span style={{ color: '#8b949e' }}>RAW BYPASS ROUTE:</span>
              <span style={{ color: '#4ade80', fontWeight: 700 }}>
                I1 EX/MEM ──► mux ──► I2 ALU input A (0 stalls)
              </span>
            </div>
          )}

          {/* Cycle Step & Clock Advancement Controls */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
            <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
              {cycles.map((c) => (
                <button
                  key={c}
                  onClick={() => handleCycleChange(c)}
                  style={{
                    background: c === cycleNum ? '#ff6a00' : 'rgba(255, 255, 255, 0.04)',
                    border: `1px solid ${c === cycleNum ? '#ff6a00' : 'rgba(255, 255, 255, 0.08)'}`,
                    color: c === cycleNum ? '#000000' : '#ffffff',
                    padding: '4px 8px',
                    borderRadius: '2px',
                    cursor: 'pointer',
                    fontFamily: "'JetBrains Mono', monospace",
                    fontSize: '10px',
                    fontWeight: 700
                  }}
                >
                  C{c}
                </button>
              ))}
            </div>

            <button
              onClick={handleAdvance}
              className="btn-secondary"
              style={{ padding: '5px 10px', fontSize: '11px' }}
            >
              <SkipForward size={11} />
              <span>ADVANCE CLOCK</span>
            </button>
          </div>
        </>
      )}

      {/* TAB 2: 2-BIT SATURATING BRANCH PREDICTOR */}
      {activeTab === 'BRANCH_PREDICTOR' && (
        <>
          <div>
            <div
              style={{
                fontFamily: "'JetBrains Mono', monospace",
                fontSize: '10px',
                letterSpacing: '0.12em',
                color: '#ff6a00',
                textTransform: 'uppercase'
              }}
            >
              SPECULATIVE EXECUTION & CONTROL HAZARD RESOLUTION
            </div>
            <h2
              style={{
                fontFamily: "'Space Grotesk', sans-serif",
                fontSize: '20px',
                fontWeight: 700,
                color: '#ffffff',
                marginTop: '1px'
              }}
            >
              2-BIT SATURATING COUNTER PREDICTOR (FSM)
            </h2>
          </div>

          {/* 4-State Visual FSM Grid */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(4, 1fr)',
              gap: '6px'
            }}
          >
            {stateLabels.map((st, idx) => {
              const isActive = branchState === idx;
              const isPredictTaken = idx >= 2;

              return (
                <div
                  key={st.code}
                  style={{
                    padding: '8px 6px',
                    borderRadius: '3px',
                    background: isActive ? 'rgba(255, 106, 0, 0.16)' : 'rgba(255, 255, 255, 0.02)',
                    border: isActive ? '2px solid #ff6a00' : '1px solid rgba(255, 255, 255, 0.06)',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: '3px',
                    boxShadow: isActive ? '0 0 14px rgba(255, 106, 0, 0.35)' : 'none',
                    transition: 'all 0.18s ease',
                    position: 'relative'
                  }}
                >
                  {isActive && (
                    <span
                      style={{
                        position: 'absolute',
                        top: '-7px',
                        background: '#ff6a00',
                        color: '#000000',
                        fontSize: '10px',
                        fontWeight: 800,
                        padding: '1px 4px',
                        borderRadius: '2px',
                        fontFamily: "'JetBrains Mono', monospace"
                      }}
                    >
                      CURRENT
                    </span>
                  )}

                  <span
                    style={{
                      fontFamily: "'JetBrains Mono', monospace",
                      fontSize: '13px',
                      fontWeight: 700,
                      color: isActive ? '#ff6a00' : '#8b949e'
                    }}
                  >
                    {st.code}
                  </span>

                  <span
                    style={{
                      fontFamily: "'JetBrains Mono', monospace",
                      fontSize: '10px',
                      fontWeight: 700,
                      color: st.color,
                      textAlign: 'center'
                    }}
                  >
                    {st.short}
                  </span>

                  <span
                    style={{
                      fontFamily: "'Inter', sans-serif",
                      fontSize: '10px',
                      color: isPredictTaken ? '#4ade80' : '#9ca3af',
                      fontWeight: 600
                    }}
                  >
                    {isPredictTaken ? 'PREDICT TAKEN' : 'PREDICT NOT'}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Explanatory Sequence: Current State -> Prediction -> Outcome -> Next */}
          <div
            style={{
              padding: '8px 10px',
              background: 'rgba(0, 0, 0, 0.35)',
              borderRadius: '3px',
              border: '1px solid rgba(255, 255, 255, 0.08)',
              display: 'flex',
              flexDirection: 'column',
              gap: '4px'
            }}
          >
            <div
              style={{
                fontFamily: "'JetBrains Mono', monospace",
                fontSize: '10px',
                color: '#ff8533',
                fontWeight: 700
              }}
            >
              NEXT BRANCH
            </div>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                fontFamily: "'JetBrains Mono', monospace",
                fontSize: '11px',
                flexWrap: 'wrap',
                gap: '6px'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                <span style={{ color: '#8b949e' }}>STATE:</span>
                <strong style={{ color: '#ff6a00' }}>{stateLabels[branchState].code} ({stateLabels[branchState].short})</strong>
              </div>
              <ArrowRight size={11} color="#8b949e" />
              <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                <span style={{ color: '#8b949e' }}>PREDICTION:</span>
                <strong style={{ color: predictBranch(branchState) === 'TAKEN' ? '#38bdf8' : '#fbbf24' }}>
                  {predictBranch(branchState)}
                </strong>
              </div>
            </div>
          </div>

          {/* Action Simulation Buttons */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: '6px' }}>
            <button
              onClick={() => executeBranch('TAKEN')}
              style={{
                padding: '8px 10px',
                background: 'rgba(34, 197, 94, 0.15)',
                border: '1px solid #22c55e',
                color: '#4ade80',
                fontFamily: "'JetBrains Mono', monospace",
                fontSize: '11px',
                fontWeight: 700,
                cursor: 'pointer',
                borderRadius: '2px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '6px'
              }}
            >
              <CheckCircle2 size={12} />
              SIMULATE TAKEN (T)
            </button>

            <button
              onClick={() => executeBranch('NOT_TAKEN')}
              style={{
                padding: '8px 10px',
                background: 'rgba(239, 68, 68, 0.15)',
                border: '1px solid #ef4444',
                color: '#f87171',
                fontFamily: "'JetBrains Mono', monospace",
                fontSize: '11px',
                fontWeight: 700,
                cursor: 'pointer',
                borderRadius: '2px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '6px'
              }}
            >
              <XCircle size={12} />
              SIMULATE NOT TAKEN (NT)
            </button>

            <button
              onClick={resetBranchPredictor}
              style={{
                padding: '8px 10px',
                background: 'rgba(255, 255, 255, 0.04)',
                border: '1px solid rgba(255, 255, 255, 0.1)',
                color: '#8b949e',
                fontFamily: "'JetBrains Mono', monospace",
                fontSize: '11px',
                cursor: 'pointer',
                borderRadius: '2px',
                display: 'flex',
                alignItems: 'center',
                gap: '4px'
              }}
              title="Reset predictor FSM and stats"
            >
              <RefreshCw size={11} />
              RESET
            </button>
          </div>

          {/* Most recent branches, newest first */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', fontFamily: "'JetBrains Mono', monospace", fontSize: '11px' }}>
            {branchHistory.length === 0 && (
              <div style={{ color: '#8b949e' }}>No branches yet. Simulate an outcome to train the predictor.</div>
            )}
            {branchHistory.map((item) => (
              <div key={item.id} style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', color: '#9aa3af' }}>
                <span>#{item.id} {stateLabels[item.fromState].short} → {stateLabels[item.toState].short}</span>
                <span>predicted {item.predicted.replace('_', ' ')}, was {item.action.replace('_', ' ')}</span>
                <span style={{ color: item.hit ? '#4ade80' : '#f87171' }}>{item.hit ? '✓ no penalty' : `✗ +${MISPREDICT_PENALTY} cycles`}</span>
              </div>
            ))}
          </div>

          {/* Statistics Bar */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(4, 1fr)',
              gap: '6px',
              background: 'rgba(0, 0, 0, 0.25)',
              padding: '6px 8px',
              borderRadius: '2px',
              border: '1px solid rgba(255, 255, 255, 0.05)',
              fontFamily: "'JetBrains Mono', monospace",
              fontSize: '10px'
            }}
          >
            <div>
              <div style={{ color: '#8b949e' }}>TOTAL</div>
              <div style={{ color: '#ffffff', fontWeight: 700, fontSize: '11px' }}>{stats.total}</div>
            </div>
            <div>
              <div style={{ color: '#8b949e' }}>HITS</div>
              <div style={{ color: '#4ade80', fontWeight: 700, fontSize: '11px' }}>{stats.hits}</div>
            </div>
            <div>
              <div style={{ color: '#8b949e' }}>FLUSHES</div>
              <div style={{ color: '#f87171', fontWeight: 700, fontSize: '11px' }}>{stats.flushes}</div>
            </div>
            <div>
              <div style={{ color: '#8b949e' }}>PENALTY</div>
              <div style={{ color: '#ff6a00', fontWeight: 700, fontSize: '11px' }}>+{stats.cyclesPenalized}c</div>
            </div>
          </div>
        </>
      )}
    </aside>
  );
};

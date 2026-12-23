import React, { useState, useEffect } from 'react';
import { X, Play, Pause, SkipForward, RotateCcw, Cpu, Terminal, Layers, ArrowRight, Code, Database, AlertCircle, CheckCircle2 } from 'lucide-react';
import {
  assemble,
  formatAddress,
  initialMachine,
  MachineState,
  PROGRAM_PRESETS,
  ProgramInstruction,
  stepProgram,
  TEXT_BASE
} from '../../engine/assembler';
import {
  describeInstruction,
  EncodedField,
  encodeInstruction,
  INSTRUCTION_CATALOG,
  InstructionType,
  operandRange
} from '../../engine/instructionModel';
import { audio } from '../../utils/audio';
import { useDialog, useScrollLock } from '../../utils/useModal';

interface InteractiveSimulatorModalProps {
  isOpen: boolean;
  onClose: () => void;
}

type SimulatorTab = 'SINGLE_INST' | 'PROGRAM_RUNNER';

const FIELD_COLORS: Record<EncodedField['kind'], string> = {
  imm: '#fbbf24',
  reg: '#38bdf8',
  funct: '#e5a93c',
  rd: '#ff6a00',
  opcode: '#ef4444'
};

const DEFAULT_SOURCE = `# Sum 5 + 4 + 3 + 2 + 1 and store it
ADDI R2, R0, 5
LOOP: ADD R1, R1, R2
SUBI R2, R2, 1
BNE R2, R0, LOOP
STORE R1, 0x1008`;

/** Number input that tolerates half-typed values ("-", "") and clamps to its range. */
const OperandInput: React.FC<{
  label: string;
  value: number;
  range: [number, number];
  onChange: (value: number) => void;
}> = ({ label, value, range: [min, max], onChange }) => {
  const [text, setText] = useState(String(value));
  useEffect(() => {
    setText((current) => (current !== '' && Number(current) === value ? current : String(value)));
  }, [value]);

  return (
    <label style={{ flex: 1, minWidth: 0 }}>
      <span
        style={{
          display: 'block',
          fontFamily: "'JetBrains Mono', monospace",
          fontSize: '11px',
          color: '#8b949e',
          marginBottom: '4px'
        }}
      >
        {label}
      </span>
      <input
        type="number"
        step={1}
        min={min}
        max={max}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          const parsed = Math.trunc(Number(e.target.value));
          if (e.target.value !== '' && Number.isFinite(parsed)) {
            onChange(Math.max(min, Math.min(max, parsed)));
          }
        }}
        onBlur={() => setText(String(value))}
        style={{
          width: '100%',
          padding: '8px 10px',
          background: '#090a0d',
          border: '1px solid rgba(255, 255, 255, 0.12)',
          color: '#ffffff',
          fontFamily: "'JetBrains Mono', monospace",
          fontSize: '13px',
          borderRadius: '2px'
        }}
      />
    </label>
  );
};

export const InteractiveSimulatorModal: React.FC<InteractiveSimulatorModalProps> = ({
  isOpen,
  onClose
}) => {
  const [activeTab, setActiveTab] = useState<SimulatorTab>('SINGLE_INST');

  // Single Instruction State
  const [selectedInst, setSelectedInst] = useState<InstructionType>('ADD');
  const [r1Val, setR1Val] = useState<number>(25);
  const [r2Val, setR2Val] = useState<number>(17);
  const [stageIndex, setStageIndex] = useState<number>(0);
  const [isAutoPlaying, setIsAutoPlaying] = useState<boolean>(false);

  // Program runner: one machine state for presets and custom code
  const [activeProgramId, setActiveProgramId] = useState<string>('SUM_LOOP');
  const [program, setProgram] = useState<ProgramInstruction[]>(
    () => assemble(PROGRAM_PRESETS.SUM_LOOP.source).instructions
  );
  const [machine, setMachine] = useState<MachineState>(() => initialMachine());
  const [retired, setRetired] = useState<number>(0);
  const [lastModifiedReg, setLastModifiedReg] = useState<number | null>(null);
  const [lastModifiedAddr, setLastModifiedAddr] = useState<number | null>(null);
  const [runtimeError, setRuntimeError] = useState<string | null>(null);
  const [isProgramRunning, setIsProgramRunning] = useState<boolean>(false);

  // Custom assembly editor
  const [customSource, setCustomSource] = useState<string>(DEFAULT_SOURCE);
  const [assembledSource, setAssembledSource] = useState<string>(DEFAULT_SOURCE);
  const [customError, setCustomError] = useState<string | null>(null);

  // Reset single instruction state on selection
  useEffect(() => {
    const def = INSTRUCTION_CATALOG[selectedInst];
    setR1Val(def.defaults[0]);
    setR2Val(def.defaults[1]);
    setStageIndex(0);
    setIsAutoPlaying(false);
  }, [selectedInst]);

  // Autoplay loop for single instruction
  useEffect(() => {
    if (!isAutoPlaying) return;
    if (stageIndex >= 4) {
      setIsAutoPlaying(false);
      return;
    }
    const timer = setTimeout(() => {
      audio.playStep();
      if (stageIndex + 1 === 3) audio.playAluChime();
      setStageIndex(stageIndex + 1);
    }, 1500);
    return () => clearTimeout(timer);
  }, [isAutoPlaying, stageIndex]);

  const isProgramDone = machine.pc >= program.length;

  const resetMachine = (memory?: Record<number, number>) => {
    setIsProgramRunning(false);
    setMachine(initialMachine(memory));
    setRetired(0);
    setLastModifiedReg(null);
    setLastModifiedAddr(null);
    setRuntimeError(null);
  };

  const loadCustom = (source: string): boolean => {
    const result = assemble(source);
    setCustomError(result.error ?? null);
    setProgram(result.instructions);
    setAssembledSource(source);
    resetMachine();
    return !result.error;
  };

  const selectProgram = (id: string) => {
    audio.playClick();
    setActiveProgramId(id);
    if (id === 'CUSTOM') {
      loadCustom(customSource);
    } else {
      setProgram(assemble(PROGRAM_PRESETS[id].source).instructions);
      resetMachine(PROGRAM_PRESETS[id].memory);
    }
  };

  const stepMachine = () => {
    if (isProgramDone || runtimeError) return;
    const result = stepProgram(program, machine);
    if (result.error) {
      setRuntimeError(result.error);
      setIsProgramRunning(false);
      audio.playCacheMiss();
      return;
    }
    audio.playStep();
    setMachine({ regs: result.regs, mem: result.mem, pc: result.pc });
    setRetired((count) => count + 1);
    setLastModifiedReg(result.modifiedReg ?? null);
    setLastModifiedAddr(result.modifiedAddr ?? null);
    if (result.pc >= program.length) {
      setIsProgramRunning(false);
      audio.playAluChime();
    }
  };

  // Autoplay: each completed step schedules the next one
  useEffect(() => {
    if (!isProgramRunning) return;
    const timer = setTimeout(stepMachine, 1000);
    return () => clearTimeout(timer);
  }, [isProgramRunning, machine]);

  // Closing the lab stops playback
  useEffect(() => {
    if (!isOpen) {
      setIsAutoPlaying(false);
      setIsProgramRunning(false);
    }
  }, [isOpen]);

  useDialog(isOpen, onClose);
  useScrollLock(isOpen);

  if (!isOpen) return null;

  const currentDef = INSTRUCTION_CATALOG[selectedInst];
  const walkthrough = describeInstruction(selectedInst, r1Val, r2Val);
  const encoded = encodeInstruction(selectedInst, r2Val);
  const singleStages = walkthrough.stages;

  const handleProgramReset = () => {
    audio.playClick();
    resetMachine(PROGRAM_PRESETS[activeProgramId]?.memory);
  };

  const handleAssembleCustom = () => {
    if (loadCustom(customSource)) audio.playAluChime();
    else audio.playCacheMiss();
  };

  return (
    <div
      role="dialog"
      aria-label="Assembly lab"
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
          maxWidth: '1120px',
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
        {/* Modal Header */}
        <div
          style={{
            padding: '16px 28px',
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
              <Cpu size={18} color="#ff6a00" />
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
                INTERACTIVE ARCHITECTURE SANDBOX & DATAPATH LAB
              </div>
              <div
                style={{
                  fontFamily: "'JetBrains Mono', monospace",
                  fontSize: '11px',
                  color: '#8b949e',
                  letterSpacing: '0.08em'
                }}
              >
                EDUCATIONAL RISC-V (RV32I-INSPIRED) ARCHITECTURE & 16-REGISTER BANK SIMULATOR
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

        {/* Top View Mode Switcher Tabs */}
        <div
          style={{
            display: 'flex',
            borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
            background: 'rgba(0, 0, 0, 0.25)'
          }}
        >
          <button
            onClick={() => {
              audio.playClick();
              setActiveTab('SINGLE_INST');
            }}
            style={{
              flex: 1,
              padding: '12px 20px',
              background: activeTab === 'SINGLE_INST' ? 'rgba(255, 106, 0, 0.12)' : 'transparent',
              border: 'none',
              borderBottom: activeTab === 'SINGLE_INST' ? '2px solid #ff6a00' : '2px solid transparent',
              color: activeTab === 'SINGLE_INST' ? '#ff6a00' : '#8b949e',
              fontFamily: "'JetBrains Mono', monospace",
              fontSize: '12px',
              fontWeight: 600,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px',
              transition: 'all 0.2s ease'
            }}
          >
            <Layers size={14} />
            <span>MODE 1: SINGLE INSTRUCTION<span className="wide-only"> & 32-BIT MACHINE CODE ENCODER</span></span>
          </button>

          <button
            onClick={() => {
              audio.playClick();
              setActiveTab('PROGRAM_RUNNER');
            }}
            style={{
              flex: 1,
              padding: '12px 20px',
              background: activeTab === 'PROGRAM_RUNNER' ? 'rgba(255, 106, 0, 0.12)' : 'transparent',
              border: 'none',
              borderBottom: activeTab === 'PROGRAM_RUNNER' ? '2px solid #ff6a00' : '2px solid transparent',
              color: activeTab === 'PROGRAM_RUNNER' ? '#ff6a00' : '#8b949e',
              fontFamily: "'JetBrains Mono', monospace",
              fontSize: '12px',
              fontWeight: 600,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px',
              transition: 'all 0.2s ease'
            }}
          >
            <Code size={14} />
            <span>MODE 2: PROGRAM RUNNER<span className="wide-only"> & CUSTOM ASSEMBLER</span></span>
          </button>
        </div>

        {/* Modal Body: Switch between Tab 1 and Tab 2 */}
        {activeTab === 'SINGLE_INST' ? (
          <div style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '20px' }}>
            {/* Top Row: Instruction Picker & Operand Inputs */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 280px), 1fr))',
                gap: '16px'
              }}
            >
              {/* Instruction Selector */}
              <div
                style={{
                  background: 'rgba(255, 255, 255, 0.02)',
                  border: '1px solid rgba(255, 255, 255, 0.06)',
                  borderRadius: '4px',
                  padding: '14px'
                }}
              >
                <div
                  style={{
                    fontFamily: "'JetBrains Mono', monospace",
                    fontSize: '11px',
                    color: '#ff6a00',
                    letterSpacing: '0.1em',
                    marginBottom: '8px'
                  }}
                >
                  SELECT INSTRUCTION (RISC-V RV32I EDUCATIONAL ISA)
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '6px' }}>
                  {(Object.keys(INSTRUCTION_CATALOG) as InstructionType[]).map((inst) => {
                    const isSelected = selectedInst === inst;
                    return (
                      <button
                        key={inst}
                        onClick={() => {
                          audio.playClick();
                          setSelectedInst(inst);
                        }}
                        style={{
                          padding: '8px 2px',
                          background: isSelected ? '#ff6a00' : 'rgba(255, 255, 255, 0.04)',
                          color: isSelected ? '#000000' : '#ffffff',
                          border: isSelected ? '1px solid #ff6a00' : '1px solid rgba(255, 255, 255, 0.08)',
                          fontFamily: "'JetBrains Mono', monospace",
                          fontWeight: 600,
                          fontSize: '11px',
                          cursor: 'pointer',
                          borderRadius: '2px',
                          transition: 'all 0.15s ease'
                        }}
                      >
                        {inst}
                      </button>
                    );
                  })}
                </div>
                <div
                  style={{
                    marginTop: '10px',
                    fontFamily: "'Inter', sans-serif",
                    fontSize: '12px',
                    color: '#8b949e',
                    lineHeight: 1.4
                  }}
                >
                  {currentDef.desc}
                </div>
              </div>

              {/* Operand Inputs */}
              <div
                style={{
                  background: 'rgba(255, 255, 255, 0.02)',
                  border: '1px solid rgba(255, 255, 255, 0.06)',
                  borderRadius: '4px',
                  padding: '14px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '10px'
                }}
              >
                <div
                  style={{
                    fontFamily: "'JetBrains Mono', monospace",
                    fontSize: '11px',
                    color: '#ff6a00',
                    letterSpacing: '0.1em'
                  }}
                >
                  OPERAND VALUES FOR {walkthrough.assembly}
                </div>

                <div style={{ display: 'flex', gap: '12px' }}>
                  {([0, 1] as const).map((operand) => (
                    <OperandInput
                      key={operand}
                      label={currentDef.labels[operand]}
                      value={operand === 0 ? r1Val : r2Val}
                      range={operandRange(selectedInst, operand)}
                      onChange={(value) => {
                        (operand === 0 ? setR1Val : setR2Val)(value);
                        setIsAutoPlaying(false);
                        setStageIndex(0);
                      }}
                    />
                  ))}
                </div>

                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    padding: '6px 10px',
                    background: 'rgba(255, 106, 0, 0.08)',
                    border: '1px solid rgba(255, 106, 0, 0.2)',
                    borderRadius: '2px',
                    fontFamily: "'JetBrains Mono', monospace",
                    fontSize: '11px'
                  }}
                >
                  <span style={{ color: '#8b949e' }}>Destination:</span>
                  <span style={{ color: '#ff6a00', fontWeight: 600 }}>{walkthrough.destination}</span>
                </div>
              </div>
            </div>

            {/* Machine Code Binary & Hex Breakdown */}
            <div
              style={{
                background: 'rgba(10, 12, 16, 0.9)',
                border: '1px solid rgba(255, 255, 255, 0.08)',
                borderRadius: '4px',
                padding: '14px'
              }}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: '8px'
                }}
              >
                <div
                  style={{
                    fontFamily: "'JetBrains Mono', monospace",
                    fontSize: '11px',
                    color: '#38bdf8',
                    letterSpacing: '0.1em'
                  }}
                >
                  32-BIT MACHINE CODE DECONSTRUCTION (BINARY & HEX)
                </div>
                <div
                  style={{
                    fontFamily: "'JetBrains Mono', monospace",
                    fontSize: '13px',
                    fontWeight: 700,
                    color: '#ff6a00',
                    background: 'rgba(255, 106, 0, 0.1)',
                    padding: '2px 8px',
                    borderRadius: '2px'
                  }}
                >
                  {encoded.hex}
                </div>
              </div>

              <div style={{ overflowX: 'auto' }}>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: encoded.fields.map((f) => `minmax(0, ${Math.max(5, f.bits.length)}fr)`).join(' '),
                    gap: '6px',
                    minWidth: '600px',
                    textAlign: 'center',
                    fontFamily: "'JetBrains Mono', monospace"
                  }}
                >
                  {encoded.fields.map((field) => (
                    <div key={field.label} style={{ background: '#1c1f26', padding: '6px 2px', borderRadius: '2px', minWidth: 0 }}>
                      <div style={{ color: '#8b949e', fontSize: '11px', whiteSpace: 'nowrap' }}>
                        {field.label.split(' [')[0]}
                        <br />
                        [{field.label.split(' [')[1]}
                      </div>
                      <div style={{ color: FIELD_COLORS[field.kind], fontWeight: 600, fontSize: '12px' }}>{field.bits}</div>
                    </div>
                  ))}
                </div>
              </div>

              {/* View 3: Decoding Explanation */}
              <div
                style={{
                  marginTop: '12px',
                  background: 'rgba(56, 189, 248, 0.05)',
                  border: '1px solid rgba(56, 189, 248, 0.2)',
                  borderRadius: '3px',
                  padding: '10px 12px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '5px'
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    fontFamily: "'JetBrains Mono', monospace",
                    fontSize: '10px',
                    fontWeight: 700,
                    color: '#38bdf8',
                    letterSpacing: '0.08em',
                    textTransform: 'uppercase'
                  }}
                >
                  <span>SYNCHRONIZED DECODING & HARDWARE INTERPRETATION</span>
                  <span style={{ color: '#8b949e' }}>VIEW 3 / 3</span>
                </div>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                    gap: '8px',
                    fontFamily: "'JetBrains Mono', monospace",
                    fontSize: '11px',
                    color: '#d0d7de',
                    marginTop: '2px'
                  }}
                >
                  <div>
                    <strong style={{ color: '#ef4444' }}>OPCODE [{currentDef.opcode}]:</strong> {currentDef.format}-type instruction.
                  </div>
                  <div>
                    <strong style={{ color: '#e5a93c' }}>FUNCT3 [{currentDef.funct3}]{currentDef.funct7 && ` / FUNCT7 [${currentDef.funct7}]`}:</strong> Selects {selectedInst === 'SUBI' ? 'ADDI (SUBI negates the immediate)' : selectedInst}.
                  </div>
                  <div>
                    <strong style={{ color: '#38bdf8' }}>CONTROL SIGNALS:</strong> {walkthrough.stages[1].bus}
                  </div>
                  <div>
                    <strong style={{ color: '#4ade80' }}>WRITES {walkthrough.destination}:</strong> {walkthrough.result}
                  </div>
                </div>

                <div
                  style={{
                    marginTop: '4px',
                    borderTop: '1px solid rgba(255, 255, 255, 0.06)',
                    paddingTop: '4px',
                    fontFamily: "'JetBrains Mono', monospace",
                    fontSize: '10px',
                    color: '#8b949e'
                  }}
                >
                  * Architecture Scope: Implements pedagogical RV32I integer subset. Registers are modeled as 32-bit registers with R0/x0 hardwired to zero.
                </div>
              </div>
            </div>

            {/* Stepper & 5-Stage Datapath Walkthrough */}
            <div
              style={{
                background: 'rgba(255, 255, 255, 0.02)',
                border: '1px solid rgba(255, 255, 255, 0.06)',
                borderRadius: '4px',
                padding: '16px',
                display: 'flex',
                flexDirection: 'column',
                gap: '14px'
              }}
            >
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: '6px' }}>
                {singleStages.map((st, idx) => {
                  const isActive = stageIndex === idx;
                  const isPassed = stageIndex > idx;
                  return (
                    <button
                      key={st.name}
                      onClick={() => {
                        audio.playClick();
                        setStageIndex(idx);
                        setIsAutoPlaying(false);
                        if (idx === 3) audio.playAluChime();
                      }}
                      style={{
                        padding: '8px 4px',
                        background: isActive
                          ? '#ff6a00'
                          : isPassed
                          ? 'rgba(255, 106, 0, 0.15)'
                          : 'rgba(255, 255, 255, 0.03)',
                        color: isActive ? '#000' : isPassed ? '#ff6a00' : '#8b949e',
                        border: isActive
                          ? '1px solid #ff6a00'
                          : isPassed
                          ? '1px solid rgba(255, 106, 0, 0.3)'
                          : '1px solid rgba(255, 255, 255, 0.08)',
                        fontFamily: "'JetBrains Mono', monospace",
                        fontSize: '11px',
                        fontWeight: 600,
                        cursor: 'pointer',
                        borderRadius: '2px',
                        textAlign: 'center'
                      }}
                    >
                      <div>{st.name}</div>
                      <div style={{ fontSize: '10px', opacity: 0.8 }}>STAGE 0{idx + 1}</div>
                    </button>
                  );
                })}
              </div>

              <div
                style={{
                  background: '#0a0c0f',
                  border: '1px solid rgba(255, 106, 0, 0.3)',
                  borderRadius: '4px',
                  padding: '14px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '10px'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div
                    style={{
                      fontFamily: "'Space Grotesk', sans-serif",
                      fontSize: '15px',
                      fontWeight: 700,
                      color: '#ffffff'
                    }}
                  >
                    {singleStages[stageIndex].subtitle}
                  </div>
                  <div
                    style={{
                      fontFamily: "'JetBrains Mono', monospace",
                      fontSize: '11px',
                      color: '#ff6a00'
                    }}
                  >
                    CYCLE 0{stageIndex + 1}
                  </div>
                </div>

                <p
                  style={{
                    fontFamily: "'Inter', sans-serif",
                    fontSize: '12px',
                    color: '#d0d7de',
                    lineHeight: 1.5
                  }}
                >
                  {singleStages[stageIndex].action}
                </p>

                <div
                  style={{
                    padding: '8px 12px',
                    background: 'rgba(255, 255, 255, 0.02)',
                    border: '1px solid rgba(255, 255, 255, 0.08)',
                    borderRadius: '2px',
                    fontFamily: "'JetBrains Mono', monospace",
                    fontSize: '11px',
                    color: '#38bdf8',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px'
                  }}
                >
                  <ArrowRight size={13} color="#ff6a00" />
                  <span>{singleStages[stageIndex].bus}</span>
                </div>
              </div>

              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '10px'
                }}
              >
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button
                    onClick={() => {
                      audio.playClick();
                      if (!isAutoPlaying && stageIndex >= 4) {
                        setStageIndex(0);
                      }
                      setIsAutoPlaying(!isAutoPlaying);
                    }}
                    className="btn-primary"
                    style={{ padding: '8px 16px', fontSize: '11px' }}
                  >
                    {isAutoPlaying ? <Pause size={12} /> : <Play size={12} />}
                    <span>{isAutoPlaying ? 'PAUSE' : 'AUTO PLAY'}</span>
                  </button>

                  <button
                    onClick={() => {
                      audio.playStep();
                      setIsAutoPlaying(false);
                      const nextIdx = (stageIndex + 1) % 5;
                      setStageIndex(nextIdx);
                      if (nextIdx === 3) audio.playAluChime();
                    }}
                    className="btn-secondary"
                    style={{ padding: '8px 16px', fontSize: '11px' }}
                  >
                    <SkipForward size={12} />
                    <span>STEP FORWARD</span>
                  </button>

                  <button
                    onClick={() => {
                      audio.playClick();
                      setIsAutoPlaying(false);
                      setStageIndex(0);
                    }}
                    className="btn-secondary"
                    style={{ padding: '8px 12px', fontSize: '11px' }}
                    title="Reset Stage to 1"
                    aria-label="Reset stage"
                  >
                    <RotateCcw size={12} />
                  </button>
                </div>

                <div
                  style={{
                    fontFamily: "'JetBrains Mono', monospace",
                    fontSize: '11px',
                    color: '#8b949e'
                  }}
                >
                  RESULT: <span style={{ color: '#ffffff', fontWeight: 600 }}>{stageIndex === 4 ? walkthrough.result : '(PENDING)'}</span>
                </div>
              </div>
            </div>
          </div>
        ) : (
          /* Mode 2: Multi-Instruction Program Runner & Custom Assembly Compiler */
          <div style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '20px' }}>
            {/* Top Toolbar: Program Selector & Controls */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '12px',
                background: 'rgba(255, 255, 255, 0.02)',
                padding: '14px 18px',
                borderRadius: '4px',
                border: '1px solid rgba(255, 255, 255, 0.06)'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0, maxWidth: '100%' }}>
                <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', color: '#ff6a00' }}>
                  ROUTINE:
                </span>
                <select
                  value={activeProgramId}
                  aria-label="Routine"
                  onChange={(e) => selectProgram(e.target.value)}
                  style={{
                    background: '#090a0d',
                    border: '1px solid rgba(255, 255, 255, 0.15)',
                    color: '#ffffff',
                    padding: '6px 12px',
                    borderRadius: '2px',
                    fontFamily: "'JetBrains Mono', monospace",
                    fontSize: '12px',
                    minWidth: 0,
                    flexShrink: 1
                  }}
                >
                  {Object.values(PROGRAM_PRESETS).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                  <option value="CUSTOM">★ Custom Code (Assembly Editor)</option>
                </select>
              </div>

              {/* Controls */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                <button
                  onClick={() => {
                    audio.playClick();
                    if (!isProgramRunning && (isProgramDone || runtimeError)) {
                      handleProgramReset();
                    }
                    setIsProgramRunning(!isProgramRunning);
                  }}
                  className="btn-primary"
                  disabled={program.length === 0}
                  style={{ padding: '8px 16px', fontSize: '11px' }}
                >
                  {isProgramRunning ? <Pause size={12} /> : <Play size={12} />}
                  <span>{isProgramRunning ? 'PAUSE' : 'RUN ROUTINE'}</span>
                </button>

                <button
                  onClick={() => {
                    setIsProgramRunning(false);
                    stepMachine();
                  }}
                  disabled={isProgramDone || !!runtimeError}
                  className="btn-secondary"
                  style={{ padding: '8px 14px', fontSize: '11px' }}
                  title="Execute Current Instruction & Advance PC"
                >
                  <SkipForward size={12} />
                  <span>STEP INSTRUCTION</span>
                </button>

                <button
                  onClick={handleProgramReset}
                  className="btn-secondary"
                  style={{ padding: '8px 12px', fontSize: '11px' }}
                  title="Reset Program to Start"
                  aria-label="Reset program"
                >
                  <RotateCcw size={12} />
                </button>

                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '12px',
                    marginLeft: '8px',
                    fontFamily: "'JetBrains Mono', monospace",
                    fontSize: '11px'
                  }}
                >
                  <span style={{ color: '#8b949e' }}>
                    PC: <strong style={{ color: '#ff6a00' }}>0x{(TEXT_BASE + machine.pc * 4).toString(16).toUpperCase().padStart(8, '0')}</strong>
                  </span>
                  <span style={{ color: '#8b949e' }}>
                    EXECUTED: <strong style={{ color: '#38bdf8' }}>{retired}</strong>
                  </span>
                </div>
              </div>
            </div>

            {/* Custom Assembly Editor Box (shown if CUSTOM is selected) */}
            {activeProgramId === 'CUSTOM' && (
              <div
                style={{
                  background: 'rgba(0, 0, 0, 0.45)',
                  border: '1px solid rgba(255, 106, 0, 0.3)',
                  borderRadius: '4px',
                  padding: '16px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '10px'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', color: '#ff6a00' }}>
                    CUSTOM ASSEMBLY CODE EDITOR (INPUT YOUR INSTRUCTIONS)
                  </div>
                  <button
                    onClick={handleAssembleCustom}
                    className="btn-primary"
                    style={{ padding: '6px 14px', fontSize: '11px' }}
                  >
                    <span>ASSEMBLE & LOAD ROUTINE</span>
                  </button>
                </div>

                <textarea
                  value={customSource}
                  onChange={(e) => setCustomSource(e.target.value)}
                  rows={7}
                  spellCheck={false}
                  aria-label="Assembly source"
                  placeholder="Enter assembly instructions..."
                  style={{
                    width: '100%',
                    background: '#090a0d',
                    border: '1px solid rgba(255, 255, 255, 0.12)',
                    borderRadius: '3px',
                    color: '#f2f4f7',
                    fontFamily: "'JetBrains Mono', monospace",
                    fontSize: '12px',
                    lineHeight: '1.6',
                    padding: '10px 12px',
                    resize: 'vertical'
                  }}
                />

                <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', color: '#8b949e', lineHeight: 1.6 }}>
                  Registers R0–R15. Memory: LOAD R1, 0x1000 or LOAD R1, 4(R2). Branch to a label (LOOP:) or an instruction number. Comments start with #.
                </div>

                {customError ? (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      color: '#f87171',
                      fontFamily: "'JetBrains Mono', monospace",
                      fontSize: '11px',
                      background: 'rgba(239, 68, 68, 0.1)',
                      padding: '8px 12px',
                      borderRadius: '2px',
                      border: '1px solid rgba(239, 68, 68, 0.25)'
                    }}
                  >
                    <AlertCircle size={14} />
                    <span>{customError}</span>
                  </div>
                ) : customSource !== assembledSource ? (
                  <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', color: '#fbbf24' }}>
                    Source changed. Assemble it to load the new version.
                  </div>
                ) : (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      color: '#4ade80',
                      fontFamily: "'JetBrains Mono', monospace",
                      fontSize: '11px'
                    }}
                  >
                    <CheckCircle2 size={13} />
                    <span>{program.length} instructions assembled. Ready to run.</span>
                  </div>
                )}
              </div>
            )}

            {/* Main Program View: Left Code Editor / Right Register & Memory Banks */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 320px), 1fr))',
                gap: '16px'
              }}
            >
              {/* Left Column: Instruction Listing */}
              <div
                style={{
                  background: 'rgba(0, 0, 0, 0.4)',
                  borderRadius: '4px',
                  border: '1px solid rgba(255, 255, 255, 0.08)',
                  padding: '16px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '8px',
                  minWidth: 0
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontFamily: "'JetBrains Mono', monospace",
                    fontSize: '11px',
                    color: '#8b949e',
                    borderBottom: '1px solid rgba(255, 255, 255, 0.06)',
                    paddingBottom: '8px'
                  }}
                >
                  <span>PC ADDR // INSTRUCTION</span>
                  <span>OPERATION & COMMENT</span>
                </div>

                {program.map((inst, idx) => {
                  const isCurrent = machine.pc === idx;
                  const isPast = machine.pc > idx;

                  return (
                    <div
                      key={idx}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '8px 12px',
                        background: isCurrent
                          ? 'rgba(255, 106, 0, 0.15)'
                          : isPast
                          ? 'rgba(255, 255, 255, 0.02)'
                          : 'transparent',
                        border: isCurrent
                          ? '1px solid #ff6a00'
                          : '1px solid transparent',
                        borderRadius: '3px',
                        fontFamily: "'JetBrains Mono', monospace",
                        fontSize: '12px',
                        transition: 'all 0.15s ease',
                        gap: '10px'
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexShrink: 0, maxWidth: '75%', overflow: 'hidden' }}>
                        <span
                          style={{
                            color: isCurrent ? '#ff6a00' : '#8b949e',
                            fontSize: '11px',
                            minWidth: '24px',
                            flexShrink: 0
                          }}
                        >
                          {String(idx).padStart(2, '0')}
                        </span>
                        <span
                          style={{
                            color: isCurrent ? '#ffffff' : '#9aa3af',
                            fontWeight: isCurrent ? 700 : 400,
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis'
                          }}
                        >
                          {inst.asm}
                        </span>
                      </div>
                      <span
                        style={{
                          color: isCurrent ? '#ff6a00' : '#8b949e',
                          fontSize: '11px',
                          minWidth: 0,
                          textAlign: 'right'
                        }}
                      >
                        {inst.comment}
                      </span>
                    </div>
                  );
                })}

                {runtimeError && (
                  <div
                    role="alert"
                    style={{
                      padding: '10px',
                      background: 'rgba(239, 68, 68, 0.1)',
                      border: '1px solid rgba(239, 68, 68, 0.3)',
                      color: '#f87171',
                      fontFamily: "'JetBrains Mono', monospace",
                      fontSize: '11px'
                    }}
                  >
                    Program stopped. {runtimeError}
                  </div>
                )}

                {/* Routine completed banner */}
                {machine.pc >= program.length && program.length > 0 && (
                  <div
                    style={{
                      marginTop: '12px',
                      padding: '10px',
                      background: 'rgba(34, 197, 94, 0.1)',
                      border: '1px solid rgba(34, 197, 94, 0.3)',
                      borderRadius: '2px',
                      color: '#4ade80',
                      fontFamily: "'JetBrains Mono', monospace",
                      fontSize: '11px',
                      textAlign: 'center'
                    }}
                  >
                    ✓ ROUTINE COMPLETED // ALL INSTRUCTIONS RETIRED
                  </div>
                )}
              </div>

              {/* Right Column: 16-Register Bank & Data Memory */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', minWidth: 0 }}>
                {/* 16-Register Bank (R0 -> R15) */}
                <div
                  style={{
                    background: 'rgba(0, 0, 0, 0.4)',
                    borderRadius: '4px',
                    border: '1px solid rgba(255, 255, 255, 0.08)',
                    padding: '14px'
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      marginBottom: '10px',
                      fontFamily: "'JetBrains Mono', monospace",
                      fontSize: '11px',
                      color: '#ff6a00'
                    }}
                  >
                    <span>16-REGISTER BANK (R0 – R15)</span>
                    <span style={{ fontSize: '10px', color: '#8b949e' }}>R0 = HARDWIRED 0</span>
                  </div>

                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(4, 1fr)',
                      gap: '6px'
                    }}
                  >
                    {machine.regs.map((val, rIdx) => {
                      const isModified = lastModifiedReg === rIdx;
                      return (
                        <div
                          key={rIdx}
                          style={{
                            padding: '6px 8px',
                            background: isModified ? 'rgba(255, 106, 0, 0.2)' : '#14171d',
                            border: `1px solid ${isModified ? '#ff6a00' : 'rgba(255, 255, 255, 0.08)'}`,
                            borderRadius: '2px',
                            fontFamily: "'JetBrains Mono', monospace",
                            fontSize: '11px',
                            minWidth: 0,
                            overflow: 'hidden',
                            transition: 'all 0.2s ease'
                          }}
                        >
                          <div style={{ color: '#8b949e', fontSize: '10px' }}>R{rIdx}</div>
                          <div style={{ color: isModified ? '#ff6a00' : '#ffffff', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {val}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Data Memory Segment (0x1000 -> 0x100C) */}
                <div
                  style={{
                    background: 'rgba(0, 0, 0, 0.4)',
                    borderRadius: '4px',
                    border: '1px solid rgba(255, 255, 255, 0.08)',
                    padding: '14px'
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                      marginBottom: '10px',
                      fontFamily: "'JetBrains Mono', monospace",
                      fontSize: '11px',
                      color: '#38bdf8'
                    }}
                  >
                    <Database size={13} />
                    <span>DATA MEMORY</span>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '6px' }}>
                    {Object.entries(machine.mem).map(([addr, val]) => (
                      <div
                        key={addr}
                        style={{
                          padding: '6px 8px',
                          background: '#14171d',
                          border: `1px solid ${lastModifiedAddr === Number(addr) ? '#38bdf8' : 'rgba(255, 255, 255, 0.08)'}`,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          borderRadius: '2px',
                          fontFamily: "'JetBrains Mono', monospace",
                          fontSize: '11px'
                        }}
                      >
                        <div style={{ color: '#8b949e', fontSize: '10px' }}>{formatAddress(Number(addr))}</div>
                        <div style={{ color: '#38bdf8', fontWeight: 600 }}>{val}</div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

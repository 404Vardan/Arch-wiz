import { describe, expect, it } from 'vitest';
import { assemble, initialMachine, MachineState, PROGRAM_PRESETS, stepProgram, StepResult } from './assembler';
import { describeInstruction, encodeInstruction } from './instructionModel';
import { accessCache, INITIAL_CACHE, splitAddress } from './cacheModel';
import { nextBranchState, PIPELINE_TIMELINES, predictBranch } from './pipelineModel';
import { amdahlSpeedup, executionTimeMs, pipelinedCpi } from './performanceModel';
import { CPUExecutionEngine } from './CPUExecutionEngine';

function run(source: string, memory?: Record<number, number>, limit = 200): StepResult {
  const { instructions, error } = assemble(source);
  if (error) throw new Error(error);
  let state: MachineState = initialMachine(memory);
  for (let i = 0; i < limit && state.pc < instructions.length; i++) {
    const next = stepProgram(instructions, state);
    if (next.error) return next;
    state = next;
  }
  return state;
}

describe('assembler', () => {
  it('runs every preset to its documented result', () => {
    const preset = (id: string) => run(PROGRAM_PRESETS[id].source, PROGRAM_PRESETS[id].memory);
    expect(preset('SUM_LOOP').regs.slice(0, 3)).toEqual([0, 10, 0]);
    expect(preset('ARRAY_OPS').mem[0x1008]).toBe(100);
    expect(preset('BITWISE_MASK').regs.slice(1, 5)).toEqual([15, 9, 9, 15]);
  });

  it.each(['ADD R1', 'ADD', 'ADDI R1, R0', 'BEQ', 'STORE', 'LOAD R1', 'ADD R1, R2, R16', 'ADDI R1, R0, 12abc',
    'ADDI R1, R0, 4096', 'LOAD R1, foo', 'LOAD R1, 0x1001', 'BNE R1, R0, -2', 'BNE R1, R0, 9', 'BEQ R1, R0, NOWHERE',
    'NOP R1', 'MUL R1, R2, R3', 'A: NOP\nA: NOP', ''])('rejects %j without throwing', (source) => {
    expect(assemble(source).error).toBeTruthy();
  });

  it('reports the real source line', () => {
    expect(assemble('# title\n\nNOP\nOOPS').error).toMatch(/^Line 4:/);
  });

  it('wraps to 32 bits and keeps R0 at zero', () => {
    const doubling = Array(31).fill('ADD R1, R1, R1').join('\n');
    expect(run(`ADDI R1, R0, 1\n${doubling}`).regs[1]).toBe(-2147483648);
    expect(run('ADDI R0, R0, 5').regs[0]).toBe(0);
  });

  it('supports base+offset addressing, any hex case, and zero for untouched memory', () => {
    const s = run('ADDI R1, R0, 0x400\nADD R1, R1, R1\nADD R1, R1, R1\nADDI R2, R0, 7\nSTORE R2, 12(R1)\nLOAD R3, 0x100c\nLOAD R4, 0x2000');
    expect(s.mem[0x100c]).toBe(7);
    expect(s.regs[3]).toBe(7);
    expect(s.regs[4]).toBe(0);
  });

  it('stops on a misaligned runtime address', () => {
    expect(run('ADDI R1, R0, 2\nLOAD R2, 0(R1)').error).toMatch(/aligned/);
  });
});

describe('instruction encoding', () => {
  // Reference words from the RISC-V spec encodings (rs1=x1, rs2=x2, rd=x3).
  it.each([
    ['ADD', 0, '0x002081B3'], ['SUB', 0, '0x402081B3'], ['ADDI', 15, '0x00F08193'], ['SUBI', 8, '0xFF808193'],
    ['LOAD', 4, '0x0040A183'], ['STORE', 88, '0x0020A023'], ['BEQ', 10, '0x00208463'], ['BNE', 4, '0x00209463']
  ] as const)('%s', (type, b, word) => {
    const encoded = encodeInstruction(type, b);
    expect(encoded.binary).toHaveLength(32);
    expect(encoded.hex).toBe(word);
  });

  it('only writes a register when the instruction has one', () => {
    expect(describeInstruction('ADD', 1, 2).regWrite).toBe(true);
    expect(describeInstruction('STORE', 4096, 2)).toMatchObject({ regWrite: false, destination: 'MEM[0x00001000]', result: '2' });
    expect(describeInstruction('BEQ', 1, 1)).toMatchObject({ regWrite: false, result: 'TAKEN → 0x0040000C' });
    expect(describeInstruction('BNE', 1, 1).result).toBe('NOT TAKEN → 0x00400008');
  });
});

describe('cache', () => {
  it('splits addresses', () => {
    expect(splitAddress(0x9838)).toEqual({ offset: 0, index: 2, tag: 0x983 });
  });
  it('misses once, then hits the refilled line; conflicts evict', () => {
    const first = accessCache(INITIAL_CACHE, 0x9838);
    expect(first).toMatchObject({ hit: false, evicted: false });
    expect(accessCache(first.lines, 0x9838).hit).toBe(true);
    const conflict = accessCache(INITIAL_CACHE, 0x8010);
    expect(conflict).toMatchObject({ hit: false, evicted: true });
    expect(accessCache(conflict.lines, 0x4010).hit).toBe(false);
  });
});

describe('pipeline', () => {
  it('runs every instruction through all five stages, one per stage per cycle', () => {
    for (const rows of Object.values(PIPELINE_TIMELINES)) {
      for (const row of rows) {
        expect(row.filter((c) => c.kind === 'stage' || c.kind === 'bypass').map((c) => c.text.split(' ')[0]))
          .toEqual(['IF', 'ID', 'EX', 'MEM', 'WB']);
      }
      rows[0].forEach((_, c) => {
        const stages = rows.map((r) => r[c]).filter((x) => x.kind === 'stage' || x.kind === 'bypass').map((x) => x.text.split(' ')[0]);
        expect(new Set(stages).size).toBe(stages.length);
      });
    }
  });
  it('saturates and needs two misses to flip a strong prediction', () => {
    expect(nextBranchState(3, 'TAKEN')).toBe(3);
    expect(nextBranchState(0, 'NOT_TAKEN')).toBe(0);
    const once = nextBranchState(3, 'NOT_TAKEN');
    expect(predictBranch(once)).toBe('TAKEN');
    expect(predictBranch(nextBranchState(once, 'NOT_TAKEN'))).toBe('NOT_TAKEN');
  });
});

describe('performance', () => {
  it('computes the Iron Law, CPI and Amdahl', () => {
    expect(executionTimeMs(100000, 1, 0.85)).toBeCloseTo(0.085);
    expect(pipelinedCpi(0, 0)).toBe(1);
    expect(pipelinedCpi(5, 10)).toBeCloseTo(1.8);
    expect(amdahlSpeedup(0.7, 4)).toBeCloseTo(2.105, 3);
  });
});

describe('CPUExecutionEngine', () => {
  it('reaches the same state by jumping as by stepping', () => {
    for (let target = 1; target < 5; target++) {
      const stepped = new CPUExecutionEngine();
      for (let i = 0; i < target; i++) stepped.step();
      const jumped = new CPUExecutionEngine();
      jumped.setStage(target);
      expect(jumped.getState()).toEqual(stepped.getState());
    }
  });

  it('commits x3 only in write-back and never mutates earlier snapshots', () => {
    const engine = new CPUExecutionEngine();
    engine.setStage(3);
    const execute = engine.getState();
    engine.step();
    expect(engine.getState().registers.x3).toBe(42);
    expect(execute.registers.x3).toBe(0);
    engine.reset();
    expect(engine.getState()).toMatchObject({ stageIndex: 0, isComplete: false, aluResult: 0 });
  });
});

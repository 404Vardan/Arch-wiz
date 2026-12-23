// Pure assembler + interpreter for the educational RV32I-inspired subset.
// Presets and user-written programs go through the same code path.

export const REGISTER_COUNT = 16;
export const TEXT_BASE = 0x00400000;

export type RType = 'ADD' | 'SUB' | 'AND' | 'OR' | 'SLT';

export type Operation =
  | { op: RType; rd: number; rs1: number; rs2: number }
  | { op: 'ADDI' | 'SUBI'; rd: number; rs1: number; imm: number }
  | { op: 'LOAD'; rd: number; base: number; offset: number }
  | { op: 'STORE'; rs: number; base: number; offset: number }
  | { op: 'BEQ' | 'BNE'; rs1: number; rs2: number; target: number }
  | { op: 'NOP' };

export interface ProgramInstruction {
  asm: string;
  comment: string;
  operation: Operation;
}

export interface MachineState {
  regs: number[];
  mem: Record<number, number>;
  pc: number; // instruction index
}

export interface StepResult extends MachineState {
  modifiedReg?: number;
  modifiedAddr?: number;
  error?: string;
}

export type AssembleResult =
  | { instructions: ProgramInstruction[]; error?: undefined }
  | { instructions: []; error: string };

const R_TYPE = ['ADD', 'SUB', 'AND', 'OR', 'SLT'];
const SUPPORTED = 'ADD, SUB, ADDI, SUBI, AND, OR, SLT, LOAD, STORE, BEQ, BNE, NOP';
const LABEL = /^[A-Za-z_]\w*$/;

export const formatAddress = (addr: number): string =>
  '0x' + (addr >>> 0).toString(16).toUpperCase().padStart(4, '0');

export function parseNumber(text: string | undefined): number | null {
  if (!text || !/^[+-]?(0x[0-9a-f]+|\d+)$/i.test(text)) return null;
  const negative = text.startsWith('-');
  const value = Number(text.replace(/^[+-]/, ''));
  return negative ? -value : value;
}

function parseRegister(text: string | undefined): number | null {
  const match = text?.match(/^[RX](\d{1,2})$/i);
  if (!match) return null;
  const index = Number(match[1]);
  return index < REGISTER_COUNT ? index : null;
}

/** Accepts `0x1000`, `(R1)` and `8(R1)`. */
function parseAddress(text: string | undefined): { base: number; offset: number } | null {
  if (!text) return null;
  const indirect = text.match(/^([^()]*)\(([^()]+)\)$/);
  if (!indirect) {
    const offset = parseNumber(text);
    return offset === null || offset < 0 || offset > 0xffffffff ? null : { base: 0, offset };
  }
  const base = parseRegister(indirect[2]);
  const offset = indirect[1] === '' ? 0 : parseNumber(indirect[1]);
  if (base === null || offset === null || offset < -2048 || offset > 2047) return null;
  return { base, offset };
}

const addressText = (base: number, offset: number): string =>
  base === 0 ? formatAddress(offset) : `${offset}(R${base})`;

export function assemble(source: string): AssembleResult {
  const fail = (line: number, message: string): AssembleResult => ({
    instructions: [],
    error: `Line ${line}: ${message}`
  });

  // Pass 1: strip comments, collect labels, keep real source line numbers.
  const labels = new Map<string, number>();
  const statements: { line: number; text: string; note: string }[] = [];
  const rawLines = source.split('\n');
  for (let i = 0; i < rawLines.length; i++) {
    const comment = rawLines[i].match(/(?:#|;|\/\/)(.*)$/);
    let text = (comment ? rawLines[i].slice(0, comment.index) : rawLines[i]).trim();
    const label = text.match(/^([^\s:]+)\s*:/);
    if (label) {
      const name = label[1].toUpperCase();
      if (!LABEL.test(name)) return fail(i + 1, `Invalid label '${label[1]}'.`);
      if (labels.has(name)) return fail(i + 1, `Label '${label[1]}' is already defined.`);
      labels.set(name, statements.length);
      text = text.slice(label[0].length).trim();
    }
    if (text) statements.push({ line: i + 1, text, note: comment?.[1].trim() ?? '' });
  }
  if (statements.length === 0) return { instructions: [], error: 'No assembly instructions found.' };

  // Pass 2: encode.
  const instructions: ProgramInstruction[] = [];
  for (const { line, text, note } of statements) {
    const [, mnemonic, rest] = text.match(/^(\S+)\s*(.*)$/)!;
    const args = rest ? rest.split(',').map((a) => a.trim().replace(/\s*([()])\s*/g, '$1')) : [];
    const op = mnemonic.toUpperCase();
    const expectArgs = (count: number) => args.length === count;
    const push = (operation: Operation, asm: string, comment: string) =>
      instructions.push({ operation, asm, comment: note || comment });

    if (R_TYPE.includes(op)) {
      const [rd, rs1, rs2] = args.map(parseRegister);
      if (!expectArgs(3) || rd === null || rs1 === null || rs2 === null) {
        return fail(line, `${op} needs three registers R0–R15, e.g. ${op} R3, R1, R2`);
      }
      const symbol = { ADD: '+', SUB: '-', AND: '&', OR: '|', SLT: '<' }[op as RType];
      push({ op: op as RType, rd, rs1, rs2 }, `${op} R${rd}, R${rs1}, R${rs2}`, `R${rd} = R${rs1} ${symbol} R${rs2}`);
    } else if (op === 'ADDI' || op === 'SUBI') {
      const rd = parseRegister(args[0]);
      const rs1 = parseRegister(args[1]);
      const imm = parseNumber(args[2]);
      if (!expectArgs(3) || rd === null || rs1 === null || imm === null) {
        return fail(line, `${op} needs Rd, Rs1 and a number, e.g. ${op} R1, R0, 10`);
      }
      // SUBI is a pseudo-instruction for ADDI with the negated immediate.
      const encoded = op === 'SUBI' ? -imm : imm;
      if (encoded < -2048 || encoded > 2047) {
        return fail(line, `Immediate ${args[2]} does not fit in 12 signed bits (-2048 to 2047).`);
      }
      push({ op, rd, rs1, imm }, `${op} R${rd}, R${rs1}, ${args[2]}`, `R${rd} = R${rs1} ${op === 'ADDI' ? '+' : '-'} ${imm}`);
    } else if (op === 'LOAD' || op === 'STORE') {
      const reg = parseRegister(args[0]);
      const address = parseAddress(args[1]);
      if (!expectArgs(2) || reg === null || address === null) {
        return fail(line, `${op} needs a register and an address, e.g. ${op} R1, 0x1000 or ${op} R1, 4(R2)`);
      }
      const { base, offset } = address;
      if (base === 0 && offset % 4 !== 0) {
        return fail(line, `Address ${args[1]} is not word-aligned (must be a multiple of 4).`);
      }
      const where = addressText(base, offset);
      if (op === 'LOAD') push({ op, rd: reg, base, offset }, `LOAD R${reg}, ${where}`, `R${reg} = Mem[${where}]`);
      else push({ op, rs: reg, base, offset }, `STORE R${reg}, ${where}`, `Mem[${where}] = R${reg}`);
    } else if (op === 'BEQ' || op === 'BNE') {
      const rs1 = parseRegister(args[0]);
      const rs2 = parseRegister(args[1]);
      if (!expectArgs(3) || rs1 === null || rs2 === null) {
        return fail(line, `${op} needs two registers and a target, e.g. ${op} R1, R2, LOOP`);
      }
      const target = labels.get(args[2].toUpperCase()) ?? parseNumber(args[2]);
      if (target === null) return fail(line, `Unknown branch target '${args[2]}'.`);
      if (target < 0 || target > statements.length) {
        return fail(line, `Branch target ${args[2]} is outside the program (0 to ${statements.length}).`);
      }
      push({ op, rs1, rs2, target }, `${op} R${rs1}, R${rs2}, ${args[2]}`,
        `If R${rs1} ${op === 'BEQ' ? '==' : '!='} R${rs2}, go to ${String(target).padStart(2, '0')}`);
    } else if (op === 'NOP') {
      if (!expectArgs(0)) return fail(line, 'NOP takes no operands.');
      push({ op }, 'NOP', 'No operation');
    } else {
      return fail(line, `Unsupported opcode '${mnemonic}'. Supported: ${SUPPORTED}`);
    }
  }
  return { instructions };
}

/** Executes one instruction. Never mutates its input. */
export function stepProgram(program: ProgramInstruction[], state: MachineState): StepResult {
  const instruction = program[state.pc];
  if (!instruction) return { ...state };

  const o = instruction.operation;
  const { regs, mem, pc } = state;
  const next = pc + 1;
  const write = (rd: number, value: number): StepResult => {
    if (rd === 0) return { regs, mem, pc: next }; // R0 is hardwired to 0
    const nextRegs = [...regs];
    nextRegs[rd] = value | 0; // 32-bit two's complement wraparound
    return { regs: nextRegs, mem, pc: next, modifiedReg: rd };
  };

  switch (o.op) {
    case 'ADD': return write(o.rd, regs[o.rs1] + regs[o.rs2]);
    case 'SUB': return write(o.rd, regs[o.rs1] - regs[o.rs2]);
    case 'AND': return write(o.rd, regs[o.rs1] & regs[o.rs2]);
    case 'OR': return write(o.rd, regs[o.rs1] | regs[o.rs2]);
    case 'SLT': return write(o.rd, regs[o.rs1] < regs[o.rs2] ? 1 : 0);
    case 'ADDI': return write(o.rd, regs[o.rs1] + o.imm);
    case 'SUBI': return write(o.rd, regs[o.rs1] - o.imm);
    case 'LOAD':
    case 'STORE': {
      const address = (regs[o.base] + o.offset) >>> 0;
      if (address % 4 !== 0) {
        return { ...state, error: `${instruction.asm}: address ${formatAddress(address)} is not word-aligned.` };
      }
      if (o.op === 'LOAD') return write(o.rd, mem[address] ?? 0);
      return { regs, mem: { ...mem, [address]: regs[o.rs] }, pc: next, modifiedAddr: address };
    }
    case 'BEQ': return { regs, mem, pc: regs[o.rs1] === regs[o.rs2] ? o.target : next };
    case 'BNE': return { regs, mem, pc: regs[o.rs1] !== regs[o.rs2] ? o.target : next };
    case 'NOP': return { regs, mem, pc: next };
  }
}

export interface ProgramPreset {
  id: string;
  name: string;
  source: string;
  memory: Record<number, number>;
}

const emptyMemory = { 0x1000: 0, 0x1004: 0, 0x1008: 0, 0x100c: 0 };

export const PROGRAM_PRESETS: Record<string, ProgramPreset> = {
  SUM_LOOP: {
    id: 'SUM_LOOP',
    name: 'Accumulator Loop (Sum 1 to 4)',
    memory: emptyMemory,
    source: `ADDI R1, R0, 0 # Initialize sum (R1) = 0
ADDI R2, R0, 4 # Initialize counter (R2) = 4
LOOP: ADD R1, R1, R2 # Accumulate: R1 = R1 + R2
SUBI R2, R2, 1 # Decrement counter
BNE R2, R0, LOOP # If R2 != 0, go back to 02`
  },
  ARRAY_OPS: {
    id: 'ARRAY_OPS',
    name: 'Memory Array Load & Store',
    memory: { ...emptyMemory, 0x1000: 45, 0x1004: 55 },
    source: `LOAD R1, 0x1000 # Load 45 into R1
LOAD R2, 0x1004 # Load 55 into R2
ADD R3, R1, R2 # R3 = 45 + 55 = 100
STORE R3, 0x1008 # Write 100 into Mem[0x1008]`
  },
  BITWISE_MASK: {
    id: 'BITWISE_MASK',
    name: 'Bitwise Masking & Logic',
    memory: emptyMemory,
    source: `ADDI R1, R0, 0x0F # R1 = 15 (00001111)
ADDI R2, R0, 0x09 # R2 = 9 (00001001)
AND R3, R1, R2 # R3 = 15 & 9 = 9
OR R4, R1, R2 # R4 = 15 | 9 = 15`
  }
};

export const initialMachine = (memory: Record<number, number> = emptyMemory): MachineState => ({
  regs: new Array(REGISTER_COUNT).fill(0),
  mem: { ...memory },
  pc: 0
});

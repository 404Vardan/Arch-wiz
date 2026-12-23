// Single-instruction model: operands -> machine code, control signals and 5-stage walkthrough.

export type InstructionType =
  | 'ADD' | 'SUB' | 'AND' | 'OR' | 'SLT' | 'ADDI' | 'SUBI' | 'LOAD' | 'STORE' | 'BEQ' | 'BNE';
export type InstructionFormat = 'R' | 'I' | 'S' | 'B';

export interface InstructionDef {
  format: InstructionFormat;
  opcode: string;
  funct3: string;
  funct7?: string;
  desc: string;
  defaults: [number, number];
  labels: [string, string];
}

const REGS: [string, string] = ['R1 (Source 1)', 'R2 (Source 2)'];
const r = (funct3: string, desc: string, defaults: [number, number], funct7 = '0000000'): InstructionDef =>
  ({ format: 'R', opcode: '0110011', funct3, funct7, desc, defaults, labels: REGS });

export const INSTRUCTION_CATALOG: Record<InstructionType, InstructionDef> = {
  ADD: r('000', 'Arithmetic addition: Rd = Rs1 + Rs2', [25, 17]),
  SUB: r('000', 'Arithmetic subtraction: Rd = Rs1 - Rs2', [64, 22], '0100000'),
  AND: r('111', 'Bitwise logical AND: Rd = Rs1 & Rs2', [15, 9]),
  OR: r('110', 'Bitwise logical OR: Rd = Rs1 | Rs2', [12, 3]),
  SLT: r('010', 'Set Less Than (signed): Rd = (Rs1 < Rs2) ? 1 : 0', [14, 40]),
  ADDI: {
    format: 'I', opcode: '0010011', funct3: '000', defaults: [20, 15],
    desc: 'Add Immediate: Rd = Rs1 + Imm', labels: ['R1 (Source 1)', 'Immediate (12-bit)']
  },
  SUBI: {
    format: 'I', opcode: '0010011', funct3: '000', defaults: [30, 8],
    desc: 'Pseudo-instruction, encoded as ADDI with a negated immediate: Rd = Rs1 - Imm',
    labels: ['R1 (Source 1)', 'Immediate (12-bit)']
  },
  LOAD: {
    format: 'I', opcode: '0000011', funct3: '010', defaults: [4096, 4],
    desc: 'Memory read (LW): Rd = Mem[Rs1 + Offset]', labels: ['R1 (Base address)', 'Offset (12-bit)']
  },
  STORE: {
    format: 'S', opcode: '0100011', funct3: '010', defaults: [4096, 88],
    desc: 'Memory write (SW): Mem[Rs1 + 0] = Rs2', labels: ['R1 (Base address)', 'R2 (Store data)']
  },
  BEQ: {
    format: 'B', opcode: '1100011', funct3: '000', defaults: [10, 10],
    desc: 'Branch if Equal: if (Rs1 == Rs2) PC = PC + 8', labels: REGS
  },
  BNE: {
    format: 'B', opcode: '1100011', funct3: '001', defaults: [10, 4],
    desc: 'Branch if Not Equal: if (Rs1 != Rs2) PC = PC + 8', labels: REGS
  }
};

const PC = 0x00400004;
const BRANCH_OFFSET = 8;
/** Word returned by the modeled data memory for the LOAD walkthrough. */
export const SAMPLE_MEMORY_WORD = 128;

const RS1 = '00001';
const RS2 = '00010';
const RD = '00011';

const bits = (value: number, width: number): string =>
  (value >>> 0).toString(2).padStart(32, '0').slice(32 - width);
const hex = (value: number): string => '0x' + (value >>> 0).toString(16).toUpperCase().padStart(8, '0');

export interface EncodedField { label: string; bits: string; kind: 'imm' | 'reg' | 'funct' | 'rd' | 'opcode' }

/** Allowed range of the second operand (12-bit when it is an immediate). */
export function operandRange(type: InstructionType, operand: 0 | 1): [number, number] {
  if (operand === 1 && INSTRUCTION_CATALOG[type].format === 'I') {
    return type === 'SUBI' ? [-2047, 2048] : [-2048, 2047];
  }
  return [-2147483648, 2147483647];
}

export function encodeInstruction(type: InstructionType, b: number): { fields: EncodedField[]; binary: string; hex: string } {
  const def = INSTRUCTION_CATALOG[type];
  const rs1: EncodedField = { label: 'rs1 [19:15]', bits: RS1, kind: 'reg' };
  const rs2: EncodedField = { label: 'rs2 [24:20]', bits: RS2, kind: 'reg' };
  const funct3: EncodedField = { label: 'funct3 [14:12]', bits: def.funct3, kind: 'funct' };
  const rd: EncodedField = { label: 'rd [11:7]', bits: RD, kind: 'rd' };
  const opcode: EncodedField = { label: 'opcode [6:0]', bits: def.opcode, kind: 'opcode' };

  let fields: EncodedField[];
  if (def.format === 'I') {
    fields = [{ label: 'imm[11:0] [31:20]', bits: bits(type === 'SUBI' ? -b : b, 12), kind: 'imm' }, rs1, funct3, rd, opcode];
  } else if (def.format === 'S') {
    fields = [
      { label: 'imm[11:5] [31:25]', bits: '0000000', kind: 'imm' }, rs2, rs1, funct3,
      { label: 'imm[4:0] [11:7]', bits: '00000', kind: 'imm' }, opcode
    ];
  } else if (def.format === 'B') {
    // B-type scatters imm[12|10:5] and imm[4:1|11]; bit 0 is implicit.
    const imm = bits(BRANCH_OFFSET, 13);
    const bit = (n: number) => imm[12 - n];
    fields = [
      { label: 'imm[12|10:5] [31:25]', bits: bit(12) + imm.slice(2, 8), kind: 'imm' }, rs2, rs1, funct3,
      { label: 'imm[4:1|11] [11:7]', bits: imm.slice(8, 12) + bit(11), kind: 'imm' }, opcode
    ];
  } else {
    fields = [{ label: 'funct7 [31:25]', bits: def.funct7!, kind: 'funct' }, rs2, rs1, funct3, rd, opcode];
  }
  const binary = fields.map((f) => f.bits).join('');
  return { fields, binary, hex: hex(parseInt(binary, 2)) };
}

export interface InstructionStage { name: string; subtitle: string; action: string; bus: string }

export interface InstructionWalkthrough {
  assembly: string;
  aluResult: number;
  destination: string;
  result: string;
  regWrite: boolean;
  aluSrc: boolean;
  stages: InstructionStage[];
}

export function describeInstruction(type: InstructionType, a: number, b: number): InstructionWalkthrough {
  const def = INSTRUCTION_CATALOG[type];
  const isBranch = def.format === 'B';
  const isMemory = type === 'LOAD' || type === 'STORE';
  const regWrite = !isBranch && type !== 'STORE';
  const aluSrc = def.format === 'I' || def.format === 'S';

  let aluResult: number;
  let formula: string;
  switch (type) {
    case 'ADD': case 'ADDI': aluResult = (a + b) | 0; formula = `${a} + ${b}`; break;
    case 'SUB': case 'SUBI': case 'BEQ': case 'BNE': aluResult = (a - b) | 0; formula = `${a} - ${b}`; break;
    case 'AND': aluResult = a & b; formula = `${a} & ${b}`; break;
    case 'OR': aluResult = a | b; formula = `${a} | ${b}`; break;
    case 'SLT': aluResult = a < b ? 1 : 0; formula = `${a} < ${b}`; break;
    case 'LOAD': aluResult = (a + b) | 0; formula = `${a} + ${b}`; break;
    case 'STORE': aluResult = a | 0; formula = `${a} + 0`; break;
  }
  const zero = aluResult === 0;
  const address = hex(aluResult);
  const taken = type === 'BEQ' ? zero : !zero;
  const nextPc = hex(PC + (taken ? BRANCH_OFFSET : 4));

  const destination = isBranch ? 'PC' : type === 'STORE' ? `MEM[${address}]` : 'R3';
  const result = isBranch
    ? `${taken ? 'TAKEN' : 'NOT TAKEN'} → ${nextPc}`
    : String(type === 'LOAD' ? SAMPLE_MEMORY_WORD : type === 'STORE' ? b : aluResult);

  const assembly = isBranch ? `${type} R1, R2, +${BRANCH_OFFSET}`
    : type === 'STORE' ? 'STORE R2, 0(R1)'
    : type === 'LOAD' ? `LOAD R3, ${b}(R1)`
    : def.format === 'I' ? `${type} R3, R1, ${b}`
    : `${type} R3, R1, R2`;

  const aluOp = isMemory || type === 'ADDI' || type === 'SUBI' ? 'ADD' : isBranch ? 'SUB' : type;
  const signals = `RegWrite=${+regWrite}, ALUSrc=${+aluSrc}, MemRead=${+(type === 'LOAD')}, MemWrite=${+(type === 'STORE')}, Branch=${+isBranch}`;
  const flags = `Z=${+zero}, N=${+(aluResult < 0)}`;
  const readsRs2 = def.format !== 'I';

  const last: InstructionStage =
    type === 'LOAD' ? {
      name: 'MEM + WB', subtitle: 'Memory Read & Write Back (MEM/WB)',
      action: `Data memory at ${address} returns ${SAMPLE_MEMORY_WORD} (sample word), which is written into R3.`,
      bus: `MEM[${address}] ──► RegFile Write Port ──► R3 (${SAMPLE_MEMORY_WORD})`
    } : type === 'STORE' ? {
      name: 'MEM WRITE', subtitle: 'Memory Write (MEM)',
      action: `R2 (${b}) is written to data memory at ${address}. No register is written, because RegWrite = 0.`,
      bus: `R2 (${b}) ──► MEM[${address}]`
    } : isBranch ? {
      name: 'PC UPDATE', subtitle: 'Branch Resolution (PC Update)',
      action: `Branch ${taken ? 'taken' : 'not taken'}: PC becomes ${nextPc} (${taken ? `PC + ${BRANCH_OFFSET}` : 'PC + 4'}). No register is written.`,
      bus: `Branch AND condition=${+taken} ──► PC ← ${nextPc}`
    } : {
      name: 'WRITE BACK', subtitle: 'Register Write Back (WB)',
      action: `Result ${aluResult} is written back to destination register R3.`,
      bus: `ALU_Out (${aluResult}) ──► RegFile Write Port ──► R3`
    };

  return {
    assembly, aluResult, destination, result, regWrite, aluSrc,
    stages: [
      {
        name: 'FETCH', subtitle: 'Instruction Fetch (IF)',
        action: `The instruction at PC (${hex(PC)}) is read from memory into the Instruction Register (IR).`,
        bus: `PC (${hex(PC)}) ──► Memory ──► IR Latch`
      },
      {
        name: 'DECODE', subtitle: 'Instruction Decode (ID)',
        action: `The Control Unit decodes opcode ${def.opcode} and selects ALU operation ${aluOp}.`,
        bus: signals
      },
      {
        name: 'REG READ', subtitle: 'Operand Read (RR)',
        action: readsRs2
          ? `The dual-port Register File reads R1 (${a}) and R2 (${b}).`
          : `The Register File reads R1 (${a}). The second ALU input is the sign-extended immediate ${type === 'SUBI' ? -b : b}.`,
        bus: `RegFile[R1] ──► Bus A (${a}) | ${readsRs2 ? 'RegFile[R2]' : 'Sign-extend'} ──► Bus B (${type === 'SUBI' ? -b : b})`
      },
      {
        name: 'EXECUTE', subtitle: 'ALU Execution (EX)',
        action: isMemory ? `The ALU computes the effective address: ${formula} = ${aluResult} (${address}).`
          : isBranch ? `The ALU subtracts to compare the operands: ${formula} = ${aluResult}, so Zero = ${+zero}.`
          : `The ALU computes ${formula} = ${aluResult}.`,
        bus: `ALU_Out ← ${aluResult} | Flags: ${flags}`
      },
      last
    ]
  };
}

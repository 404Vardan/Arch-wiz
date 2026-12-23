// 5-stage pipeline timing for three instructions, and the 2-bit branch predictor.

export type HazardMode = 'IDEAL' | 'STALL' | 'FORWARDING';
export type PipelineCell = { text: string; kind: 'stage' | 'stall' | 'bypass' | 'empty' };

const cells = (row: string): PipelineCell[] =>
  row.split(' ').map((text) =>
    text === '.' ? { text: '—', kind: 'empty' }
    : text === '*' ? { text: 'STALL', kind: 'stall' }
    : text === 'EX!' ? { text: 'EX ⇠', kind: 'bypass' }
    : { text, kind: 'stage' });

// STALL: the register file writes in the first half of a cycle and reads in the second,
// so I2 can decode in the same cycle (C5) as I1's write-back. I3 waits in IF behind it.
export const PIPELINE_TIMELINES: Record<HazardMode, PipelineCell[][]> = {
  IDEAL: [cells('IF ID EX MEM WB . .'), cells('. IF ID EX MEM WB .'), cells('. . IF ID EX MEM WB')],
  FORWARDING: [cells('IF ID EX MEM WB . .'), cells('. IF ID EX! MEM WB .'), cells('. . IF ID EX MEM WB')],
  STALL: [cells('IF ID EX MEM WB . . . .'), cells('. IF * * ID EX MEM WB .'), cells('. . * * IF ID EX MEM WB')]
};

export type BranchState = 0 | 1 | 2 | 3;
export type BranchOutcome = 'TAKEN' | 'NOT_TAKEN';

export const MISPREDICT_PENALTY = 2;

export const predictBranch = (state: BranchState): BranchOutcome => (state >= 2 ? 'TAKEN' : 'NOT_TAKEN');

export const nextBranchState = (state: BranchState, outcome: BranchOutcome): BranchState =>
  (outcome === 'TAKEN' ? Math.min(3, state + 1) : Math.max(0, state - 1)) as BranchState;

import { MISPREDICT_PENALTY } from './pipelineModel';

export const CACHE_MISS_PENALTY = 12; // cycles

/** Iron Law: T = I x CPI x t_clk, in milliseconds. */
export const executionTimeMs = (instructions: number, cpi: number, clockNs: number): number =>
  (instructions * cpi * clockNs) / 1e6;

/** Rates are percentages of all instructions. */
export const pipelinedCpi = (cacheMissPercent: number, mispredictPercent: number): number =>
  1 + (mispredictPercent / 100) * MISPREDICT_PENALTY + (cacheMissPercent / 100) * CACHE_MISS_PENALTY;

export const amdahlSpeedup = (fraction: number, factor: number): number =>
  1 / (1 - fraction + fraction / factor);

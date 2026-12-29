// The dice the page opens with, and what the slider does to the copy.
import { carefulKl, carefulTerms, copyDie, f32, f64, usualKl, usualTerms } from "./kl.mjs";

/** The opening weights. Chosen on purpose, because this pair often goes below zero. */
export const DIE = [3, 1, 1, 2, 1, 2];
/** The copy has its odd faces too heavy and its even faces too light, each by exactly the gap. */
export const NUDGES = [1, -1, 1, -1, 1, -1];
/** What people can choose for a face. Never 0: a face that can't land would need its own rules. */
export const WEIGHTS = { min: 0.25, max: 4, step: 0.25 };
/** The slider goes from 0 (a gap of 5%) to 40 (0.0005%), ten stops for each power of ten. */
export const STOPS = 40;
export const gapAt = (stop) => 10 ** (-1 - stop / 10) / 2;

/** The nearest weight people can choose. */
export function snap(weight) {
  const { min, max, step } = WEIGHTS;
  return Math.min(max, Math.max(min, Math.round(weight / step) * step));
}

export function compare(die, stop, log) {
  const gap = gapAt(stop);
  const copy = copyDie(die, NUDGES, gap);
  return { gap, copy, usual: usualKl(die, copy, f32, log), careful: carefulKl(die, copy), fixed: carefulKl(die, copy, f32) };
}

/** What each face adds to the sum in 32 bits, and how far that is from the same step in 64 bits. */
export function parts(die, copy, differently) {
  const terms = differently ? carefulTerms : usualTerms;
  const right = terms(die, copy, f64);
  return terms(die, copy, f32).map((adds, i) => ({ adds, mistake: adds - right[i] }));
}

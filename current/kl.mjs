// The KL divergence between two dice, worked out two ways. Dice are lists of weights, one per face.
// Formulas from section B.16 and equation 3 of https://arxiv.org/abs/2611.30835. The code is Patch's own.

export const f32 = Math.fround;
/** Rounds nothing itself, so the numbers keep JavaScript's own 64 bits. */
export const f64 = (value) => value;

export const addUp = (values, round) => values.reduce((sum, value) => round(sum + value), 0);

/** What each face adds in the usual formula, p (log p - log q), rounded after every step. */
export function usualTerms(x, y, round = f32, log = Math.log) {
  const sumX = addUp(x.map(round), round);
  const sumY = addUp(y.map(round), round);
  return x.map((weight, i) => {
    const p = round(round(weight) / sumX);
    const q = round(round(y[i]) / sumY);
    return round(p * round(round(log(p)) - round(log(q))));
  });
}

/** x - log(1 + x), without subtracting two nearly equal numbers when x is small. */
export function phi(x, round = f64) {
  if (x < -0.75 || x > 3) return round(x - round(Math.log1p(x)));
  const s = round(x / round(2 + x));
  const z = round(s * s);
  let series = 0;
  for (let k = 36; k >= 1; k -= 1) series = round(round(series * z) + round(1 / (2 * k + 1)));
  return round(round(round(x * x) / round(2 + x)) - round(round(2 * s) * round(z * series)));
}

/**
 * What each face adds in the careful formula, p phi(rho). In exact maths every term is zero or more, so the terms don't cancel.
 * One subtraction of nearly equal numbers is left, in `rest`. The paper does it exactly. `inner` is how it's rounded here.
 */
export function carefulTerms(x, y, round = f64, inner = round) {
  const [a, b] = [x.map(round), y.map(round)];
  const [sumX, sumY] = [addUp(a, round), addUp(b, round)];
  const [innerX, innerY] = [addUp(a, inner), addUp(b, inner)];
  return a.map((weight, i) => {
    const rest = round(inner(b[i] * innerX) - inner(weight * innerY));
    return round(round(weight / sumX) * phi(round(rest / round(weight * sumY)), round));
  });
}

export const usualKl = (x, y, round = f32, log = Math.log) => addUp(usualTerms(x, y, round, log), round);
export const carefulKl = (x, y, round = f64, inner = round) => addUp(carefulTerms(x, y, round, inner), round);

/** The copy: each weight moved by its own share (from -1 to 1) of the gap, stored in 32 bits unless told otherwise. */
export const copyDie = (die, nudges, gap, round = f32) => die.map((weight, i) => round(weight * (1 + gap * nudges[i])));

/** Random numbers from 0 to 1 that are the same on every run (a 32-bit xorshift). */
export function seeded(seed) {
  let state = seed | 0 || 1;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 2 ** 32;
  };
}

/** A random die with weights from 0.2 to 1.2, and its copy. */
export function randomPair(random, gap, round = f32) {
  const die = Array.from({ length: 6 }, () => f32(0.2 + random()));
  return [die, copyDie(die, die.map(() => 2 * random() - 1), gap, round)];
}

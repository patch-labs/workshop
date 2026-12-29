// Measures how often the usual formula goes wrong on random pairs of dice: node measure.mjs
import { carefulKl, f32, f64, randomPair, seeded, usualKl } from "./kl.mjs";
import { compare, DIE, STOPS, WEIGHTS } from "./opening.mjs";

const PAIRS = 20_000;

/** One way of doing the sum, on random pairs whose weights are stored with the same rounding. */
export function measure(gap, pairs = PAIRS, { way = usualKl, round = f32, seed = 2026 } = {}) {
  const random = seeded(seed);
  let sum = 0;
  let below = 0;
  let off = 0;
  for (let i = 0; i < pairs; i += 1) {
    const [die, copy] = randomPair(random, gap, round);
    const truth = carefulKl(die, copy);
    const usual = way(die, copy, round);
    sum += truth;
    if (usual < 0) below += 1;
    if (Math.abs(usual - truth) >= 0.01 * truth) off += 1;
  }
  return { average: sum / pairs, below: below / pairs, off: off / pairs };
}

/** Dice people could set on the page: the share that go below zero at one stop or more, and the worst error of three better sums. */
export function measurePage(dice = PAIRS, seed = 2026) {
  const random = seeded(seed);
  const choices = (WEIGHTS.max - WEIGHTS.min) / WEIGHTS.step + 1;
  let below = 0;
  const worst = { rearranged: 0, exactInside: 0, usual64: 0 };
  for (let i = 0; i < dice; i += 1) {
    const die = DIE.map(() => WEIGHTS.min + WEIGHTS.step * Math.floor(random() * choices));
    let dipped = false;
    for (let stop = 0; stop <= STOPS; stop += 1) {
      const { copy, usual, careful, fixed } = compare(die, stop);
      if (usual < 0) dipped = true;
      const tries = { rearranged: fixed, exactInside: carefulKl(die, copy, f32, f64), usual64: usualKl(die, copy, f64) };
      for (const [name, value] of Object.entries(tries)) worst[name] = Math.max(worst[name], Math.abs(value / careful - 1));
    }
    if (dipped) below += 1;
  }
  return { below: below / dice, worst };
}

if (process.argv[1]?.endsWith("measure.mjs")) {
  const percent = (share) => `${(100 * share).toFixed(1)}%`;
  const table = (title, gaps, options) => {
    console.log(`${title}\n\n| Gap | Average true KL | Below zero | At least 1% off |\n| --- | --- | --- | --- |`);
    for (const gap of gaps) {
      const { average, below, off } = measure(gap, PAIRS, options);
      console.log(`| ${gap} | ${average.toExponential(1)} | ${percent(below)} | ${percent(off)} |`);
    }
    console.log("");
  };
  console.log(`${PAIRS} random pairs of six-faced dice per line\n`);
  table("The usual way, 32 bits", [1e-1, 1e-2, 1e-3, 1e-4, 1e-5]);
  table("The sum done differently, 32 bits", [1e-1, 1e-2, 1e-3, 1e-4, 1e-5], { way: carefulKl });
  table("The usual way, 64 bits", [1e-5, 1e-6, 1e-7, 1e-8], { round: f64 });
  const page = measurePage();
  console.log(`Of ${PAIRS} random dice people could set on the page, ${percent(page.below)} go below zero somewhere on the slider. The most any of them is off there:`);
  console.log(`- rearranged, 32 bits: ${percent(page.worst.rearranged)}`);
  console.log(`- the same, but with the subtraction inside each part done in 64 bits: ${(100 * page.worst.exactInside).toFixed(5)}%`);
  console.log(`- the usual way, 64 bits: ${(100 * page.worst.usual64).toFixed(4)}%`);
}

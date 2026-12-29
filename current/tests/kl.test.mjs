import assert from "node:assert/strict";
import { test } from "node:test";
import { addUp, carefulKl, f32, f64, phi, randomPair, seeded, usualKl } from "../kl.mjs";
import { measure, measurePage } from "../measure.mjs";
import { compare, DIE, gapAt, NUDGES, parts, snap, STOPS, WEIGHTS } from "../opening.mjs";

// A separate way to get the answer: whole numbers only, with 200 bits after the point.
const ONE = 1n << 200n;
const whole = (weight) => {
  const scaled = weight * 2 ** 60;
  assert.ok(Number.isInteger(scaled), "the weight must convert exactly");
  return BigInt(scaled);
};

/** log(a / b) = 2 (s + s^3 / 3 + s^5 / 5 + ...), with s = (a - b) / (a + b). */
function exactLog(a, b) {
  const s = ((a - b) * ONE) / (a + b);
  let power = s;
  let sum = 0n;
  for (let k = 1n; power !== 0n && power !== -1n; k += 2n) {
    sum += power / k;
    power = (((power * s) / ONE) * s) / ONE;
  }
  return 2n * sum;
}

function exactKl(x, y) {
  const [a, b] = [x.map(whole), y.map(whole)];
  const [sumA, sumB] = [a, b].map((die) => die.reduce((sum, weight) => sum + weight, 0n));
  const sum = a.reduce((total, weight, i) => total + weight * exactLog(weight * sumB, b[i] * sumA), 0n);
  return Number(sum / sumA) / 2 ** 200;
}

const near = (value, truth, share) => Math.abs(value - truth) <= share * Math.abs(truth);

test("the exact sum gets a known answer right", () => {
  // Weights 1:1 against 1:3 give log(2 / sqrt 3).
  assert.ok(near(exactKl([1, 1], [1, 3]), Math.log(2 / Math.sqrt(3)), 1e-14));
});

test("identical dice are exactly 0 apart, the careful way", () => {
  assert.equal(carefulKl(DIE, DIE), 0);
  const random = seeded(3);
  for (let i = 0; i < 500; i += 1) {
    const [die] = randomPair(random, 0);
    assert.equal(carefulKl(die, die), 0);
  }
});

test("the careful way is never negative and matches the exact sum", () => {
  const random = seeded(7);
  for (const gap of [0.9, 1e-1, 1e-2, 1e-3, 1e-4, 1e-5]) {
    for (let i = 0; i < 100; i += 1) {
      const [die, copy] = randomPair(random, gap);
      const careful = carefulKl(die, copy);
      assert.ok(careful >= 0);
      assert.ok(near(careful, exactKl(die, copy), 1e-12), `gap ${gap}: ${careful} and ${exactKl(die, copy)}`);
    }
  }
});

test("phi joins up where it changes method", () => {
  for (const x of [-0.75, 3]) assert.ok(near(phi(x), x - Math.log1p(x), 1e-14));
});

test("the opening pair starts right and goes below zero the usual way", () => {
  const start = compare(DIE, 0);
  assert.ok(near(start.usual, start.careful, 0.01));
  let below = 0;
  for (let stop = 0; stop <= STOPS; stop += 1) {
    const { copy, usual, careful } = compare(DIE, stop);
    assert.ok(careful > 0 && near(careful, exactKl(DIE, copy), 1e-12));
    if (usual < 0) below += 1;
  }
  assert.ok(below >= 10, `only ${below} stops are below zero`);
});

test("a browser with a slightly different log shows the same numbers", () => {
  for (const nudge of [1 - 1e-15, 1 + 1e-15]) {
    for (let stop = 0; stop <= STOPS; stop += 1) assert.equal(compare(DIE, stop, (x) => Math.log(x) * nudge).usual, compare(DIE, stop).usual);
  }
});

test("random pairs: fine when far apart, wrong when close", () => {
  assert.deepEqual([measure(1e-1, 2000).below, measure(1e-1, 2000).off], [0, 0]);
  const close = measure(1e-4, 2000);
  assert.ok(close.below > 0.4 && close.below < 0.6 && close.off > 0.99);
});

test("any die people can set gives a careful answer that's right", () => {
  const random = seeded(11);
  for (let i = 0; i < 100; i += 1) {
    const die = DIE.map(() => snap(random() * WEIGHTS.max));
    for (const stop of [0, 20, STOPS]) {
      const { copy, careful } = compare(die, stop);
      assert.ok(careful > 0 && near(careful, exactKl(die, copy), 1e-12));
    }
  }
});

test("chosen weights stay in range and on the steps", () => {
  assert.deepEqual([-1, 0, 0.3, 1.99, 99].map(snap), [0.25, 0.25, 0.25, 2, 4]);
});

test("each face of the twin is off by the gap the page shows", () => {
  for (let stop = 0; stop <= STOPS; stop += 1) {
    const { copy } = compare(DIE, stop);
    copy.forEach((weight, i) => assert.ok(near(weight / DIE[i] - 1, NUDGES[i] * gapAt(stop), 0.015)));
  }
});

test("most dice people can set go below zero somewhere", () => {
  assert.ok(measurePage(1000).below > 0.95);
});

test("the sum done differently stays right in 32 bits, on any die people can set", () => {
  const { rearranged, exactInside, usual64 } = measurePage(1000).worst;
  assert.ok(rearranged < 0.04);
  // What the page blames for the rest: one rounded subtraction. And its claim that 64 bits are enough on this slider.
  assert.ok(exactInside < 1e-6);
  assert.ok(usual64 < 1e-4);
  assert.equal(measure(1e-5, 2000, { way: carefulKl }).below, 0);
});

test("64 bits only move the problem", () => {
  const random = seeded(13);
  for (let i = 0; i < 100; i += 1) {
    const [die, copy] = randomPair(random, 1e-8, f64);
    assert.ok(near(carefulKl(die, copy), exactKl(die, copy), 1e-6));
  }
  assert.equal(measure(1e-5, 2000, { round: f64 }).below, 0);
  assert.ok(measure(1e-8, 2000, { round: f64 }).below > 0.4);
});

test("the parts on the page add up to the numbers above them", () => {
  for (let stop = 0; stop <= STOPS; stop += 1) {
    const { copy, usual, careful, fixed } = compare(DIE, stop);
    for (const [differently, total] of [[false, usual], [true, fixed]]) {
      const sum = parts(DIE, copy, differently);
      assert.equal(addUp(sum.map(({ adds }) => adds), f32), total);
      const right = addUp(sum.map(({ adds, mistake }) => adds - mistake), f64);
      assert.ok(near(right, careful, 1e-4), `stop ${stop}: ${right} and ${careful}`);
      if (differently) assert.ok(sum.every(({ adds }) => adds >= 0));
    }
  }
});

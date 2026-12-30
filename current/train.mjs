// Teaches the counter from random numbers, and writes weights.js: node train.mjs [seed] (under a minute).
// Every operation is written with its own gradient, so there's nothing to install.
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { GREMLIN, KINDS, LONGEST, WIDTH } from "./model.mjs";

const HIDDEN = 2 * WIDTH;
const STEPS = 3500;
const BATCH = 8;

/** Random numbers that are the same each time for the same seed. */
export function dice(seed) {
  let s = (seed * 7919 + 1) | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** `count` random guests. Kinds with a low number come more often, like common words do. */
export const guests = (count, random) => Array.from({ length: count }, () => Math.floor(KINDS * random() ** 1.5));

export function newWeights(random) {
  const gauss = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(6.283185307 * random());
  const weights = {};
  const add = (name, rows, cols, spread, fill = 0) => {
    const size = rows * cols;
    weights[name] = { rows, cols, w: Float32Array.from({ length: size }, () => fill + spread * gauss()), g: new Float32Array(size) };
  };
  add("embed", KINDS + 1, WIDTH, 0.1);
  for (const name of ["query", "key", "value", "out"]) {
    add(name, WIDTH, WIDTH, 1 / Math.sqrt(WIDTH));
    add(`${name}Bias`, 1, WIDTH, 0);
  }
  add("up", WIDTH, HIDDEN, 1 / Math.sqrt(WIDTH));
  add("upBias", 1, HIDDEN, 0);
  add("down", HIDDEN, WIDTH, 1 / Math.sqrt(HIDDEN));
  add("downBias", 1, WIDTH, 0);
  for (const name of ["norm1", "norm2"]) {
    add(`${name}Gain`, 1, WIDTH, 0, 1);
    add(`${name}Bias`, 1, WIDTH, 0);
  }
  add("norm3Gain", 1, WIDTH, 0, 1);
  add("norm3Bias", 1, WIDTH, 0);
  add("read", WIDTH, 1, 0.02);
  add("readBias", 1, 1, 0);
  return weights;
}

/** The model's answer at every place of a sequence, and `back()`, which adds up the gradients. */
export function run(weights, tokens) {
  const tape = [];
  const table = (rows, cols) => ({ rows, cols, w: new Float32Array(rows * cols), g: new Float32Array(rows * cols) });

  function linear(x, name) {
    const { [name]: m, [`${name}Bias`]: b } = weights;
    const n = m.rows;
    const c = m.cols;
    const o = table(x.rows, c);
    for (let i = 0; i < x.rows; i++) {
      for (let j = 0; j < c; j++) o.w[i * c + j] = b.w[j];
      for (let k = 0; k < n; k++) for (let j = 0; j < c; j++) o.w[i * c + j] += x.w[i * n + k] * m.w[k * c + j];
    }
    tape.push(() => {
      for (let i = 0; i < x.rows; i++) {
        for (let j = 0; j < c; j++) b.g[j] += o.g[i * c + j];
        for (let k = 0; k < n; k++) {
          let sum = 0;
          for (let j = 0; j < c; j++) {
            sum += o.g[i * c + j] * m.w[k * c + j];
            m.g[k * c + j] += x.w[i * n + k] * o.g[i * c + j];
          }
          x.g[i * n + k] += sum;
        }
      }
    });
    return o;
  }

  function norm(x, name) {
    const { [`${name}Gain`]: gain, [`${name}Bias`]: bias } = weights;
    const n = x.cols;
    const o = table(x.rows, n);
    const z = new Float32Array(x.w.length);
    const spread = new Float32Array(x.rows);
    for (let i = 0; i < x.rows; i++) {
      const row = x.w.subarray(i * n, i * n + n);
      const mean = row.reduce((sum, a) => sum + a, 0) / n;
      spread[i] = Math.sqrt(row.reduce((sum, a) => sum + (a - mean) ** 2, 0) / n + 1e-5);
      for (let j = 0; j < n; j++) {
        z[i * n + j] = (row[j] - mean) / spread[i];
        o.w[i * n + j] = z[i * n + j] * gain.w[j] + bias.w[j];
      }
    }
    tape.push(() => {
      for (let i = 0; i < x.rows; i++) {
        let a = 0;
        let b = 0;
        for (let j = 0; j < n; j++) {
          const g = o.g[i * n + j];
          gain.g[j] += g * z[i * n + j];
          bias.g[j] += g;
          a += g * gain.w[j];
          b += g * gain.w[j] * z[i * n + j];
        }
        for (let j = 0; j < n; j++) x.g[i * n + j] += (o.g[i * n + j] * gain.w[j] - a / n - (z[i * n + j] * b) / n) / spread[i];
      }
    });
    return o;
  }

  function add(x, y) {
    const o = table(x.rows, x.cols);
    o.w.forEach((_, i) => (o.w[i] = x.w[i] + y.w[i]));
    tape.push(() => o.g.forEach((g, i) => { x.g[i] += g; y.g[i] += g; }));
    return o;
  }

  function relu(x) {
    const o = table(x.rows, x.cols);
    x.w.forEach((a, i) => (o.w[i] = Math.max(0, a)));
    tape.push(() => o.g.forEach((g, i) => { if (x.w[i] > 0) x.g[i] += g; }));
    return o;
  }

  function attention(q, k, v) {
    const n = q.rows;
    const o = table(n, WIDTH);
    const share = new Float32Array(n * n);
    const scale = 1 / Math.sqrt(WIDTH);
    for (let i = 0; i < n; i++) {
      let top = -Infinity;
      for (let j = 0; j <= i; j++) {
        let dot = 0;
        for (let e = 0; e < WIDTH; e++) dot += q.w[i * WIDTH + e] * k.w[j * WIDTH + e];
        share[i * n + j] = dot * scale;
        top = Math.max(top, dot * scale);
      }
      let total = 0;
      for (let j = 0; j <= i; j++) total += share[i * n + j] = Math.exp(share[i * n + j] - top);
      for (let j = 0; j <= i; j++) {
        share[i * n + j] /= total;
        for (let e = 0; e < WIDTH; e++) o.w[i * WIDTH + e] += share[i * n + j] * v.w[j * WIDTH + e];
      }
    }
    tape.push(() => {
      const pull = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        let mean = 0;
        for (let j = 0; j <= i; j++) {
          pull[j] = 0;
          for (let e = 0; e < WIDTH; e++) {
            pull[j] += o.g[i * WIDTH + e] * v.w[j * WIDTH + e];
            v.g[j * WIDTH + e] += share[i * n + j] * o.g[i * WIDTH + e];
          }
          mean += pull[j] * share[i * n + j];
        }
        for (let j = 0; j <= i; j++) {
          const g = share[i * n + j] * (pull[j] - mean) * scale;
          for (let e = 0; e < WIDTH; e++) {
            q.g[i * WIDTH + e] += g * k.w[j * WIDTH + e];
            k.g[j * WIDTH + e] += g * q.w[i * WIDTH + e];
          }
        }
      }
    });
    return o;
  }

  const { embed } = weights;
  const x = table(tokens.length, WIDTH);
  tokens.forEach((token, i) => x.w.set(embed.w.subarray(token * WIDTH, token * WIDTH + WIDTH), i * WIDTH));
  tape.push(() => tokens.forEach((token, i) => { for (let j = 0; j < WIDTH; j++) embed.g[token * WIDTH + j] += x.g[i * WIDTH + j]; }));
  const a = norm(x, "norm1");
  const h = add(x, linear(attention(linear(a, "query"), linear(a, "key"), linear(a, "value")), "out"));
  const answer = linear(norm(add(h, linear(relu(linear(norm(h, "norm2"), "up")), "down")), "norm3"), "read");
  return { answer, back: () => tape.reverse().forEach((step) => step()) };
}

/** Places 0 to 63, squeezed between -1 and 1. */
export const target = (place) => (2 * place) / (LONGEST - 1) - 1;

export function train(seed, { steps = STEPS, log = () => {} } = {}) {
  const random = dice(seed);
  const weights = newWeights(random);
  const all = Object.values(weights);
  const first = all.map(({ w }) => new Float32Array(w.length));
  const second = all.map(({ w }) => new Float32Array(w.length));
  for (let step = 1; step <= steps; step++) {
    let error = 0;
    for (let n = 0; n < BATCH; n++) {
      const { answer, back } = run(weights, [GREMLIN, ...guests(LONGEST - 1, random)]);
      for (let i = 0; i < LONGEST; i++) {
        const miss = answer.w[i] - target(i);
        error += miss * miss;
        answer.g[i] = (2 * miss) / (BATCH * LONGEST);
      }
      back();
    }
    // Adam, with a warm-up, a slow finish and a limit on how big one step can be.
    const speed = 2e-3 * Math.min(1, step / 100) * Math.max(0.01, 0.5 + 0.5 * Math.cos((Math.PI * step) / steps));
    let size = 0;
    for (const { g } of all) for (const a of g) size += a * a;
    const limit = Math.min(1, 1 / Math.sqrt(size));
    all.forEach(({ w, g }, p) => {
      for (let i = 0; i < w.length; i++) {
        const a = g[i] * limit;
        first[p][i] = 0.9 * first[p][i] + 0.1 * a;
        second[p][i] = 0.99 * second[p][i] + 0.01 * a * a;
        w[i] -= (speed * (first[p][i] / (1 - 0.9 ** step))) / (Math.sqrt(second[p][i] / (1 - 0.99 ** step)) + 1e-8);
        g[i] = 0;
      }
    });
    if (step % 500 === 0) log(`step ${step} of ${steps}: typical miss ${(Math.sqrt(error / BATCH / LONGEST) * (LONGEST - 1) / 2).toFixed(2)} guests`);
  }
  return Object.fromEntries(Object.entries(weights).map(([name, { w }]) => [name, Array.from(w, (a) => Number(a.toPrecision(6)))]));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const seed = Number(process.argv[2] ?? 1);
  if (!Number.isInteger(seed)) {
    console.error("The seed must be a whole number: node train.mjs 1");
    process.exit(1);
  }
  const weights = train(seed, { log: console.log });
  const lines = Object.entries(weights).map(([name, list]) => `  ${name}: [${list.join(",")}],`);
  writeFileSync(new URL("weights.js", import.meta.url), `// Everything the counter knows. Written by: node train.mjs ${seed}\nexport default {\n${lines.join("\n")}\n};\n`);
  console.log(`Wrote weights.js: ${Object.values(weights).flat().length} numbers.`);
}

// Prints every number the README and the page give: node measure.mjs [seed]
// Without a seed it measures the model in weights.js. With one, it teaches a new model first (under a minute).
import { count, GREMLIN, gremlinShare, KINDS, LONGEST, recut, shares } from "./model.mjs";
import { dice, guests, train } from "./train.mjs";

const seed = process.argv[2] === undefined ? undefined : Number(process.argv[2]);
if (seed !== undefined && !Number.isInteger(seed)) {
  console.error("The seed must be a whole number: node measure.mjs 2");
  process.exit(1);
}
const weights = seed === undefined ? (await import("./weights.js")).default : train(seed);
const random = dice(1000);
const TRIES = 200;

const table = (gremlins, people) => [...Array(gremlins).fill(GREMLIN), ...guests(people, random)];
const mean = (list) => list.reduce((sum, a) => sum + a, 0) / list.length;
const says = (make) => mean(Array.from({ length: TRIES }, () => count(weights, make())));
const show = (label, value) => console.log(`${label.padEnd(58)} ${value}`);

const misses = [];
const slices = [];
for (let n = 0; n < TRIES; n++) {
  const full = table(1, LONGEST - 1);
  for (let people = 0; people < LONGEST; people++) {
    const tokens = full.slice(0, people + 1);
    const biscuit = shares(weights, tokens);
    misses.push(Math.abs(count(weights, tokens, biscuit) - people));
    if (people > 0) slices.push([people, biscuit[0]]);
  }
}
show("One gremlin, 0 to 63 guests: average miss", mean(misses).toFixed(2));
show("  right once rounded", `${(100 * mean(misses.map((miss) => Number(miss < 0.5)))).toFixed(1)}%`);

let best = { error: Infinity };
for (let k = 1; k < 100; k += 0.05) {
  const error = slices.reduce((sum, [people, slice]) => sum + (slice - k / (k + people)) ** 2, 0);
  if (error < best.error) best = { error, k };
}
const middle = mean(slices.map(([, slice]) => slice));
const spread = slices.reduce((sum, [, slice]) => sum + (slice - middle) ** 2, 0);
show("The gremlin's slice is close to k / (k + guests), with k =", `${best.k.toFixed(1)} (R² ${(1 - best.error / spread).toFixed(3)})`);

for (const gremlins of [1, 2, 3, 4, 5]) show(`20 guests, ${gremlins} gremlin${gremlins > 1 ? "s" : ""}: it says`, says(() => table(gremlins, 20)).toFixed(1));
show("5 guests, no gremlin: it says", says(() => table(0, 5)).toFixed(1));
show("20 guests, no gremlin: it says", says(() => table(0, 20)).toFixed(1));
show("100 guests, 1 gremlin: it says", says(() => table(1, 100)).toFixed(1));

for (const wanted of [5, 10, 40, 60]) {
  const cut = Array.from({ length: TRIES }, () => {
    const other = table(1, wanted);
    const slice = gremlinShare(other, shares(weights, other));
    const tokens = table(1, 20);
    return count(weights, tokens, recut(tokens, shares(weights, tokens), slice));
  });
  show(`20 guests, but the slice from a table of ${wanted}: it says`, mean(cut).toFixed(1));
}

const same = Array.from({ length: KINDS }, (_, kind) => count(weights, [GREMLIN, ...Array(20).fill(kind)]));
show("20 guests of one kind, lowest and highest answer", `${Math.min(...same).toFixed(1)} to ${Math.max(...same).toFixed(1)}`);

// Is the slice everything? Hold it still and change who's at the table.
const held = (tokens) => count(weights, tokens, recut(tokens, shares(weights, tokens), 0.35));
const range = (list) => `${Math.min(...list).toFixed(1)} to ${Math.max(...list).toFixed(1)}`;
show("Slice held at 35%, 20 guests, 200 tables: it says", range(Array.from({ length: TRIES }, () => held(table(1, 20)))));
const others = table(1, 19);
show("  only the last guest changes, all 48 kinds", range(Array.from({ length: KINDS }, (_, kind) => held([...others, kind]))));
const last = others.at(-1);
show("  everyone but the last guest changes, 200 tables", range(Array.from({ length: TRIES }, () => held([...table(1, 19), last]))));
const alone = slices.map(([people, slice]) => Number(Math.abs((best.k * (1 - slice)) / slice - people) < 0.5));
show("Going by the slice alone, k / (k + guests): right", `${(100 * mean(alone)).toFixed(1)}%`);

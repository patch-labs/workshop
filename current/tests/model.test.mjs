import assert from "node:assert/strict";
import { test } from "node:test";
import { count, GREMLIN, gremlinShare, KINDS, recut, shares, WIDTH } from "../model.mjs";
import { dice, guests, newWeights, run, target, train } from "../train.mjs";
import weights from "../weights.js";

const table = (gremlins, people, random) => [...Array(gremlins).fill(GREMLIN), ...guests(people, random)];
const near = (value, wanted, slack, message) => assert.ok(Math.abs(value - wanted) <= slack, `${message ?? "value"}: ${value}, wanted ${wanted}`);

test("the shipped model counts right with one gremlin and up to 63 guests", () => {
  const random = dice(5);
  let right = 0;
  for (let people = 0; people < 64; people++) for (let n = 0; n < 10; n++) right += Math.round(count(weights, table(1, people, random))) === people;
  assert.ok(right >= 0.99 * 640, `${right} of 640`);
});

test("the biscuit is always whole, and nobody gets a negative slice", () => {
  for (const [gremlins, people] of [[0, 3], [1, 0], [1, 40], [8, 120]]) {
    const biscuit = shares(weights, table(gremlins, people, dice(2)));
    near(biscuit.reduce((sum, a) => sum + a, 0), 1, 1e-9);
    assert.ok(biscuit.every((slice) => slice >= 0));
  }
});

test("only the slice changes the answer: 20 guests, cut like another table", () => {
  const random = dice(6);
  for (const wanted of [5, 10, 40]) {
    let total = 0;
    for (let n = 0; n < 50; n++) {
      const other = table(1, wanted, random);
      const tokens = table(1, 20, random);
      total += count(weights, tokens, recut(tokens, shares(weights, tokens), gremlinShare(other, shares(weights, other))));
    }
    near(total / 50, wanted, 1.5, `cut like a table of ${wanted}`);
  }
});

test("cutting keeps the biscuit whole", () => {
  const tokens = table(2, 9, dice(3));
  const biscuit = recut(tokens, shares(weights, tokens), 0.3);
  near(gremlinShare(tokens, biscuit), 0.3, 1e-9);
  near(biscuit.reduce((sum, a) => sum + a, 0), 1, 1e-9);
});

test("the page's model and the one that was trained give the same answers", () => {
  const random = dice(7);
  const trained = newWeights(random);
  for (const [name, list] of Object.entries(weights)) trained[name].w.set(list);
  const tokens = table(1, 30, random);
  const { answer } = run(trained, tokens);
  tokens.forEach((_, i) => near(count(weights, tokens.slice(0, i + 1)), ((answer.w[i] + 1) / 2) * 63, 0.01, `place ${i}`));
});

test("the hand-written gradients match measured ones", () => {
  const random = dice(1);
  const fresh = newWeights(random);
  const tokens = table(1, 11, random);
  const loss = () => run(fresh, tokens).answer.w.reduce((sum, a, i) => sum + (a - target(i)) ** 2, 0);
  const { answer, back } = run(fresh, tokens);
  answer.w.forEach((a, i) => (answer.g[i] = 2 * (a - target(i))));
  back();
  for (const [name, { w, g }] of Object.entries(fresh)) {
    const i = g.reduce((best, a, j) => (Math.abs(a) > Math.abs(g[best]) ? j : best), 0);
    const before = w[i];
    w[i] = before + 3e-3;
    const more = loss();
    w[i] = before - 3e-3;
    const less = loss();
    w[i] = before;
    near((more - less) / 6e-3, g[i], 0.03 * Math.abs(g[i]) + 0.01, name);
  }
});

test("training starts to work, and gives the same model for the same seed", () => {
  const short = train(1, { steps: 30 });
  assert.deepEqual(short, train(1, { steps: 30 }));
  assert.equal(short.embed.length, (KINDS + 1) * WIDTH);
});

test("the slice matters most, but it isn't everything", () => {
  const random = dice(8);
  const held = (slice) => Array.from({ length: 100 }, () => {
    const tokens = table(1, 20, random);
    return count(weights, tokens, recut(tokens, shares(weights, tokens), slice));
  });
  const [small, big] = [held(0.2), held(0.6)];
  assert.ok(Math.min(...small) > 2 * Math.max(...big), "the slice moves the answer more than the guests do");
  assert.ok(Math.max(...small) - Math.min(...small) > 2, "the same slice doesn't always give the same answer");
});

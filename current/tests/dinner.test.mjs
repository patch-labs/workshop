import assert from "node:assert/strict";
import { test } from "node:test";
import { BETS, KNIFE, MOST, newGuest, serve } from "../dinner.mjs";
import { dice } from "../train.mjs";
import weights from "../weights.js";

const random = dice(11);
const dinner = (gremlins, people, slice = null) => ({ gremlins, guests: Array.from({ length: people }, () => newGuest(random)), slice });
const says = (table) => serve(weights, table).says;

test("a second gremlin halves the first screen's 12 guests", () => {
  for (let n = 0; n < 200; n++) {
    const table = dinner(1, 12);
    assert.ok(Math.abs(says(table) - 12) <= 1);
    assert.ok(Math.abs(says({ ...table, gremlins: 2 }) - 6) <= 1);
  }
});

test("each bet can be won, nearly every time, and isn't won at the start", () => {
  const [half, house, cooks, knife] = BETS;
  const wins = (bet, make) => Array.from({ length: 100 }, make).filter((table) => bet.won(table, says(table))).length;
  assert.ok(wins(half, () => dinner(2, 20)) >= 90);
  assert.equal(wins(house, () => dinner(0, 5)), 100);
  assert.equal(wins(cooks, () => dinner(1, 120)), 100);
  for (let n = 0; n < 100; n++) {
    const table = dinner(1, 20);
    const cuts = Array.from({ length: 161 }, (_, i) => KNIFE.min + i * 0.005);
    assert.ok(cuts.some((slice) => knife.won({ ...table, slice }, says({ ...table, slice }))), "no cut wins");
  }
  for (const bet of BETS) assert.equal(wins(bet, () => dinner(1, 12)), 0);
});

test("odd tables don't break it", () => {
  assert.equal(says(dinner(0, 0)), null);
  assert.equal(says(dinner(3, 0)), 0);
  assert.ok(Number.isInteger(says(dinner(MOST.gremlins, MOST.guests))));
});

test("swapping seats changes nothing, apart from the last one", () => {
  const table = dinner(1, 30);
  const { guests } = table;
  const swapped = { ...table, guests: [...guests.slice(0, -1).reverse(), guests.at(-1)] };
  assert.equal(says(swapped), says(table));
});

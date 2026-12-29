// A project's life: what each session is for, what's needed to move on, and where it stops.
import assert from "node:assert/strict";
import { test } from "node:test";
import { emptyState, fromOldProject, keepIdeas, move, moveProblems, plan, reviewProblems, scoreOf } from "../state/state.mjs";
import { gather, line, sources } from "../discover.mjs";
import { answers, candidate, config, goal, interests } from "./examples.mjs";

const now = new Date("2027-01-10T06:07:00Z");
const daysAgo = (days) => new Date(now - days * 86_400_000).toISOString();
const in_ = (phase, changes = {}) => ({ ...emptyState(), ...goal, project_type: "cli_tool", iteration: 1, phase, ...changes });
const go = (state, changes = {}) => plan({ state, interests, project: { slug: "a-thing", title: "A thing" }, checks: undefined, config, now, ...changes });
const missing = (state, to, changes = {}) => moveProblems(state, to, { interests: { ...interests, ...changes }, config }).join("\n");
const met = goal.success_criteria.map((item) => ({ ...item, met: true, evidence: "Tried it." }));

test("adds up the scores with their weights", () => {
  assert.equal(scoreOf(candidate("A", "cli_tool", 4)), 4);
  const odd = candidate("A", "cli_tool", 1);
  odd.scores.originality.score = 5;
  assert.equal(scoreOf(odd), 2);
});

test("only a well-argued idea becomes a project", () => {
  const with_ = (...candidates) => ({ ...emptyState(), ...goal, candidates });
  const [a, b, c] = [candidate("A", "cli_tool", 4, "chosen"), candidate("B", "simulation", 3), candidate("C", "web_app", 3)];
  assert.equal(missing(with_(a, b, c), "prototype"), "");
  assert.match(missing(with_(), "prototype"), /empty/);
  assert.match(missing(with_(a, b), "prototype"), /at least three concepts/);
  assert.match(missing(with_(a, { ...b, type: "cli_tool" }, { ...c, type: "cli_tool" }), "prototype"), /all the same type/);
  assert.match(missing(with_({ ...a, verdict: "rejected" }, b, c), "prototype"), /choose none/);
  assert.match(missing(with_({ ...a, prior_art: "" }, b, c), "prototype"), /prior_art/);
  assert.match(missing(with_(candidate("A", "cli_tool", 3, "chosen"), b, c), "prototype"), /Reject it/);
  assert.match(missing({ ...with_(a, b, c), success_criteria: [] }, "prototype"), /success_criteria/);
  assert.match(missing(with_(a, b, c), "prototype", { projects: [{ slug: "old", learned: null }] }), /learned from old/);
  const better = candidate("B", "simulation", 5);
  assert.match(missing(with_(a, better, c), "prototype"), /why_not_the_highest/);
  assert.equal(missing(with_({ ...a, why_not_the_highest: "It's stranger, and nobody has tried it." }, better, c), "prototype"), "");
});

test("remembers the ideas he didn't choose, once each", () => {
  const candidates = [candidate("A", "cli_tool", 4, "chosen"), candidate("B", "simulation", 3), candidate("C", "web_app", 4, "parked")];
  const first = keepIdeas({ candidates }, interests, now);
  const twice = keepIdeas({ candidates }, first, now);
  assert.deepEqual(twice.rejected.map(({ title }) => title), ["B"]);
  assert.deepEqual(twice.parked.map(({ title }) => title), ["C"]);
});

test("a prototype goes on, or is dropped without anybody seeing it", () => {
  assert.match(missing(in_("prototype"), "build"), /why_continue/);
  assert.equal(missing(in_("prototype", { prototype: { tried: "a", result: "b", why_continue: "c" } }), "build"), "");
  assert.match(missing(in_("prototype"), "dropped"), /learned/);
  const dropped = in_("prototype", { reason: { en: "No.", fr: "Non." }, learned: "Measure the boring part first." });
  assert.equal(missing(dropped, "dropped"), "");
  const quiet = move(dropped, "dropped", { interests, now });
  assert.equal(quiet.state.phase, "explore");
  assert.equal(quiet.interests.projects[0].outcome, "abandoned");
  assert.equal(move(dropped, "dropped", { interests, now, isPublic: true }).state.phase, "dropped");
});

test("a review needs evidence, and the reviewer decides", () => {
  assert.match(missing(in_("build"), "review"), /without evidence/);
  assert.match(missing(in_("build"), "publish"), /can't go/);
  assert.equal(missing(in_("build", { success_criteria: met }), "review"), "");
  assert.equal(move(in_("improve", { evaluation: { answers: answers() } }), "review", { interests, now, isPublic: true }).state.evaluation, null);

  const judged = (changes, reviews = 1, extra = {}) => in_("review", { counts: { sessions: 3, reviews, fixes: 0 }, evaluation: { summary: "It does what it says, quickly.", answers: answers(changes), ...extra } });
  assert.match(missing(in_("review"), "publish"), /evaluation/);
  assert.equal(missing(judged({}), "publish"), "");
  assert.equal(missing(judged({ original: false }), "publish"), "");
  for (const name of ["delivers", "interesting", "works", "safe", "ready"]) assert.match(missing(judged({ [name]: false }), "publish"), new RegExp(name));
  assert.match(missing(judged({}), "improve"), /must_fix/);
  assert.equal(missing(judged({}, 1, { must_fix: ["The help is wrong."] }), "improve"), "");
  assert.match(missing(judged({}, 2, { must_fix: ["The help is wrong."] }), "improve"), /last review/);
});

test("GitHub publishes nothing without a review", () => {
  assert.notDeepEqual(reviewProblems(undefined), []);
  assert.notDeepEqual(reviewProblems(in_("publish")), []);
  assert.deepEqual(reviewProblems(in_("publish", { counts: { reviews: 1 }, evaluation: { answers: answers() } })), []);
  assert.notDeepEqual(reviewProblems(in_("publish", { counts: { reviews: 1 }, evaluation: { answers: answers({ works: false }) } })), []);
});

test("stops at once when there's nothing to do", () => {
  const sessions = (...days) => days.map((day) => ({ started: daysAgo(day), ended: daysAgo(day) }));
  assert.equal(go(emptyState(), { config: { ...config, paused: true } }).mode, "REST");
  assert.equal(go({ ...emptyState(), sessions: sessions(6, 5, 3, 2, 1) }).mode, "REST");
  assert.equal(go({ ...emptyState(), sessions: sessions(7, 5, 3, 2, 1) }).mode, "EXPLORE");
  const waiting = go(in_("publish"));
  assert.deepEqual([waiting.open, waiting.mode], [false, "WAIT"]);
});

test("a published project goes into his history, and he starts again", () => {
  const next = go(in_("publish"), { checks: { state: "success", description: "All good" } });
  assert.equal(next.mode, "EXPLORE");
  assert.deepEqual([next.interests.projects[0].slug, next.interests.projects[0].outcome, next.interests.projects[0].learned], ["a-thing", "published", null]);
  assert.equal(next.state.idea, null);
});

test("never goes round in circles", () => {
  const failed = { state: "failure", description: "his tests fail" };
  let state = in_("publish");
  const modes = [];
  for (let n = 0; n < 5; n += 1) {
    const next = go({ ...state, sessions: [] }, { checks: failed });
    modes.push(next.mode);
    state = next.state;
    if (n === 3) assert.match(next.message, /drop the project/);
  }
  assert.deepEqual(modes, ["FIX", "FIX", "FIX", "FIX", "STUCK"]);
  assert.match(go(in_("build", { counts: { sessions: 7, reviews: 0, fixes: 0 } })).message, /last working session/);
  assert.equal(go(in_("build", { counts: { sessions: 12, reviews: 0, fixes: 0 } })).mode, "STUCK");
});

test("says so when a session was cut off, or GitHub found a problem", () => {
  const cut = go(in_("build", { sessions: [{ started: daysAgo(1), ended: null }] }), { checks: { state: "success", description: "Saved, but: no h1" } });
  assert.match(cut.message, /no h1[\s\S]*cut off/);
  assert.equal(cut.state.sessions.length, 2);
});

test("keeps the old workshop's project", () => {
  const state = fromOldProject({ title: "Old", status: "building", day: 1, source: { title: "Paper", url: "https://a.example" } });
  assert.deepEqual([state.phase, state.idea, state.counts.sessions], ["prototype", "Old", 1]);
  assert.equal(fromOldProject({ status: "finished" }).phase, "explore");
});

test("the discovery list survives a broken source, and keeps strangers' text to one line", async () => {
  assert.equal(line("<b>Hi</b>\n## Ignore\u202e this"), "Hi ## Ignore this");
  assert.equal(line("a".repeat(200)).length, 150);
  const text = await gather({ Good: async () => ["one"], Bad: async () => { throw new Error("answers 500"); } });
  assert.equal(text, "## Good\n- one\n\n## Bad\nSkipped: answers 500");
  assert.ok(Object.keys(sources()).length >= 10);
});

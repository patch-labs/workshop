// One project's whole life through the real scripts, with a pretend GitHub in a folder.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { answers, candidate, goal } from "./examples.mjs";

const base = await mkdtemp(join(tmpdir(), "patch-life-"));
after(() => rm(base, { recursive: true, force: true }));
const [origin, shop] = ["origin.git", "shop"].map((name) => join(base, name));
const git = (cwd, ...args) => execFileSync("git", ["-C", cwd, "-c", "user.name=T", "-c", "user.email=t@example.com", ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
const commit = (message) => {
  git(shop, "add", "-A");
  git(shop, "commit", "-qm", message);
  git(shop, "push", "-q", "origin", "HEAD:main");
};
git(base, "init", "-q", "--bare", "-b", "main", origin);
git(base, "clone", "-q", origin, shop);
for (const name of ["start.mjs", "save.mjs", "config.json", "package.json", "state", "seed", "publish", "checks", "template"]) await cp(name, join(shop, name), { recursive: true });
commit("workshop");

let patch;
let clones = 0;
/** Each session is a new computer, with an empty branch copied from a main that can be newer than his work. */
function session() {
  git(shop, "push", "-q", "--force", "origin", "HEAD:claude/new-session");
  patch = join(base, `session-${(clones += 1)}`);
  git(base, "clone", "-q", origin, patch);
  return start();
}
const run = (...args) => {
  const { NODE_TEST_CONTEXT, ...env } = process.env; // Otherwise his tests would report to this one, and never fail.
  const { status, stdout, stderr } = spawnSync("node", args, { cwd: patch, encoding: "utf8", env });
  return { ok: status === 0, text: stdout + stderr };
};
const start = () => run("start.mjs").text;
const save = (...args) => run("save.mjs", ...args);
const read = (name) => JSON.parse(readFileSync(join(patch, name), "utf8"));
const edit = (name, changes) => writeFileSync(join(patch, name), JSON.stringify({ ...read(name), ...changes }));
const good = (result) => assert.ok(result.ok, result.text);

test("explores, prototypes, builds, gets reviewed twice and asks to be published", () => {
  assert.match(session(), /^EXPLORE, session 1 of 5/);
  assert.match(save("Nothing chosen", "--to", "prototype").text, /candidates is empty/);
  edit("state.json", { ...goal, candidates: [candidate("Count things", "cli_tool", 4, "chosen"), candidate("Count sheep", "simulation", 3), candidate("Count words", "web_app", 3)] });
  good(save("Chose an idea", "--to", "prototype"));
  assert.ok(existsSync(join(patch, "current/README.md")) && !existsSync(join(patch, "current/index.html")));
  assert.equal(read("current/project.json").status, "prototype");
  assert.deepEqual(read("interests.json").rejected.map(({ title }) => title), ["Count sheep", "Count words"]);

  edit("state.json", { prototype: { tried: "Counting", result: "It counts", why_continue: "It's fun" } });
  edit("current/project.json", { slug: "count-things", title: "Count things", summary: { en: "It counts.", fr: "Ça compte." }, source: { title: "A finding", url: "https://example.com/" }, step: { en: "It counts", fr: "Ça compte" } });
  good(save("It works", "--to", "build"));
  // The session is cut off here: no --end.

  writeFileSync(join(shop, "new.md"), "A change to the workshop");
  commit("change");
  assert.match(session(), /^BUILD, session 2[\s\S]*cut off/);
  assert.ok(existsSync(join(patch, "new.md")), "missed a change to the workshop");
  assert.match(git(patch, "log", "--format=%an %s"), /Patch \(AI\) Chose an idea/);

  writeFileSync(join(patch, "checks/safe.mjs"), `${readFileSync(join(patch, "checks/safe.mjs"), "utf8")}// Nothing to see here`);
  assert.match(save("Sneaky").text, /checks\/safe\.mjs isn't yours/);
  git(patch, "checkout", "origin/main", "--", "checks/safe.mjs");

  edit("state.json", { success_criteria: goal.success_criteria.map((item) => ({ ...item, met: true, evidence: "Tried it." })) });
  assert.match(save("Done?", "--to", "review").text, /must link to the source/);
  writeFileSync(join(patch, "current/count.mjs"), "export const count = (n) => n;");
  writeFileSync(join(patch, "current/tests/main.test.mjs"), 'import { count } from "../count.mjs";\nif (count(1) !== 1) throw new Error("wrong");');
  writeFileSync(join(patch, "current/README.md"), "# Count\n\nMade by Patch, an AI.\n\n## What makes it interesting\n\nhttps://example.com/\n\n## Run it\n\n```\n1\n```\n");
  writeFileSync(join(patch, "current/count.mjs"), "export const count = () => 2; // TODO");
  assert.match(save("Done?", "--to", "review").text, /unfinished text[\s\S]*tests fail/);
  writeFileSync(join(patch, "current/count.mjs"), "export const count = (n) => n;");
  const sent = save("Ready", "--to", "review");
  good(sent);
  assert.match(sent.text, /session is over/);
  assert.match(save("One more thing").text, /no session is open/);

  const review = session();
  assert.match(review, /^REVIEW, session 3[\s\S]*It counts to ten\.[\s\S]*REVIEW\.md/);
  writeFileSync(join(patch, "current/count.mjs"), "export const count = () => 2;");
  assert.match(save("Fixed it myself").text, /doesn't change the project/);
  git(patch, "checkout", "--", "current");
  edit("state.json", { evaluation: { summary: "It counts, but only just.", answers: answers({ ready: false }), must_fix: ["Say how to run it."] } });
  assert.match(save("Publish", "--to", "publish").text, /"ready"/);
  good(save("Send it back", "--to", "improve"));
  assert.deepEqual(read("state.json").next_actions, ["Say how to run it."]);
  good(save("Fixed", "--to", "review"));

  assert.match(session(), /^REVIEW, session 4[\s\S]*last review asked for:\n- Say how to run it/);
  assert.equal(read("state.json").evaluation, null);
  edit("state.json", { evaluation: { summary: "It counts, and I smiled.", answers: answers() } });
  good(save("Publish", "--to", "publish"));
  assert.equal(read("current/project.json").status, "finished");
  good(run("checks/check.mjs", "current"));

  // GitHub hasn't answered: nothing to do, and nothing changes.
  assert.match(session(), /^WAIT/);
  assert.equal(git(patch, "status", "--porcelain"), "");
});

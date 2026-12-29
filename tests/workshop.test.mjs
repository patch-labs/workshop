// A good project gets published, a bad one is refused. Nothing here talks to GitHub.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { check, POLICY } from "../checks/check.mjs";
import { findChrome } from "../checks/browser.mjs";
import { stageOf } from "../publish/pick.mjs";
import { publish } from "../publish/publish.mjs";
import { today } from "../start.mjs";

const root = await mkdtemp(join(tmpdir(), "patch-test-"));
after(() => rm(root, { recursive: true, force: true }));

const source = { title: "A paper", url: "https://arxiv.org/abs/2612.45198" };
const good = {
  slug: "count-things", title: "Count things", summary: { en: "It counts.", fr: "Ça compte." }, source,
  day: 7, step: { en: "Finished it", fr: "Terminé" }, status: "finished",
};
const page = (extra = "") => `<!doctype html><html lang="en"><head><meta charset="utf-8" />${POLICY}
<meta name="viewport" content="width=device-width, initial-scale=1" /><title>Count</title></head>
<body><h1>Count</h1><button>Add one</button>${extra}<p>Made by Patch, an AI. <a href="${source.url}">Source</a></p><script type="module" src="main.js"></script></body></html>`;
let made = 0;

/** A finished project, with some files changed. `null` removes one. */
async function project(changes = {}) {
  const folder = join(root, String((made += 1)));
  const files = {
    "project.json": JSON.stringify(good),
    "README.md": `# Count\n\nMade by Patch, an AI.\n\n${source.url}\n`,
    LICENSE: "MIT",
    "index.html": page(),
    "main.js": "document.querySelector('button').onclick = () => {};",
    "tests/main.test.mjs": "",
    ...changes,
  };
  await mkdir(join(folder, "tests"), { recursive: true });
  for (const [name, text] of Object.entries(files)) if (text !== null) await writeFile(join(folder, name), text);
  return folder;
}
const offline = { source: async () => [], demo: async () => [] };
const json = (changes) => ({ "project.json": JSON.stringify({ ...good, ...changes }) });

test("accepts a finished project", async () => {
  assert.deepEqual(await check(await project(), offline), []);
});

test("refuses what isn't safe, even on day 1", async () => {
  const early = { ...good, day: 1, status: "building" };
  const bad = {
    "looks like a secret": { "main.js": `const key = "ghp_${"a".repeat(36)}";` },
    "hidden file": { ".env": "A=1" },
    "too big": { "model.bin": Buffer.alloc(11 * 1024 * 1024) },
    'must say "Made by Patch': { "README.md": source.url },
    "link to the source": { "README.md": "Made by Patch, an AI" },
  };
  for (const [reason, changes] of Object.entries(bad)) {
    const problems = await check(await project({ "project.json": JSON.stringify(early), ...changes }), offline);
    assert.ok(problems.some((problem) => problem.includes(reason)), `${reason}: ${problems}`);
  }
  const linked = await project();
  await symlink("/etc/hosts", join(linked, "hosts"));
  assert.match((await check(linked, offline)).join(), /not a plain file/);
  assert.match((await check(join(root, "nothing"), offline)).join(), /missing/);
});

test("refuses a bad project.json", async () => {
  const bad = [{ slug: "../portfolio" }, { slug: "workshop" }, { title: "<b>Hi</b>" }, { summary: { en: "Only English." } }, { source: { title: "A", url: "http://a.example" } }, { day: 8 }, { status: "done" }, { status: "dropped" }];
  for (const changes of bad) assert.notDeepEqual(await check(await project(json(changes)), offline), [], JSON.stringify(changes));
  assert.equal(stageOf("{"), "invalid");
  assert.equal(stageOf(JSON.stringify(good)), "finished");
});

test("opens the page from day 2, so problems show early", async () => {
  const demo = async () => ["the page is broken"];
  const on = async (changes) => check(await project(json(changes)), { ...offline, demo });
  assert.deepEqual(await on({ day: 1, status: "building" }), []);
  assert.deepEqual(await on({ day: 2, status: "building" }), ["the page is broken"]);
});

test("refuses an unfinished project", async () => {
  const bad = [{ LICENSE: null }, { "index.html": null }, { "tests/main.test.mjs": null }, { "index.html": page().replace(POLICY, "") }, { "index.html": page().replace("<head>", "<head><script src='a.js'></script>") }, { "main.js": "// TODO" }, json({ day: 5 })];
  for (const changes of bad) assert.notDeepEqual(await check(await project(changes), offline), [], JSON.stringify(changes).slice(0, 80));
});

test("the template keeps the security line, and can't be published as it is", async () => {
  assert.ok((await readFile("template/index.html", "utf8")).includes(POLICY));
  const folder = join(root, "template");
  await cp("template", folder, { recursive: true });
  assert.notDeepEqual(await check(folder, offline), []);
});

test("tries the demo in Chrome", { skip: !findChrome() && "Chrome isn't installed" }, async () => {
  const run = async (changes) => (await check(await project(changes), { source: offline.source })).join("\n");
  const cases = [
    ["", {}],
    ["error: Error: oops", { "main.js": "throw new Error('oops');" }],
    ["scrolls sideways", { "index.html": page('<div style="width:2000px">wide</div>') }],
    ["button has no name", { "index.html": page("<button></button>") }],
    ["Content Security Policy", { "main.js": "fetch('https://example.com/track');" }],
  ];
  const results = await Promise.all(cases.map(([, changes]) => run(changes)));
  cases.forEach(([expected], index) => (expected ? assert.ok(results[index].includes(expected), `${expected}: ${results[index]}`) : assert.equal(results[index], "")));
});

/** A pretend GitHub that remembers what it was asked. */
function fakeGithub(repos = {}) {
  const calls = [];
  const api = async (method, path, body) => {
    calls.push(`${method} ${path}`);
    const name = path.split("/")[3]?.split("?")[0];
    if (path.startsWith("/orgs/")) {
      if (method === "GET") return { status: 200, data: Object.entries(repos).map(([key, repo]) => ({ name: key, ...repo })) };
      repos[body.name] = { size: 0, topics: [], ...body };
      return { status: 201, data: {} };
    }
    if (!repos[name]) return { status: 404, data: {} };
    if (path.endsWith("/topics")) repos[name].topics = body.names;
    else if (path.endsWith("/pages")) repos[name].pages = true;
    else if (method === "PATCH") Object.assign(repos[name], body);
    return { status: 200, data: repos[name] };
  };
  return { api, repos, calls };
}

test("creates a repo, then publishes when the checks pass", async () => {
  const hub = fakeGithub();
  let pushes = 0;
  const go = async (changes, passed, reason) => publish({ folder: await project(json(changes)), sha: "abc", passed, reason, api: hub.api, push: async () => (pushes += 1) });
  assert.equal(await go({ day: 1, status: "building" }, true), "");
  assert.deepEqual(hub.repos["count-things"].topics, ["patch-project", "made-by-ai", "building"]);
  assert.equal(await go({}, false, "his tests fail"), "his tests fail");
  assert.equal(hub.repos["count-things"].pages, undefined);
  assert.equal(await go({}, true), "");
  assert.equal(hub.repos["count-things"].pages, true);
  assert.ok(hub.repos["count-things"].topics.includes("published"));
  assert.match(await go({}, true), /already closed/);
  assert.equal(pushes, 3);
});

test("never touches other repos, and does one project at a time", async () => {
  const push = async () => assert.fail("pushed");
  const go = async (repos, changes = {}) => publish({ folder: await project(changes), sha: "abc", passed: true, api: fakeGithub(repos).api, push });
  assert.match(await go({ "count-things": { size: 10, topics: [] } }), /isn't one of Patch's/);
  assert.match(await go({ "count-things": { size: 10, topics: ["building"], archived: true } }), /already closed/);
  assert.match(await go({ other: { size: 10, topics: ["building"] } }), /finish or drop other first/);
  assert.match(await go({}, { ".env": "A=1" }), /hidden file/);
});

test("archives a dropped project, with its reason", async () => {
  const hub = fakeGithub({ "count-things": { size: 1, topics: ["building"] } });
  const reason = { en: "It didn't count.", fr: "Ça ne comptait pas." };
  const changes = { ...json({ day: 3, status: "dropped", reason }), "README.md": `Made by Patch, an AI ${source.url} ${reason.en}` };
  assert.equal(await publish({ folder: await project(changes), sha: "abc", passed: true, api: hub.api, push: async () => {} }), "");
  assert.equal(hub.repos["count-things"].archived, true);
});

test("keeps every day in the history, and brings in changes to the workshop", async () => {
  const base = join(root, "git");
  await mkdir(base);
  const git = (cwd, ...args) => execFileSync("git", ["-C", cwd, "-c", "user.name=T", "-c", "user.email=t@example.com", ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  const [origin, shop, patch] = ["origin.git", "shop", "patch"].map((name) => join(base, name));
  git(base, "init", "-q", "--bare", "-b", "main", origin);
  git(base, "clone", "-q", origin, shop);
  for (const name of ["start.mjs", "publish", "checks", "template"]) await cp(name, join(shop, name), { recursive: true });
  git(shop, "add", "-A");
  git(shop, "commit", "-qm", "workshop");
  git(shop, "push", "-q", "origin", "HEAD:main");
  git(base, "clone", "-q", origin, patch);
  const start = () => execFileSync("node", ["start.mjs"], { cwd: patch, encoding: "utf8" });

  assert.match(start(), /^NEW/);
  for (const day of [1, 2]) {
    if (day > 1) {
      // The cloud gives him an empty branch each day, copied from a main that can be newer than his work.
      git(shop, "push", "-q", "origin", "HEAD:claude/new-session");
      assert.match(start(), /^CONTINUE: do day 2/);
    }
    await writeFile(join(patch, "current/project.json"), JSON.stringify({ ...good, day, status: "building" }));
    git(patch, "add", "-A");
    git(patch, "commit", "-qm", `Day ${day}`);
    git(patch, "push", "-q", "origin", "HEAD:claude/patch");
    await writeFile(join(shop, "new.md"), `Change ${day}`);
    git(shop, "add", "-A");
    git(shop, "commit", "-qm", `change ${day}`);
    git(shop, "push", "-q", "origin", "HEAD:main");
  }
  start();
  assert.equal(await readFile(join(patch, "new.md"), "utf8"), "Change 2");
  const log = git(patch, "log", "--format=%s");
  assert.ok(log.includes("Day 1") && log.includes("Day 2"), log);
  assert.match(await readFile(join(patch, ".git/config"), "utf8"), /patch-labs@users\.noreply/);
});

test("tells Patch what today is for", () => {
  assert.match(today(undefined, undefined), /^NEW/);
  assert.match(today({ ...good, day: 3, status: "building" }, { state: "success", description: "All good" }), /^CONTINUE: do day 4/);
  assert.match(today({ ...good, day: 3, status: "building" }, { state: "success", description: "Saved, but: no h1" }), /do day 4.*no h1/);
  assert.match(today(good, { state: "failure", description: "his tests fail" }), /^FIX/);
  assert.match(today(good, undefined), /^WAIT/);
  assert.match(today(good, { state: "success" }), /^NEW/);
});

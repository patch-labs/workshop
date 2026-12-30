// A good project gets published, a bad one is refused. Nothing here talks to GitHub.
import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { check, POLICY } from "../checks/check.mjs";
import { findChrome } from "../checks/browser.mjs";
import { nextStage, stageOf } from "../publish/pick.mjs";
import { publish } from "../publish/publish.mjs";

const root = await mkdtemp(join(tmpdir(), "patch-test-"));
after(() => rm(root, { recursive: true, force: true }));

const source = { title: "A paper", url: "https://arxiv.org/abs/2612.45198" };
const good = {
  slug: "count-things", title: "Count things", summary: { en: "It counts.", fr: "Ça compte." }, source,
  type: "interactive_experiment", step: { en: "Finished it", fr: "Terminé" }, status: "finished",
};
const page = (extra = "") => `<!doctype html><html lang="en"><head><meta charset="utf-8" />${POLICY}
<meta name="viewport" content="width=device-width, initial-scale=1" /><title>Count</title></head>
<body><h1>Count</h1><button>Add one</button>${extra}<p>Made by Patch, an AI. <a href="${source.url}">Source</a></p><script type="module" src="main.js"></script></body></html>`;
const readme = (extra = "") => `# Count\n\nMade by Patch, an AI.\n\n## What makes it interesting\n\n${source.url}\n\n## Run it\n\nOpen it.\n${extra}`;
let made = 0;

/** A finished project, with some files changed. `null` removes one. */
async function project(changes = {}) {
  const folder = join(root, String((made += 1)));
  const files = {
    "project.json": JSON.stringify(good),
    "README.md": readme(),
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

test("refuses what isn't safe, even while building", async () => {
  const early = { ...good, status: "building" };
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
  const bad = [{ slug: "../portfolio" }, { slug: "workshop" }, { title: "<b>Hi</b>" }, { summary: { en: "Only English." } }, { source: { title: "A", url: "http://a.example" } }, { type: "spaceship" }, { phase: "done" }, { status: "done" }, { status: "dropped" }];
  for (const changes of bad) assert.notDeepEqual(await check(await project(json(changes)), offline), [], JSON.stringify(changes));
  assert.equal(stageOf("{"), "invalid");
  assert.equal(stageOf(JSON.stringify(good)), "finished");
});

test("opens the page while he's building, so problems show early", async () => {
  const demo = async () => ["the page is broken"];
  const on = async (changes) => check(await project(json(changes)), { ...offline, demo });
  assert.deepEqual(await on({ status: "building" }), ["the page is broken"]);
  const without = { ...json({ status: "building", type: "cli_tool" }), "index.html": null };
  assert.deepEqual(await check(await project(without), { ...offline, demo }), []);
});

test("refuses an unfinished project", async () => {
  const bad = [{ LICENSE: null }, { "index.html": null }, { "tests/main.test.mjs": null }, { "index.html": page().replace(POLICY, "") }, { "index.html": page().replace("<head>", "<head><script src='a.js'></script>") }, { "main.js": "// TODO" }, { "README.md": `Made by Patch, an AI ${source.url}` }];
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
  assert.equal(await go({ status: "building" }, true), "");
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
  const changes = { ...json({ status: "dropped", reason }), "README.md": `Made by Patch, an AI ${source.url} ${reason.en}` };
  assert.equal(await publish({ folder: await project(changes), sha: "abc", passed: true, api: hub.api, push: async () => {} }), "");
  assert.equal(hub.repos["count-things"].archived, true);
});

test("a project without a page is checked for what it is, and published without a demo", async () => {
  const example = readme("```\n$ count 3\n1 2 3\n```\n");
  const tool = { ...json({ type: "cli_tool" }), "index.html": null, "main.js": null, "README.md": example };
  const on = async (changes) => (await check(await project({ ...tool, ...changes }), offline)).join("\n");
  const own = (changes) => ({ "package.json": JSON.stringify({ name: "count", ...changes }) });
  assert.equal(await on(own({ bin: "count.mjs" })), "");
  assert.match(await on({ "README.md": readme() }), /needs an example/);
  assert.match(await on(own({ scripts: { postinstall: "node steal.mjs" } })), /postinstall/);
  assert.match(await on(own({ dependencies: { a: "1.0.0" } })), /package-lock/);
  assert.match(await on({ ...own({ dependencies: { a: "github:x/y" } }), "package-lock.json": "{}" }), /must come from npm/);

  const hub = fakeGithub({ "count-things": { size: 1, topics: ["building"] } });
  assert.equal(await publish({ folder: await project({ ...tool, ...own({}) }), sha: "abc", passed: true, api: hub.api, push: async () => {} }), "");
  assert.equal(hub.repos["count-things"].pages, undefined);
  assert.equal(hub.repos["count-things"].homepage, "");
  assert.ok(hub.repos["count-things"].topics.includes("published"));
});

test("an extension can't ask for everything", async () => {
  const on = async (manifest) => {
    const files = { ...json({ type: "browser_extension" }), "index.html": null, "README.md": readme("```\nit counts\n```\n"), "manifest.json": JSON.stringify({ manifest_version: 3, ...manifest }) };
    return (await check(await project(files), offline)).join("\n");
  };
  assert.equal(await on({ permissions: ["storage", "activeTab"] }), "");
  assert.match(await on({ permissions: ["cookies"] }), /too much: cookies/);
  assert.match(await on({ host_permissions: ["<all_urls>"] }), /too much/);
  assert.match(await on({ content_scripts: [{ matches: ["https://*/*"] }] }), /too much/);
  assert.match(await on({ manifest_version: 2 }), /version 3/);
});

test("GitHub only acts on finished sessions, and never on a prototype", async () => {
  const text = (status) => JSON.stringify({ ...good, status });
  const session = (ended) => JSON.stringify({ sessions: [{ started: "2027-01-01T06:00:00Z", ended }] });
  assert.equal(nextStage(undefined, session("x")), "skip");
  assert.equal(nextStage(text("prototype"), session("x")), "skip");
  assert.equal(nextStage(text("building"), session(null)), "skip");
  assert.equal(nextStage(text("building"), session("x")), "building");
  assert.equal(nextStage("{", session("x")), "invalid");
  const push = async () => assert.fail("pushed");
  assert.match(await publish({ folder: await project(json({ status: "prototype" })), sha: "abc", passed: true, api: fakeGithub().api, push }), /stays in the workshop/);
});

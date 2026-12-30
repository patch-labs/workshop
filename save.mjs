// Saves Patch's work, and moves the project on when it's ready:
//   node save.mjs "message"                 saves, so nothing is lost if the session is cut off
//   node save.mjs "message" --to <phase>    checks what the phase needs, then moves to it
//   node save.mjs "message" --end           ends the session
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, existsSync, readFileSync, rmSync } from "node:fs";
import { findChrome } from "./checks/browser.mjs";
import { check } from "./checks/check.mjs";
import { projectProblems } from "./checks/safe.mjs";
import { testCommand } from "./checks/test.mjs";
import { BRANCH } from "./start.mjs";
import { readConfig, readInterests, readProject, readState, writeInterests, writeProject, writeState } from "./state/files.mjs";
import { ENDS, keepIdeas, move, moveProblems } from "./state/state.mjs";
import { groupOf } from "./state/types.mjs";

const HIS = /^(current\/|(state|interests)\.json$|(notes|journal|history)\.md$)/;
const git = (...args) => execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

function stop(problems) {
  console.log(`Not saved:\n${problems.map((problem) => `- ${problem}`).join("\n")}`);
  process.exit(1);
}

/** A new project starts from the template, without the page if it doesn't need one. */
function newProject(type) {
  rmSync("current", { recursive: true, force: true });
  cpSync("template", "current", { recursive: true });
  if (groupOf(type) !== "page") for (const name of ["index.html", "main.js", "style.css"]) rmSync(`current/${name}`);
  writeProject({ ...readProject(), type });
}

/** His project, checked as if it were about to be published. */
async function finalProblems() {
  const problems = await check("current", { as: "finished", ...(findChrome() ? {} : { demo: async () => [] }) });
  const { command, args } = testCommand("current");
  const result = spawnSync(command, args, { cwd: "current", encoding: "utf8", timeout: 5 * 60_000 });
  if (result.status !== 0) problems.push(`his tests fail: ${(result.stdout + result.stderr).trim().split("\n").slice(-12).join("\n  ")}`);
  return problems;
}

function push() {
  const day = new Date().toISOString().slice(0, 10);
  for (const branch of [BRANCH, BRANCH, `${BRANCH}-${day}`]) {
    try {
      git("push", "--quiet", "origin", `HEAD:refs/heads/${branch}`);
      return branch;
    } catch (error) {
      console.log(`Pushing to ${branch} failed: ${String(error.stderr).trim().split("\n").at(-1)}`);
    }
  }
  return undefined;
}

const args = process.argv.slice(2);
const at = args.indexOf("--to");
const to = at >= 0 ? args[at + 1] : undefined;
const message = args[0];
if (!message || message.startsWith("--") || (at >= 0 && !to)) stop(['use: node save.mjs "message" [--to <phase>] [--end]']);

// Nothing outside his own files, whatever happened during the session.
const changed = [...git("diff", "--name-only", "origin/main").split("\n"), ...git("ls-files", "--others", "--exclude-standard").split("\n")].filter(Boolean);
const outside = changed.filter((path) => !HIS.test(path));
if (outside.length > 0) stop(outside.map((path) => `${path} isn't yours to change. Put it back with: git checkout origin/main -- ${path} (or delete it, if it's new)`));

const config = readConfig();
const now = new Date();
let state = readState();
let interests = readInterests();
const session = state.sessions.at(-1);
if (!session || session.ended) stop(["no session is open: run node start.mjs first"]);
const touched = git("status", "--porcelain", "current", ...(to === "dropped" ? [":!current/README.md"] : []));
if (state.phase === "review" && touched) stop(["a reviewer doesn't change the project. Put current/ back, and write what's wrong in evaluation.must_fix"]);

const end = args.includes("--end") || ENDS.has(to);
if (to) {
  const problems = moveProblems(state, to, { interests, config });
  const project = readProject();
  if (problems.length === 0 && (to === "review" || to === "publish")) problems.push(...(await finalProblems()));
  if (to === "dropped" && project?.status === "building" && !readFileSync("current/README.md", "utf8").includes(state.reason?.en)) problems.push("README.md must give the reason, word for word");
  if (problems.length > 0) stop(problems);

  const from = state.phase;
  const isPublic = project?.status === "building";
  ({ state, interests } = move(state, to, { interests, now, isPublic }));
  if (from === "explore") newProject(state.project_type);
  else if (to === "build") writeProject({ ...project, status: "building", phase: "build" });
  else if (to === "publish") writeProject({ ...project, status: "finished", phase: "publish" });
  else if (to === "dropped" && isPublic) writeProject({ ...project, status: "dropped", reason: state.reason });
  else if (to === "dropped") rmSync("current", { recursive: true, force: true });
  else writeProject({ ...project, phase: to });
} else if (state.phase === "explore" && end) {
  // Nothing was good enough today. That's fine: what he learned stays.
  interests = keepIdeas(state, interests, now);
  state.candidates = [];
}

if (end) {
  const project = readProject();
  if (project && project.status !== "prototype") {
    const problems = projectProblems(project);
    if (problems.length > 0) stop(problems);
  }
  if (state.phase === "publish" && !to) {
    const problems = await finalProblems();
    if (problems.length > 0) stop(problems);
  }
  state.sessions.at(-1).ended = now.toISOString();
}
writeState(state);
writeInterests(interests);
git("add", "--all", ...["current", "state.json", "interests.json", "notes.md", "journal.md", "history.md"].filter((path) => existsSync(path) || git("ls-files", path)));
if (git("diff", "--cached", "--name-only")) git("commit", "--quiet", "-m", message);
const branch = push();
if (!branch) {
  console.log("It's committed here but not on GitHub. Try again before you stop.");
  process.exit(1);
}

const minutes = Math.round((now - new Date(session.started)) / 60_000);
if (end) console.log(`Saved. The session is over: stop here.`);
else console.log(`Saved, phase ${state.phase}. ${minutes} of ${config.sessionMinutes} minutes used.${minutes >= config.sessionMinutes ? " Time's up: write notes.md, then save with --end." : ""}`);

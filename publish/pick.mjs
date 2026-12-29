// Finds Patch's latest work and decides what to do with it. Writes sha, stage and slug for the workflow.
import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { projectProblems } from "../checks/safe.mjs";

export const CONTEXT = "patch-checks";
const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();

/**
 * He may get a new branch each day, so the latest one wins.
 * A branch without any work of its own is only a copy of main, so it doesn't count.
 */
export function latestWork(run = git) {
  const [sha] = run("for-each-ref", "--sort=-committerdate", "--count=1", "--no-merged=refs/remotes/origin/main", "--format=%(objectname)", "refs/remotes/origin/claude/").split("\n");
  return sha || undefined;
}

export function stageOf(text) {
  try {
    const project = JSON.parse(text);
    return projectProblems(project).length === 0 ? project.status : "invalid";
  } catch {
    return "invalid";
  }
}

async function alreadyDone(sha) {
  const response = await fetch(`https://api.github.com/repos/${process.env.GITHUB_REPOSITORY}/commits/${sha}/status`, { headers: { authorization: `Bearer ${process.env.GITHUB_TOKEN}` } });
  if (!response.ok) throw new Error(`GitHub answers ${response.status}`);
  return (await response.json()).statuses.some((status) => status.context === CONTEXT);
}

if (process.argv[1]?.endsWith("pick.mjs")) {
  const sha = latestWork();
  let stage = "skip";
  if (sha && !(await alreadyDone(sha))) {
    let text = "";
    try {
      text = git("show", `${sha}:current/project.json`);
    } catch {
      // No project yet: reported as invalid.
    }
    stage = stageOf(text);
  }
  console.log(sha ?? "no work yet", stage);
  appendFileSync(process.env.GITHUB_OUTPUT, `sha=${sha ?? ""}\nstage=${stage}\n`);
}

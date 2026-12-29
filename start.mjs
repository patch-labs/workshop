// Patch runs this first each day: it brings back yesterday's work and says what today is for.
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, readFileSync } from "node:fs";
import { CONTEXT, latestWork } from "./publish/pick.mjs";

const BRANCH = "claude/patch";
const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();

/** What to do today, from yesterday's project and what the checks said about it. */
export function today(project, checks) {
  if (!project) return "NEW: no project yet. Do day 1.";
  const { slug, day, status } = project;
  if (checks?.state === "failure") return `FIX: the checks refused ${slug} on day ${day}: "${checks.description}". Fix that today and don't change the day. Count the tries in notes.md; after the third, drop the project.`;
  if (status === "finished" || status === "dropped") {
    return checks?.state === "success" ? `NEW: ${slug} is ${status}. Add it to history.md, then do day 1 of a new project.` : `WAIT: the checks haven't looked at ${slug} yet. Change nothing and stop.`;
  }
  const warning = checks?.description.startsWith("Saved, but: ") ? ` GitHub found a problem yesterday, so fix that too: "${checks.description.slice(12)}".` : "";
  return `CONTINUE: do day ${day + 1} of ${slug}.${warning}`;
}

async function checksFor(sha) {
  try {
    const response = await fetch(`https://api.github.com/repos/patch-labs/workshop/commits/${sha}/status`, { signal: AbortSignal.timeout(20_000) });
    return response.ok ? (await response.json()).statuses.find((status) => status.context === CONTEXT) : undefined;
  } catch {
    return undefined;
  }
}

if (process.argv[1]?.endsWith("start.mjs")) {
  if (git("status", "--porcelain")) throw new Error("There are changes that aren't committed. Look at them first.");
  // His commits are public, so they never carry a person's name or address.
  git("config", "user.name", "Patch (AI)");
  git("config", "user.email", "patch-labs@users.noreply.github.com");
  if (git("rev-parse", "--is-shallow-repository") === "true") git("fetch", "--quiet", "--unshallow", "origin");
  git("fetch", "--quiet", "origin", "+refs/heads/*:refs/remotes/origin/*");
  const sha = latestWork();
  // Goes on from yesterday's commit, so every day stays in the history, then adds what changed in the workshop.
  git("checkout", "--quiet", "-B", BRANCH, sha ?? "origin/main");
  git("merge", "--quiet", "--no-edit", "-X", "theirs", "origin/main");
  const project = existsSync("current/project.json") ? JSON.parse(readFileSync("current/project.json", "utf8")) : undefined;
  if (!project) cpSync("template", "current", { recursive: true });
  console.log(today(project, sha && (await checksFor(sha))));
  console.log(`Push with: git push origin HEAD:${BRANCH}`);
}

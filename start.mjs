// Patch runs this first in each session: it brings back his work and says what this session is for.
import { execFileSync } from "node:child_process";
import { existsSync, renameSync } from "node:fs";
import { CONTEXT, latestWork } from "./publish/pick.mjs";
import { hasState, readConfig, readInterests, readProject, readState, writeInterests, writeProject, writeState } from "./state/files.mjs";
import { fromOldProject, plan, recentSessions } from "./state/state.mjs";

export const BRANCH = "claude/patch";
const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();

async function checksFor(sha) {
  try {
    const response = await fetch(`https://api.github.com/repos/patch-labs/workshop/commits/${sha}/status`, { signal: AbortSignal.timeout(20_000) });
    return response.ok ? (await response.json()).statuses.find((status) => status.context === CONTEXT) : undefined;
  } catch {
    return undefined;
  }
}

const list = (items) => items.map((item) => `- ${item}`).join("\n");

/** Only what this phase needs, so he doesn't have to read every file. */
export function brief(state, interests, project) {
  const { discovery, idea, objective, audience, project_type: type } = state;
  const goal = [`Idea: ${idea}`, `Type: ${type}`, `Discovery: ${discovery?.what} (${discovery?.url})`, `Objective: ${objective ?? "not set yet"}`, `Audience: ${audience ?? "not set yet"}`].join("\n");
  const criteria = state.success_criteria.length === 0 ? "Success criteria: not set yet" : `Success criteria:\n${list(state.success_criteria.map(({ criterion, met }) => `${criterion}${state.phase !== "review" && met ? " (met)" : ""}`))}`;
  if (state.phase === "explore") {
    const recent = interests.projects.slice(0, 6).map(({ title, type, outcome }) => `${title}: ${type}, ${outcome}`);
    return `Your last projects:\n${list(recent)}\nNext: node discover.mjs, then PATCH.md "Explore".`;
  }
  if (state.phase === "review") {
    const before = state.next_actions.length > 0 && state.iteration > 1 ? `\nThe last review asked for:\n${list(state.next_actions)}` : "";
    return `${goal}\n${criteria}${before}\nThe project is in current/ (${project.slug}).\nYou're the reviewer now. Read REVIEW.md, and don't open notes.md or journal.md.`;
  }
  return [goal, criteria, `Next actions:\n${list(state.next_actions)}`, state.blockers.length > 0 && `Blockers:\n${list(state.blockers)}`, `Next: read notes.md, then PATCH.md "${state.phase[0].toUpperCase()}${state.phase.slice(1)}".`].filter(Boolean).join("\n");
}

if (process.argv[1]?.endsWith("start.mjs")) {
  if (git("status", "--porcelain")) throw new Error("There are changes that aren't committed. Look at them first.");
  // His commits are public, so they never carry a person's name or address.
  git("config", "user.name", "Patch (AI)");
  git("config", "user.email", "patch-labs@users.noreply.github.com");
  if (git("rev-parse", "--is-shallow-repository") === "true") git("fetch", "--quiet", "--unshallow", "origin");
  git("fetch", "--quiet", "origin", "+refs/heads/*:refs/remotes/origin/*");
  const sha = latestWork();
  // Goes on from his last commit, so every session stays in the history, then adds what changed in the workshop.
  git("checkout", "--quiet", "-B", BRANCH, sha ?? "origin/main");
  git("merge", "--quiet", "--no-edit", "-X", "theirs", "origin/main");

  const config = readConfig();
  const project = readProject();
  const isNew = !hasState();
  const now = new Date();
  const next = plan({
    state: isNew ? fromOldProject(project) : readState(),
    interests: readInterests(),
    project,
    checks: sha && (await checksFor(sha)),
    config,
    now,
  });
  if (!next.open) {
    console.log(`${next.mode}: ${next.message} Change nothing and stop.`);
  } else {
    if (isNew) {
      if (existsSync("history.md") && !existsSync("journal.md")) renameSync("history.md", "journal.md");
      if (project?.status === "building" && !project.type) writeProject({ ...project, type: next.state.project_type });
    }
    writeState(next.state);
    writeInterests(next.interests);
    console.log(`${next.mode}, session ${recentSessions(next.state, now).length} of ${config.sessionsPerWeek} this week, ${config.sessionMinutes} minutes at most.`);
    if (next.message) console.log(next.message);
    console.log(brief(next.state, next.interests, project));
  }
}

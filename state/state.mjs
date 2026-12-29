// The rules of a project's life: what Patch does next, and what he must have done before moving on.
// Only plain functions here. start.mjs and save.mjs do the reading, writing and git.
import { groupOf, TYPES } from "./types.mjs";

const DAY = 24 * 60 * 60 * 1000;
/** A little under a week, so a task that runs at the same time each week isn't refused for being a minute early. */
const WEEK = 6.5 * DAY;

/** Where he can go from each phase. "publish" and "dropped" wait for GitHub, then start.mjs goes back to "explore". */
export const MOVES = {
  explore: ["prototype"],
  prototype: ["build", "dropped"],
  build: ["review", "dropped"],
  review: ["improve", "publish", "dropped"],
  improve: ["review", "dropped"],
  publish: ["dropped"],
  dropped: [],
};
/** Phases that end the session. A review must start with a clean context, and the others wait for GitHub. */
export const ENDS = new Set(["review", "publish", "dropped"]);

export const WEIGHTS = { originality: 25, surprise: 20, usefulness: 20, demonstrability: 20, feasibility: 15 };
/** Out of 5. Below this, no idea is worth a project. */
export const MINIMUM = 3.5;
export const QUESTIONS = ["delivers", "interesting", "original", "works", "enjoyable", "simple", "safe", "ready"];
/** A project can't be published if the reviewer says no to one of these. */
const ESSENTIAL = ["delivers", "interesting", "works", "safe", "ready"];

export const emptyState = () => ({
  phase: "explore",
  candidates: [],
  idea: null,
  discovery: null,
  objective: null,
  audience: null,
  project_type: null,
  iteration: 0,
  success_criteria: [],
  prototype: null,
  completed: [],
  next_actions: [],
  decisions: [],
  blockers: [],
  evaluation: null,
  reason: null,
  learned: null,
  counts: { sessions: 0, reviews: 0, fixes: 0 },
  sessions: [],
});

const isText = (value, least = 1) => typeof value === "string" && value.trim().length >= least;

/** From 0 to 5. */
export function scoreOf(candidate) {
  return Object.entries(WEIGHTS).reduce((sum, [name, weight]) => sum + candidate.scores[name].score * weight, 0) / 100;
}

function candidateProblems(candidate, index) {
  const problems = [];
  const need = (ok, message) => ok || problems.push(`candidates[${index}]: ${message}`);
  need(isText(candidate?.title), "needs a title");
  need(isText(candidate?.discovery), "needs the discovery it comes from");
  need(groupOf(candidate?.type), `type must be one of ${Object.keys(TYPES).join(", ")}`);
  need(isText(candidate?.prior_art, 20), "prior_art must say what already exists and where you looked");
  need(isText(candidate?.challenge, 20), "challenge must give the strongest reason not to build it");
  need(["chosen", "parked", "rejected"].includes(candidate?.verdict), "verdict must be chosen, parked or rejected");
  need(isText(candidate?.why, 10), "needs the why of its verdict");
  for (const name of Object.keys(WEIGHTS)) {
    const { score, why } = candidate?.scores?.[name] ?? {};
    need(Number.isInteger(score) && score >= 1 && score <= 5 && isText(why, 10), `scores.${name} needs a score from 1 to 5 and a why`);
  }
  return problems;
}

function choiceProblems(state, interests) {
  const { candidates } = state;
  if (!Array.isArray(candidates) || candidates.length === 0) return ["candidates is empty"];
  const problems = candidates.flatMap(candidateProblems);
  if (problems.length > 0) return problems;

  const chosen = candidates.filter(({ verdict }) => verdict === "chosen");
  if (chosen.length !== 1) return ["choose exactly one candidate. If none is good enough, choose none and end the session with --end"];
  const [choice] = chosen;
  const siblings = candidates.filter(({ discovery }) => discovery === choice.discovery);
  if (siblings.length < 3) problems.push("the chosen discovery needs at least three concepts");
  if (new Set(siblings.map(({ type }) => type)).size < 2) problems.push("the concepts for the chosen discovery are all the same type");
  const score = scoreOf(choice);
  if (score < MINIMUM) problems.push(`the chosen idea scores ${score.toFixed(2)}, and ${MINIMUM} is the minimum. Reject it`);
  if (candidates.some((other) => scoreOf(other) > score) && !isText(choice.why_not_the_highest, 20)) problems.push("another idea scores higher: say why you chose this one in why_not_the_highest");
  for (const { slug, learned } of interests.projects) if (!isText(learned)) problems.push(`interests.json: say what you learned from ${slug}`);
  return problems;
}

function goalProblems(state) {
  const problems = [];
  if (!isText(state.idea)) problems.push("idea is missing");
  if (!isText(state.discovery?.what) || !isText(state.discovery?.url) || !isText(state.discovery?.evidence)) problems.push("discovery needs what, url and evidence");
  if (!isText(state.objective, 20)) problems.push("objective is missing");
  if (!isText(state.audience)) problems.push("audience is missing");
  if (!Array.isArray(state.success_criteria) || state.success_criteria.length < 3 || !state.success_criteria.every((item) => isText(item?.criterion))) problems.push("success_criteria needs at least three, each with a criterion");
  return problems;
}

function evaluationProblems(state, to, config) {
  const { answers, must_fix: mustFix, summary } = state.evaluation ?? {};
  const problems = [];
  for (const name of QUESTIONS) if (typeof answers?.[name]?.ok !== "boolean" || !isText(answers[name].why, 10)) problems.push(`evaluation.answers.${name} needs ok (true or false) and why`);
  if (!isText(summary, 20)) problems.push("evaluation.summary is missing");
  if (problems.length > 0) return problems;
  if (to === "publish") for (const name of ESSENTIAL) if (!answers[name].ok) problems.push(`it can't be published: you answered no to "${name}"`);
  if (to === "improve") {
    if (state.counts.reviews >= config.reviewsPerProject) problems.push("this was the last review: publish it or drop it");
    if (!Array.isArray(mustFix) || mustFix.length < 1 || mustFix.length > 5 || !mustFix.every((item) => isText(item))) problems.push("evaluation.must_fix needs one to five things to fix");
  }
  return problems;
}

/** What's missing before he can move to another phase, as a list of sentences. */
export function moveProblems(state, to, { interests, config }) {
  const from = state.phase;
  if (!MOVES[from]?.includes(to)) return [`you can't go from ${from} to ${to}. From here: ${MOVES[from]?.join(", ") || "nowhere"}`];
  if (to === "dropped") {
    const problems = [];
    if (!isText(state.reason?.en) || !isText(state.reason?.fr)) problems.push("reason needs en and fr");
    if (!isText(state.learned, 20)) problems.push("learned must say what you take from this");
    return from === "review" ? [...problems, ...evaluationProblems(state, to, config)] : problems;
  }
  if (from === "explore") return [...choiceProblems(state, interests), ...goalProblems(state)];
  if (from === "prototype") {
    const proven = ["tried", "result", "why_continue"].every((name) => isText(state.prototype?.[name]));
    return [...goalProblems(state), ...(proven ? [] : ["prototype needs tried, result and why_continue"])];
  }
  if (from === "review") return evaluationProblems(state, to, config);
  // Towards a review.
  const unmet = state.success_criteria.filter((item) => item.met !== true || !isText(item.evidence));
  return [...goalProblems(state), ...unmet.map(({ criterion }) => `not met, or without evidence: "${criterion}"`)];
}

const remember = (list, items) => [...items, ...(list ?? [])].slice(0, 40);

/** Moves to the next phase. Call it only when moveProblems has none. Returns new objects. */
export function move(state, to, { interests, now, isPublic = false }) {
  const next = { ...structuredClone(state), phase: to };
  let memory = interests;
  const date = now.toISOString().slice(0, 10);
  if (state.phase === "explore") {
    const choice = state.candidates.find(({ verdict }) => verdict === "chosen");
    next.project_type = choice.type;
    next.iteration = 1;
    next.counts = { sessions: 1, reviews: 0, fixes: 0 };
    next.decisions = [`Chose "${choice.title}" (${scoreOf(choice).toFixed(2)} out of 5): ${choice.why}`];
    memory = keepIdeas(state, interests, now);
    next.candidates = [];
  }
  if (to === "improve") {
    next.iteration += 1;
    next.next_actions = [...state.evaluation.must_fix];
  }
  if (to === "review") next.evaluation = null; // The next reviewer makes up his own mind.
  // Nobody has seen it yet, so there's nothing to tell GitHub.
  if (to === "dropped" && !isPublic) return { state: close(next), interests: withProject(memory, next, "abandoned", date) };
  return { state: next, interests: memory };
}

/** Rejected and parked ideas go to his memory, so he doesn't work them out again. */
export function keepIdeas(state, interests, now) {
  const date = now.toISOString().slice(0, 10);
  const ideas = (Array.isArray(state.candidates) ? state.candidates : []).filter((item) => isText(item?.title));
  const kept = (verdict) => ideas.filter((item) => item.verdict === verdict).map(({ title, why, discovery }) => ({ title, why, discovery, date }));
  const titles = new Set(ideas.map(({ title }) => title));
  const others = (list) => (list ?? []).filter(({ title }) => !titles.has(title));
  return { ...interests, rejected: remember(others(interests.rejected), kept("rejected")), parked: remember(others(interests.parked), kept("parked")) };
}

/** An empty state that keeps the log of sessions. */
const close = (state) => ({ ...emptyState(), sessions: state.sessions });

const withProject = (interests, state, outcome, date, project) => ({
  ...interests,
  projects: remember(interests.projects, [
    { slug: project?.slug || "never-public", title: project?.title || state.idea, type: state.project_type, outcome, date, learned: state.learned },
  ]),
});

/** The work of the last seven days, for the weekly budget. */
export const recentSessions = (state, now) => state.sessions.filter(({ started }) => now - new Date(started) < WEEK);

/**
 * What this session is for. `checks` is what GitHub said about the last push: { state, description } or undefined.
 * `open` false means that there's nothing to do: stop without changing anything.
 */
export function plan({ state: saved, interests, project, checks, config, now }) {
  const stop = (mode, message) => ({ open: false, mode, message, state: saved, interests });
  if (config.paused) return stop("REST", "The workshop is paused.");

  let state = structuredClone(saved);
  let memory = interests;
  const notes = [];
  const waiting = state.phase === "publish" || state.phase === "dropped";
  if (waiting && !checks) return stop("WAIT", `GitHub hasn't looked at ${project?.slug} yet.`);
  if (recentSessions(state, now).length >= config.sessionsPerWeek) return stop("REST", `This week's ${config.sessionsPerWeek} sessions are used.`);

  const date = now.toISOString().slice(0, 10);
  const failed = checks?.state === "failure";
  if (waiting && !failed) {
    const outcome = state.phase === "publish" ? "published" : "dropped";
    memory = withProject(memory, state, outcome, date, project);
    state = close(state);
    notes.push(`${project.slug} is ${outcome}. First, look back at it: fill in its "learned" in interests.json, and update the rest of that file from what really happened.`);
  }

  if (state.phase !== "explore") state.counts.sessions += 1;
  state.counts.fixes = failed ? state.counts.fixes + 1 : 0;
  if (state.counts.fixes > config.fixesPerProblem + 1) return stop("STUCK", "The checks keep refusing this, even dropped. Philippe has to look at it.");
  if (state.counts.sessions > config.sessionsPerProject + 4) return stop("STUCK", "This project is far over its limit. Philippe has to look at it.");

  let mode = state.phase.toUpperCase();
  if (failed) {
    mode = "FIX";
    notes.push(`GitHub refused the last push: "${checks.description}". Fix that first.`);
    if (state.counts.fixes > config.fixesPerProblem) notes.push("You've used all your tries: drop the project.");
  } else if (checks?.description?.startsWith("Saved, but: ")) notes.push(`GitHub found a problem in the last push, so fix that too: "${checks.description.slice(12)}".`);
  if (state.phase === "review") state.counts.reviews += 1;
  if (["prototype", "build", "improve"].includes(state.phase) && state.counts.sessions >= config.sessionsPerProject) {
    notes.push("This is the project's last working session. By the end of it, move to review or drop it.");
  }
  const last = state.sessions.at(-1);
  if (last && !last.ended) notes.push("The last session was cut off before its end. Look at what it left in current/ and state.json.");
  state.sessions = [...state.sessions, { started: now.toISOString(), phase: state.phase, ended: null }].slice(-20);
  return { open: true, mode, message: notes.join("\n"), state, interests: memory };
}

/** The review GitHub asks for before it publishes anything. */
export function reviewProblems(state) {
  const answers = state?.evaluation?.answers;
  const good = ESSENTIAL.every((name) => answers?.[name]?.ok === true);
  return state?.phase === "publish" && good && state.counts?.reviews >= 1 ? [] : ["a finished project needs a review that says it's ready"];
}

/** Turns a project from the old seven-day workshop into the new state. His work isn't touched. */
export function fromOldProject(project) {
  const state = emptyState();
  if (!project || project.status !== "building") return state;
  return {
    ...state,
    phase: "prototype",
    idea: project.title,
    discovery: { what: project.source.title, url: project.source.url, evidence: "Chosen before the workshop changed: see notes.md." },
    project_type: "interactive_experiment",
    iteration: 1,
    counts: { sessions: project.day, reviews: 0, fixes: 0 },
    next_actions: ["Read notes.md, then judge this idea by today's standards: go on, change it or drop it.", "If you go on, fill in objective, audience and success_criteria."],
  };
}

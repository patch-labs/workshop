// Creates the project's repo, sends the latest work to it, and publishes the demo when every check passed.
// Runs with the key, so it treats Patch's files as plain data and never runs them.
import { execFileSync } from "node:child_process";
import { cp, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { checkSafe } from "../checks/safe.mjs";
import { CONTEXT } from "./pick.mjs";

export const ORG = "patch-labs";
const AUTHOR = { name: "Patch (AI)", email: "patch-labs@users.noreply.github.com" };

export function github(token) {
  return async (method, path, body) => {
    const response = await fetch(`https://api.github.com${path}`, {
      method,
      headers: { authorization: `Bearer ${token}`, accept: "application/vnd.github+json", "user-agent": ORG },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
    });
    const text = await response.text();
    return { status: response.status, data: text ? JSON.parse(text) : undefined };
  };
}

function must({ status, data }, what) {
  if (status >= 400) throw new Error(`${what}: GitHub answers ${status} ${data?.message ?? ""}`);
  return data;
}

/** Replaces the repo's files with the latest ones, as one commit. */
export async function pushFiles(folder, project, sha, token) {
  const clone = await mkdtemp(join(tmpdir(), "patch-repo-"));
  const env = {
    PATH: process.env.PATH,
    HOME: clone,
    GIT_TERMINAL_PROMPT: "0",
    GIT_CONFIG_COUNT: "1",
    GIT_CONFIG_KEY_0: "http.https://github.com/.extraheader",
    GIT_CONFIG_VALUE_0: `AUTHORIZATION: basic ${Buffer.from(`x-access-token:${token}`).toString("base64")}`,
    GIT_AUTHOR_NAME: AUTHOR.name, GIT_AUTHOR_EMAIL: AUTHOR.email, GIT_COMMITTER_NAME: AUTHOR.name, GIT_COMMITTER_EMAIL: AUTHOR.email,
  };
  const work = join(clone, "repo");
  const git = (...args) => execFileSync("git", ["-C", work, ...args], { env, encoding: "utf8" });
  try {
    execFileSync("git", ["clone", "--quiet", `https://github.com/${ORG}/${project.slug}.git`, work], { env });
    for (const name of await readdir(work)) if (name !== ".git") await rm(join(work, name), { recursive: true });
    await cp(folder, work, { recursive: true });
    await writeFile(join(work, ".nojekyll"), "");
    git("add", "--all");
    if (git("status", "--porcelain") === "") return;
    git("commit", "--quiet", "-m", project.step.en, "-m", `Made by Patch, an AI.\nWorkshop: ${sha}`);
    git("push", "--quiet", "origin", "HEAD:refs/heads/main");
  } finally {
    await rm(clone, { recursive: true, force: true });
  }
}

/** Returns the problem, or an empty string. `passed` says whether the full checks and his tests did. Only a finished project needs them. */
export async function publish({ folder, sha, passed, reason, api, push }) {
  const { project, files, problems } = await checkSafe(folder);
  if (project?.status === "prototype") return "a prototype stays in the workshop";
  if (problems.length > 0) return problems[0];

  const repo = `/repos/${ORG}/${project.slug}`;
  const topics = (state) => api("PUT", `${repo}/topics`, { names: ["patch-project", "made-by-ai", state] }).then((answer) => must(answer, "topics"));
  const found = await api("GET", repo);
  if (found.status === 404) {
    if (project.status === "dropped") return ""; // Dropped before anybody saw it.
    const others = must(await api("GET", `/orgs/${ORG}/repos?per_page=100&sort=created&direction=desc`), "list");
    const open = others.find((other) => other.topics?.includes("building"));
    if (open) return `finish or drop ${open.name} first`;
    must(await api("POST", `/orgs/${ORG}/repos`, { name: project.slug, description: `In progress: ${project.summary.en}`, has_wiki: false, has_projects: false }), "create");
    await topics("building");
  } else {
    const { topics: names = [], size, archived } = must(found, "read");
    // Past projects never change.
    if (archived || names.includes("published") || names.includes("dropped")) return `${project.slug} is already closed, choose a new slug`;
    if (!names.includes("building")) {
      if (size > 0) return `${project.slug} isn't one of Patch's projects`;
      await topics("building");
    }
  }

  await push(folder, project, sha);

  if (project.status === "dropped") {
    must(await api("PATCH", repo, { description: `Dropped: ${project.summary.en}` }), "describe");
    await topics("dropped");
    must(await api("PATCH", repo, { archived: true }), "archive");
  }
  if (project.status === "finished") {
    if (!passed) return reason || "the checks failed";
    const hasPage = files.includes("index.html");
    if (hasPage) {
      const pages = await api("POST", `${repo}/pages`, { build_type: "legacy", source: { branch: "main", path: "/" } });
      if (pages.status !== 409) must(pages, "pages"); // 409: already on.
    }
    must(await api("PATCH", repo, { description: project.summary.en, homepage: hasPage ? `https://${ORG}.github.io/${project.slug}/` : "" }), "describe");
    await topics("published"); // Last, so a failure above is tried again.
  }
  return "";
}

if (process.argv[1]?.endsWith("publish.mjs")) {
  const { PATCH_TOKEN, GITHUB_TOKEN, GITHUB_REPOSITORY, SHA, CHECKS, TESTS, PROBLEM } = process.env;
  if (!PATCH_TOKEN) throw new Error("The PATCH_TOKEN secret is missing");
  const passed = CHECKS === "success" && TESTS === "success";
  const problem = await publish({
    folder: resolve(process.argv[2]),
    sha: SHA,
    passed,
    reason: CHECKS === "success" ? "his tests fail" : PROBLEM,
    api: github(PATCH_TOKEN),
    push: (folder, project, sha) => pushFiles(folder, project, sha, PATCH_TOKEN),
  });
  // Patch reads this in his next session.
  // A page with problems is still saved while he's building it, but he's told.
  const good = CHECKS === "success" ? "All good" : `Saved, but: ${PROBLEM || "the checks failed"}`;
  const status = { state: problem ? "failure" : "success", context: CONTEXT, description: (problem || good).slice(0, 140) };
  must(await github(GITHUB_TOKEN)("POST", `/repos/${GITHUB_REPOSITORY}/statuses/${SHA}`, status), "status");
  console.log(status.description);
}

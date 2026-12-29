// What must be true each time, before anything reaches a public repo. Reads files, never runs them.
import { lstat, readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { groupOf, TYPES } from "../state/types.mjs";

const MB = 1024 * 1024;
const LIMITS = { files: 300, file: 10 * MB, total: 25 * MB };
const SECRETS = /gh[pousr]_[A-Za-z0-9]{30,}|github_pat_\w{30,}|sk-(ant|proj)-[\w-]{20,}|AKIA[0-9A-Z]{16}|hf_[A-Za-z0-9]{30,}|-----BEGIN [A-Z ]*PRIVATE KEY-----/;
const RESERVED = new Set(["workshop", "patch-labs", "patch-labs-github-io"]);
/** "prototype" stays in the workshop: it only gets a public repo when it has proved itself. */
export const STATUSES = ["prototype", "building", "finished", "dropped"];
const PHASES = ["build", "review", "improve", "publish"];

const isLine = (value, max) => typeof value === "string" && value.trim() === value && value.length > 0 && value.length <= max && !/[<>\p{Cc}]/u.test(value);
const isPair = (value, max) => isLine(value?.en, max) && isLine(value?.fr, max);

export function isLink(value) {
  try {
    return typeof value === "string" && value.length <= 300 && new URL(value).protocol === "https:" && !/[\s<>"']/.test(value);
  } catch {
    return false;
  }
}

/** What's wrong with project.json, as a list of sentences. */
export function projectProblems(project) {
  if (typeof project !== "object" || project === null) return ["project.json isn't an object"];
  const problems = [];
  const need = (ok, message) => ok || problems.push(`project.json: ${message}`);
  need(/^[a-z][a-z0-9-]{2,39}$/.test(project.slug) && !project.slug.endsWith("-") && !RESERVED.has(project.slug), "slug must be 3 to 40 lowercase letters, digits or dashes, and not reserved");
  need(isLine(project.title, 60), "title must be one line, 60 characters at most");
  need(isPair(project.summary, 200), "summary needs en and fr, 200 characters at most");
  need(isLine(project.source?.title, 200) && isLink(project.source?.url), "source needs a title and an https url");
  need(groupOf(project.type), `type must be one of ${Object.keys(TYPES).join(", ")}`);
  need(project.phase === undefined || PHASES.includes(project.phase), "phase is written by save.mjs, don't change it");
  need(isPair(project.step, 120), "step needs en and fr, 120 characters at most");
  need(STATUSES.includes(project.status), `status must be one of ${STATUSES.join(", ")}`);
  if (project.status === "dropped") need(isPair(project.reason, 300), "a dropped project needs a reason in en and fr");
  return problems;
}

/** Every file in the folder, as paths with "/". Links and hidden files are reported, not followed. */
export async function listFiles(folder) {
  const files = [];
  const problems = [];
  let total = 0;
  async function walk(inside) {
    for (const name of (await readdir(join(folder, inside))).sort()) {
      const path = inside ? `${inside}/${name}` : name;
      const info = await lstat(join(folder, path));
      if (name.startsWith(".")) problems.push(`hidden file: ${path}`);
      else if (name === "node_modules") problems.push("node_modules must not be included");
      else if (info.isDirectory()) await walk(path);
      else if (!info.isFile()) problems.push(`not a plain file: ${path}`);
      else {
        files.push(path);
        total += info.size;
        if (info.size > LIMITS.file) problems.push(`too big: ${path}`);
      }
    }
  }
  await walk("");
  if (files.length > LIMITS.files) problems.push(`more than ${LIMITS.files} files`);
  if (total > LIMITS.total) problems.push(`more than ${LIMITS.total / MB} MB in total`);
  return { files, problems };
}

export async function checkSafe(folder) {
  let project;
  const listed = await listFiles(folder).catch(() => undefined);
  if (!listed) return { project, files: [], problems: ["the project folder is missing"] };
  const { files, problems } = listed;
  try {
    project = JSON.parse(await readFile(join(folder, "project.json"), "utf8"));
    problems.push(...projectProblems(project));
  } catch {
    problems.push("project.json is missing or isn't JSON");
  }
  if (problems.length > 0) return { project, files, problems };

  for (const file of files) if (SECRETS.test(await readFile(join(folder, file), "latin1"))) problems.push(`looks like a secret: ${file}`);
  const readme = files.includes("README.md") ? await readFile(join(folder, "README.md"), "utf8") : "";
  if (!readme.includes("Made by Patch, an AI")) problems.push('README.md must say "Made by Patch, an AI"');
  if (!readme.includes(project.source.url)) problems.push("README.md must link to the source");
  if (project.status === "dropped" && !readme.includes(project.reason.en)) problems.push("README.md must give the reason for dropping the project");
  return { project, files, problems };
}

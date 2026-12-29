// Checks the current project: node checks/check.mjs [folder]
// Every day it must be safe to show, and from day 2 its page must open without problems.
// When its status is "finished", it must also be good enough to publish.
import { appendFile, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { checkDemo, findChrome } from "./browser.mjs";
import { checkSafe } from "./safe.mjs";

/** Browsers obey this line, so a published demo can't load or send anything elsewhere. */
export const POLICY = `<meta http-equiv="Content-Security-Policy" content="default-src 'self' data: blob:; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; form-action 'none'; base-uri 'none'">`;

async function sourceProblems(url) {
  try {
    const { status } = await fetch(url, { signal: AbortSignal.timeout(20_000), headers: { "user-agent": "patch-labs-link-check" } });
    // Some sites refuse every robot, which says nothing about the link.
    return status < 400 || [401, 403, 429].includes(status) ? [] : [`the source link answers ${status}`];
  } catch {
    return ["the source link doesn't answer"];
  }
}

export async function check(folder, { source = sourceProblems, demo = checkDemo } = {}) {
  const { project, files, problems } = await checkSafe(folder);
  if (problems.length > 0 || project.status === "dropped") return problems;
  if (project.status === "building") return project.day > 1 && files.includes("index.html") ? demo(folder, project) : [];

  if (project.day !== 7) problems.push("a finished project must be on day 7");
  if (!files.includes("LICENSE")) problems.push("LICENSE is missing");
  if (!files.some((file) => /^tests\/.+\.test\.mjs$/.test(file))) problems.push("tests/ needs at least one .test.mjs file");
  if (!files.includes("index.html")) return [...problems, "index.html is missing"];
  for (const file of files.filter((name) => name.endsWith(".html"))) {
    const html = await readFile(join(folder, file), "utf8");
    const head = html.slice(0, html.indexOf(POLICY));
    if (!html.includes(POLICY) || /<(script|link|style|body|!--)/i.test(head)) problems.push(`${file} must have the template's security line first in its head`);
  }
  for (const file of files) if (/\bTODO\b|lorem ipsum/.test(/\.(html|md|m?js|css)$/.test(file) ? await readFile(join(folder, file), "utf8") : "")) problems.push(`unfinished text in ${file}`);
  return [...problems, ...(await source(project.source.url)), ...(await demo(folder, project))];
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  // GitHub always has Chrome. Elsewhere, say that the page wasn't opened instead of failing.
  const canOpen = process.env.GITHUB_ACTIONS || findChrome();
  if (!canOpen) console.log("Chrome isn't installed here, so the page wasn't opened. GitHub will do it after you push.");
  const problems = await check(resolve(process.argv[2] ?? "current"), canOpen ? {} : { demo: async () => [] });
  console.log(problems.length > 0 ? problems.map((problem) => `- ${problem}`).join("\n") : "All good.");
  if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, `problem=${(problems[0] ?? "").replace(/[^\x20-\x7e]/g, " ").slice(0, 120)}\n`);
  process.exitCode = problems.length > 0 ? 1 : 0;
}

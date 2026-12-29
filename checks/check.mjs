// Checks the current project: node checks/check.mjs [folder]
// It must always be safe to show, and its page, if it has one, must open without problems.
// When its status is "finished", it must also be good enough to publish. What that means depends on its type.
import { appendFile, readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { checkDemo, findChrome } from "./browser.mjs";
import { reviewProblems } from "../state/state.mjs";
import { groupOf } from "../state/types.mjs";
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

/** What people install must not run anything by itself, and must always install the same packages. */
function packageProblems(text, files) {
  let own;
  try {
    own = JSON.parse(text);
  } catch {
    return ["package.json isn't JSON"];
  }
  const problems = [];
  for (const name of ["preinstall", "install", "postinstall", "prepare", "prepublish"]) if (own.scripts?.[name]) problems.push(`package.json must not have a ${name} script`);
  const all = { ...own.dependencies, ...own.devDependencies, ...own.optionalDependencies };
  if (Object.keys(all).length > 0 && !files.includes("package-lock.json")) problems.push("package.json has dependencies, so package-lock.json is needed");
  for (const [name, version] of Object.entries(all)) if (/[:/]/.test(version)) problems.push(`package.json: ${name} must come from npm`);
  return problems;
}

/** Permissions that let an extension read or change what people do everywhere. */
const TOO_MUCH = new Set(["cookies", "history", "webRequest", "webRequestBlocking", "nativeMessaging", "debugger", "proxy", "management", "privacy", "browsingData", "clipboardRead", "<all_urls>", "*://*/*", "http://*/*", "https://*/*"]);

function extensionProblems(text) {
  let manifest;
  try {
    manifest = JSON.parse(text);
  } catch {
    return ["manifest.json isn't JSON"];
  }
  const problems = manifest.manifest_version === 3 ? [] : ["manifest.json must use manifest_version 3"];
  const asked = [manifest.permissions, manifest.optional_permissions, manifest.host_permissions, manifest.optional_host_permissions, ...(manifest.content_scripts ?? []).map(({ matches }) => matches)].flat().filter(Boolean);
  for (const name of asked) if (TOO_MUCH.has(name)) problems.push(`manifest.json asks for too much: ${name}`);
  if (manifest.content_security_policy) problems.push("manifest.json must keep the browser's own content_security_policy");
  return problems;
}

export async function check(folder, { source = sourceProblems, demo = checkDemo, as } = {}) {
  const { project, files, problems } = await checkSafe(folder);
  if (problems.length > 0 || project.status === "dropped") return problems;
  const hasPage = files.includes("index.html");
  if (project.status !== "finished" && as !== "finished") return hasPage ? demo(folder, project) : [];

  const read = (file) => readFile(join(folder, file), "utf8");
  const group = groupOf(project.type);
  if (!files.includes("LICENSE")) problems.push("LICENSE is missing");
  if (!files.some((file) => /^tests\/.+/.test(file))) problems.push("tests/ is empty");
  if (group === "page" && !hasPage) problems.push("index.html is missing");
  if (group === "extension") problems.push(...(files.includes("manifest.json") ? extensionProblems(await read("manifest.json")) : ["manifest.json is missing"]));
  if (files.includes("package.json")) problems.push(...packageProblems(await read("package.json"), files));
  const readme = await read("README.md");
  for (const title of ["What makes it interesting", "Run it"]) if (!new RegExp(`^## ${title}$`, "m").test(readme)) problems.push(`README.md needs a "${title}" part`);
  // Without a page to open, people need to see what it does.
  if (!hasPage && !/^```/m.test(readme)) problems.push("README.md needs an example, with what it really prints");
  // An extension's own pages already follow the browser's strict rules.
  for (const file of files.filter((name) => (group === "extension" ? name === "index.html" : name.endsWith(".html")))) {
    const html = await read(file);
    const head = html.slice(0, html.indexOf(POLICY));
    if (!html.includes(POLICY) || /<(script|link|style|body|!--)/i.test(head)) problems.push(`${file} must have the template's security line first in its head`);
  }
  for (const file of files) if (/\bTODO\b|lorem ipsum/.test(/\.(html|md|[mc]?[jt]s|css|py)$/.test(file) ? await read(file) : "")) problems.push(`unfinished text in ${file}`);
  return [...problems, ...(await source(project.source.url)), ...(hasPage ? await demo(folder, project) : [])];
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  // GitHub always has Chrome. Elsewhere, say that the page wasn't opened instead of failing.
  const canOpen = process.env.GITHUB_ACTIONS || findChrome();
  if (!canOpen) console.log("Chrome isn't installed here, so the page wasn't opened. GitHub will do it after you push.");
  const folder = resolve(process.argv[2] ?? "current");
  const problems = await check(folder, canOpen ? {} : { demo: async () => [] });
  // GitHub looks for the review too, next to the project, so nothing is published by accident.
  if (JSON.parse(await readFile(join(folder, "project.json"), "utf8").catch(() => "{}")).status === "finished") {
    const state = await readFile(join(dirname(folder), "state.json"), "utf8").then(JSON.parse).catch(() => undefined);
    problems.push(...reviewProblems(state));
  }
  console.log(problems.length > 0 ? problems.map((problem) => `- ${problem}`).join("\n") : "All good.");
  if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, `problem=${(problems[0] ?? "").replace(/[^\x20-\x7e]/g, " ").slice(0, 120)}\n`);
  process.exitCode = problems.length > 0 ? 1 : 0;
}

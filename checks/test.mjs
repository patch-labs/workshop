// How to run a project's own tests: node checks/test.mjs <folder>
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** `npm test` if the project has its own command, whatever language it's in. Otherwise Node's test runner. */
export function testCommand(folder) {
  const path = join(folder, "package.json");
  const own = existsSync(path) && JSON.parse(readFileSync(path, "utf8")).scripts?.test;
  return own ? { command: "npm", args: ["test"] } : { command: "node", args: ["--test", "tests/**/*.test.mjs"] };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const cwd = resolve(process.argv[2]);
  const run = (command, args) => {
    const { status } = spawnSync(command, args, { cwd, stdio: "inherit" });
    if (status !== 0) process.exit(1);
  };
  // Packages never get to run their install scripts.
  if (existsSync(join(cwd, "package-lock.json"))) run("npm", ["ci", "--ignore-scripts"]);
  const { command, args } = testCommand(cwd);
  run(command, args);
}

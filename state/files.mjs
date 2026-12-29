// Reads and writes what Patch keeps between sessions.
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { emptyState } from "./state.mjs";

const read = (path) => {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    throw new Error(`${path} can't be read: ${error.message}`);
  }
};
/** Written next to the file first, so a session that's cut off never leaves half a file. */
const write = (path, value) => {
  writeFileSync(`${path}.new`, `${JSON.stringify(value, null, 2)}\n`);
  renameSync(`${path}.new`, path);
};

export const readConfig = () => read("config.json");
export const readProject = () => (existsSync("current/project.json") ? read("current/project.json") : undefined);
export const writeProject = (project) => write("current/project.json", project);
export const hasState = () => existsSync("state.json");
export const readState = () => ({ ...emptyState(), ...read("state.json") });
export const writeState = (state) => write("state.json", state);
export const readInterests = () => read(existsSync("interests.json") ? "interests.json" : "seed/interests.json");
export const writeInterests = (interests) => write("interests.json", interests);

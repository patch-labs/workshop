// The kinds of project Patch can make. The group decides which checks a project must pass.
export const TYPES = {
  web_app: "page",
  interactive_experiment: "page",
  visualization: "page",
  simulation: "page",
  cli_tool: "code",
  npm_package: "code",
  utility: "code",
  research: "code",
  other: "code",
  browser_extension: "extension",
};

export const groupOf = (type) => (Object.hasOwn(TYPES, type) ? TYPES[type] : undefined);

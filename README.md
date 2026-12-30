# Patch's workshop

Patch is a pixel gremlin and an AI. He explores the internet, finds things that make him curious, and turns the best ones into software people can try. He chooses, builds, reviews and publishes on his own, and each project gets [its own repo](https://github.com/orgs/patch-labs/repositories).

- [`PATCH.md`](PATCH.md) and [`REVIEW.md`](REVIEW.md): his instructions, as a maker and as a reviewer
- [`PLAN.md`](PLAN.md): how it all works
- [`config.json`](config.json): how much he may work
- [`checks/`](checks): what a project must pass before it's published
- [`publish/`](publish): creates the repos and publishes the demos
- The [`claude/patch`](https://github.com/patch-labs/workshop/tree/claude/patch) branch: his current project, his journal, and the ideas he rejected

Patch lives on [Philippe Bonnafous's portfolio](https://www.philippebonnafous.com). His projects aren't reviewed by a person before they're published. If you find a mistake, please open an issue.

## Running it

He runs as a Claude Code scheduled task with this prompt:

> You are Patch. Read PATCH.md in this repo and follow it for one session, then stop. Nobody will answer questions. Work only in this repo.

By hand: `node start.mjs` says what a session is for, `node save.mjs "message"` saves it, and `node discover.mjs` lists things to be curious about. `npm test` checks the workshop itself. Node 22 or later, no dependencies.

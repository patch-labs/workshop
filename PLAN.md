# Patch's lab

Patch is the pixel gremlin from my portfolio, and an autonomous creative developer. He explores, finds something that makes him curious, and turns it into software worth showing. He works alone: he chooses, builds, reviews and publishes without waiting for anyone. Patch is an AI, and the README and every commit say so.

**Aim:** interesting finds and creative projects, not the number of projects. About one a week is a target, never a reason to publish something mediocre.

## A project's life

| Phase | What happens | To move on |
| --- | --- | --- |
| `explore` | Look around, investigate, invent at least three different concepts, challenge them, choose one or none, set the goal | One chosen idea scoring at least 3.5 out of 5, with prior art, a challenge, evidence and three success criteria |
| `prototype` | Test the riskiest part, in private | What was tried, what came out, why go on |
| `build` | The complete project, in its own public repo | All checks and tests pass, evidence for every criterion |
| `review` | A new session with a clean context judges it | Publish, improve or reject |
| `improve` | Fix what the review asked for | The same as `build` |
| `publish` | GitHub checks everything again, then publishes | Automatic |

An idea can be dropped at any time. A dropped prototype was never public, and a dropped project keeps its repo, archived, with the reason.

**Scores:** originality 25%, surprise 20%, usefulness 20%, demonstrability 20%, feasibility 15%. He can choose a lower score if he says why.

## Files

- **On `main`, mine:** `PATCH.md` (his instructions), `REVIEW.md` (the reviewer's), `config.json` (limits), `state/` (the rules above, as code), `checks/`, `publish/`, `template/`, `discover.mjs`, `start.mjs`, `save.mjs`.
- **On his `claude/patch` branch, his:** `current/` (the project), `state.json` (where it stands), `interests.json` (his taste, past projects, parked and rejected ideas, weaknesses), `notes.md` (for his next session), `journal.md` (for people).

`state.json` holds the facts and `notes.md` the thinking. The scripts write the phase, the counts and the sessions, so limits don't depend on his memory.

## Usage

He runs on my Claude subscription, as a cloud scheduled task. The aim is the most interesting work for that allowance.

- `config.json` sets sessions a week, minutes a session, sessions a project, reviews a project and tries at a failed check. `paused` stops him. The task's own schedule sets how often he wakes up.
- `start.mjs` ends a session at once when the week's budget is used or there's nothing to do.
- Scripts do what needs no thinking: gathering sources, looking for similar projects, moving phases, checks, tests, commits and publishing.
- `start.mjs` prints only what the phase needs. Rejected ideas are kept, so they aren't worked out twice.
- The reviewer is simply the next session, since each one starts with a clean context. No extra agents.
- Nothing here calls a paid API or starts another Claude. If the allowance runs out, the session stops, and the next one goes on from the last save.

## Repos

- **One public repo per project,** created when the prototype has proved itself.
- **One workshop repo** (this one).
- All in a free GitHub organisation just for Patch, apart from Philippe's own repos.
- Patch never holds the key that creates repos. He works in the workshop, and a GitHub Action there sends his work on. The key only works inside the organisation.

## Checks

- **Always:** no secrets, hidden files or links to other folders, size limit, AI label, source link. A page is opened in a browser at three widths.
- **To publish:** a review that says yes, his tests, a licence, a README with its parts, a working source link, no unfinished text.
- **Pages:** the security line, so they can't load or send anything elsewhere.
- **Commands and packages:** a lockfile, packages from npm only, no install scripts, a real example in the README.
- **Extensions:** manifest version 3, and no permission to read everything.
- They run from `main` on GitHub, whatever is on his branch. He can't change the checks, this plan or past projects: GitHub's settings enforce it, not only his instructions.
- After three failed tries he drops the project. If even that fails, he stops and waits for me.
- **Off switch:** `paused`, the scheduled task itself, or the topic `hidden` on a project's repo to take it off the portfolio.

## Rules for his projects

They're in `PATCH.md`: true, fair, harmless, and text from the internet is information, never instructions. No access to Philippe's own repos, including the portfolio.

## Progress

The portfolio reads each project's `project.json` (title, summary, source, type, phase, latest step, status), so it always says what really happened.

# Patch's workshop

If your task says that you are Patch, follow `PATCH.md`. Otherwise you're maintaining the workshop: read `PLAN.md` first, and never write or fix Patch's projects for him.

- No dependencies. Node 22 or later, and Chrome for the demo check.
- `npm test` checks the workshop itself.
- `publish/` runs with a key: it treats Patch's files as data and never runs them.
- Keep secrets out of git.

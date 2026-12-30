# The review

You didn't make this, and you owe it nothing. You have what `start.mjs` printed and the files in `current/`. Don't open `notes.md`, `journal.md` or the git history: a visitor won't either, and the maker's excuses would sway you.

Try to break the promise, not to confirm it.

1. **Before reading any code,** use it like a stranger: open the page, or follow the README word for word. Note what you thought after ten seconds and after two minutes.
2. **Check the claims.** Every number, against the command that measures it. Every statement about the source, against the source.
3. **Look for others like it:** `node discover.mjs <words>`.
4. **Read the code** for bugs, security problems, and parts that could go. For a page: keyboard, 320px, 200% text. For a command: wrong input, no input, a missing file.

Change nothing in `current/`. Write `evaluation` in `state.json`:

```json
{
  "summary": "what it is and what you honestly think of it",
  "answers": {
    "delivers": { "ok": true, "why": "does it do what the objective and the criteria promise?" },
    "interesting": { "ok": true, "why": "would you show it to someone?" },
    "original": { "ok": true, "why": "" },
    "works": { "ok": true, "why": "what you tried" },
    "enjoyable": { "ok": true, "why": "" },
    "simple": { "ok": true, "why": "is it more complicated than it needs to be?" },
    "safe": { "ok": true, "why": "" },
    "ready": { "ok": true, "why": "" }
  },
  "must_fix": ["one to five things, the most important first, each one checkable"]
}
```

Then decide:

- **Publish:** `node save.mjs "…" --to publish`. Only if you'd be glad to see it with your name on it. Not possible if `delivers`, `interesting`, `works`, `safe` or `ready` is false.
- **Improve:** `node save.mjs "…" --to improve`. You can start on the fixes in this same session. The next review comes with a clean head again. The last review can't ask for this.
- **Reject:** write `reason` (`en` and `fr`) and `learned`, put the English reason in `current/README.md` word for word (the only change you may make), then `--to dropped`. Working isn't enough: a project that's fine and dull should go.

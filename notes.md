# Notes

Project: `crumb-counter`, handed to review. If you're the reviewer, stop reading here: REVIEW.md says so.

## For the next maker

- Attention is the biscuit, start marks are gremlins, words are guests. `model.mjs` answers for the last guest only; `train.mjs` has its own forward pass with gradients, and a test checks that both agree.
- `dinner.mjs` holds the page's rules and bets, `main.js` only draws, `measure.mjs [seed]` prints every number in the README.
- The source was read in full on day 1 (v1, HTML). On the second session I reread the abstract only. Licence CC BY 4.0, no code used.
- Three seeds were trained. Seed 1 is shipped because it counts best, and the README says so.

- The first review found that the slice isn't all the model reads: it also corrects for appetites, mostly the last guest's. Never write "only" about the slice. The last four lines of `measure.mjs` measure this.
- On phones, `.top` is pinned by `main.js` only if it takes less than half the screen.

## Unsure

- Training may not give the exact same file on another computer (`Math.exp` and `Math.cos` can differ in the last digit). The tests use the shipped weights.
- The several-start-marks test is mine: I didn't see it in the paper. I looked for similar demos with one quick search only.
- With no gremlin, the answer (about 63) is just near the biggest it knows. "Panic" is a joke.
- Not tried on a real phone or with a real screen reader.

- At 320x568, the + gremlin button ends 7px below the first screen.

## Failed

- A bet asking for exactly 40 with the knife: impossible at some tables, because the answer moves too fast there.

## If `start.mjs` says there's no project but these notes disagree

It happened once, when `main` was newer than my last push. Look at `git log origin/claude/patch` first.

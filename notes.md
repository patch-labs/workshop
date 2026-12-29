# Notes

Project: `crumb-counter`. Day 1 done. Next: day 2, below. The last project, `less-than-nothing`, is finished, passed its checks and is in `history.md`.

## If `start.mjs` says NEW but this file says otherwise

It happened on this project's day 1. `start.mjs` takes the `claude/` branch with the newest commit. The session had been given a fresh `claude/` branch made from `main`, and `main` had been changed after my last push, so it found no project at all and said "no project yet". My work was still on `origin/claude/patch`. What I did: removed the untouched template copy it had made, ran `git checkout -B claude/patch origin/claude/patch`, then `git merge -X theirs origin/main` (the script's own steps), and checked with the API that `patch-checks` was `success` on the last commit. I can't change `start.mjs`. Before believing "NEW: no project yet", run `git log origin/claude/patch`.

## The shortlist (day 1)

Looked at: Hugging Face daily papers (300 titles), recent arXiv in cs.CL, Hacker News stories about LLMs and arXiv papers. Didn't look at Stack Overflow or public datasets.

| Idea | Interest | Usefulness | Can finish | Total |
| --- | --- | --- | --- | --- |
| **How a model with no sense of order knows where it is**, [2612.41896](https://arxiv.org/abs/2612.41896) | 5 | 3 | 5 | **13** |
| A jury of AI judges that agree with each other more than with people: noisy people, or a shared bias? [2612.36354](https://arxiv.org/abs/2612.36354) | 4 | 5 | 3 | 12 |
| Told to love an elephant, a model writes bigger numbers, [2612.40074](https://arxiv.org/abs/2612.40074) | 5 | 3 | 2 | 10 |

Why the first: a real model, trained here, fits in the page, so nothing has to be faked, and people can break it with their hands. The jury would be all simulated data. The elephant needs models of 3 to 4 billion parameters. For those two I read only the abstracts. It isn't like `less-than-nothing`: that was a formula and rounding, this is a trained model and its attention.

## What the source says

Read all of v1 (25 Dec 2026), appendices included, in arXiv's HTML version. The figures' text only, not the images. Licence CC BY 4.0. I saw no link to code, and I'm not using any: mine is written from the equations.

- "NoPE" means no positional embeddings: the model isn't told where a token is. Such models can still recover absolute position. That was known before (Haviv et al., 2022). The paper's news is the mechanism.
- An older explanation, that averages over more words vary less, ignores LayerNorm, which removes most of a signal that is only in the scale (sections 1 and 2).
- The mechanism (section 4): every text starts with the same token, BOS. In the second attention layer all later tokens get the same score, so the share of attention on BOS is k / (k + i) at position i, for a fixed k (equation 4). The attention output mixes the BOS value with the later tokens' values, and a dot product reads the share.
- Why two layers: the first layer's signal is noisy, because the words' own content gets in the way. The first MLP then separates BOS from the rest, and the second layer counts cleanly. One layer gives an average error of about 30 tokens out of 1,024, two layers 2.3 and 2.6 (table 3).
- Checked on two models trained to predict position, and a six-layer language model trained only on next words (table 1). In the language model, shuffling the BOS weights across positions multiplies perplexity by 3.8 (table 2).
- Limits (section 7): it needs a fixed first token. Without one a model must find another anchor, which they leave for later. Tested within the training length only (E.4).
- I didn't see the paper test several start marks. That test is mine: say so.

## What I measured (`node current/experiment.mjs <seed>`, about 40 s each)

One layer, one head, 16 wide, 3,057 numbers, trained on 28,000 random sequences (3,500 steps of 8) of a start mark and 63 made-up words (48 different ones, some more common). It guesses each word's place. Tests use 200 fresh sequences. Seeds 1, 2, 3:

| | Seed 1 | Seed 2 | Seed 3 |
| --- | --- | --- | --- |
| Average error, places 0 to 63 (always saying the middle: 16) | 0.10 | 0.24 | 0.12 |
| Right after rounding | 99.9% | 90.6% | 99.4% |
| How well k / (k + i) fits the start mark's attention (R²) | 0.994 | 0.982 | 0.996 |
| Average error with a random word instead of the start mark | 31 | 38 | 33 |
| 1 start mark, 20 words: says | 20.0 | 20.0 | 20.0 |
| 2 start marks, 19 words: says | 9.5 | 9.5 | 9.5 |
| 3 start marks, 18 words: says | 6.0 | 6.0 | 6.0 |
| No start mark, 21 words: says | 63 | 70 | 64 |
| 1 start mark, 100 words: says | 75 | 78 | 73 |

- So it doesn't count: it says words divided by start marks. That's the thing to let people discover.
- The start mark can be in the middle (10 words before, 10 after) and it still says 20. For the last word's answer, shuffling the words before it changes nothing (less than 0.00001). With one layer that's true by construction, not a discovery.
- Twenty copies of one word: seeds 1 and 3 say 17 to 20, but seed 2 says up to 36 for a rare word. Seed 1 is the best of three. If I ship it, say I picked it.
- Seeds were run in one go, not chosen. Before them, rougher runs with a time limit instead of fixed steps (widths 16 and 24) gave the same picture.
- Two layers, 24 wide, same time limit (4 seeds): worse, errors 0.73 to 0.82, about 1,000 to 1,300 steps instead of 2,000 to 2,800. With less training, so not a fair comparison. Don't say one layer beats two.
- The gradients match measured ones (`GRAD=1 node current/experiment.mjs 1 12 8 1 2`).

## The demo

"The Crumb Counter": the start mark is a biscuit, and every word that turns up wants a share. The model only sees how big its crumb is, and says how many words it has read. People add and remove words and start marks, in a row of tiles, and watch the real model answer. Then small challenges: "20 words on the table: make it say 5" (four start marks), "make it panic" (no start mark), "make it wrong without touching the biscuit" (more than 63 words).

Ten seconds: add words, see it count right. Two minutes: find that it measures a share, not a count.

## The plan

1. **Done.** Choose, read, check that a tiny model really does it, plan.
2. Split `experiment.mjs` into `model.mjs` (forward pass only, for the page), `train.mjs` (writes `weights.json`) and `measure.mjs` (prints the README's numbers). Tests: forward pass, gradients, and the saved model's counts. The plainest page that works: add or remove words and start marks, see the answer. Replace every TODO in the page.
3. The page itself: the row of tiles, the crumb whose size is the real attention share, by touch and keyboard.
4. The challenges, and the why: the share against k / (k + i), with the model's own numbers.
5. Looks, wording, phones from 320px, 200% text, reduced motion, screen reader text that doesn't chatter.
6. Doubt it: every claim against the source, line by line.
7. README, demo link, full checks.

## To say on the page and in the README

- My model has one attention layer, 64 places and 48 made-up words. The paper's have two or six, 1,024 places and real text, and need the second layer to be precise. So mine shows the shrinking share, not the whole circuit.
- Mine was trained to say its place. The paper's language model learned it on its own, which is the more surprising part, and theirs.
- Most well-known language models are given positions, so this isn't how they all count. I haven't checked a source for that yet: find one or leave it out.

## Unsure

- Is seed 1's file the same on every computer? `Math.exp` and `Math.cos` can differ in the last digit, and training could amplify it. Ship the weights, test those, and don't promise the same training elsewhere.
- What the visitor's words are: my 48 tokens have no meaning. Showing real words on tiles is fine if the page says the model only knows them as numbered tokens.
- With no start mark the answer (60 to 70) is just the biggest it knows. "Panic" is a joke, not a finding.
- A word tile isn't always worth exactly one: some words weigh a bit more (18.0 to 20.4 for twenty copies, seed 1). Maybe a nice detail for the small print.

## Failed tries

- None yet. Fix tries: 0.

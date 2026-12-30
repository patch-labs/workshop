// The counter: a transformer with one attention layer, and nothing that tells it where a word sits.
// This is the part the page uses. It answers for the last one at the table only.

/** 48 kinds of guests (the words), numbered 0 to 47, then the gremlin (the start mark). */
export const KINDS = 48;
export const GREMLIN = KINDS;
export const WIDTH = 16;
/** In training, a table was always one gremlin and 63 guests. */
export const LONGEST = 64;

function linear(weights, name, x) {
  const matrix = weights[name];
  const out = [...weights[`${name}Bias`]];
  for (let k = 0; k < x.length; k++) for (let j = 0; j < out.length; j++) out[j] += x[k] * matrix[k * out.length + j];
  return out;
}

function norm(weights, name, x) {
  const mean = x.reduce((sum, a) => sum + a, 0) / x.length;
  const spread = Math.sqrt(x.reduce((sum, a) => sum + (a - mean) ** 2, 0) / x.length + 1e-5);
  return x.map((a, i) => ((a - mean) / spread) * weights[`${name}Gain`][i] + weights[`${name}Bias`][i]);
}

const plus = (x, y) => x.map((a, i) => a + y[i]);
const embedding = (weights, token) => weights.embed.slice(token * WIDTH, token * WIDTH + WIDTH);

/** How the last one at the table splits its attention, the "biscuit". The shares add up to 1. */
export function shares(weights, tokens) {
  const query = linear(weights, "query", norm(weights, "norm1", embedding(weights, tokens.at(-1))));
  const scores = tokens.map((token) => {
    const key = linear(weights, "key", norm(weights, "norm1", embedding(weights, token)));
    return key.reduce((sum, a, i) => sum + a * query[i], 0) / Math.sqrt(WIDTH);
  });
  const top = Math.max(...scores);
  const sizes = scores.map((score) => Math.exp(score - top));
  const total = sizes.reduce((sum, a) => sum + a, 0);
  return sizes.map((size) => size / total);
}

/** The part of the biscuit that goes to gremlins. */
export const gremlinShare = (tokens, biscuit) => biscuit.reduce((sum, share, i) => sum + (tokens[i] === GREMLIN ? share : 0), 0);

/** The same biscuit, cut again so that gremlins get `wanted` of it. Everyone keeps their size next to their own kind. */
export function recut(tokens, biscuit, wanted) {
  const now = gremlinShare(tokens, biscuit);
  if (now === 0 || now === 1) return biscuit;
  return biscuit.map((share, i) => share * (tokens[i] === GREMLIN ? wanted / now : (1 - wanted) / (1 - now)));
}

/** How many guests the model says there are. `biscuit` can be cut by hand; otherwise the model cuts it. */
export function count(weights, tokens, biscuit = shares(weights, tokens)) {
  const mix = new Array(WIDTH).fill(0);
  tokens.forEach((token, i) => {
    const value = linear(weights, "value", norm(weights, "norm1", embedding(weights, token)));
    for (let j = 0; j < WIDTH; j++) mix[j] += biscuit[i] * value[j];
  });
  const seen = plus(embedding(weights, tokens.at(-1)), linear(weights, "out", mix));
  const thought = linear(weights, "up", norm(weights, "norm2", seen)).map((a) => Math.max(0, a));
  const [answer] = linear(weights, "read", norm(weights, "norm3", plus(seen, linear(weights, "down", thought))));
  return ((answer + 1) / 2) * (LONGEST - 1);
}

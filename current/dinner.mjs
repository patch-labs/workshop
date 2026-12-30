// The rules of the dinner: who's at the table, what the model says, and which bets are won. No page needed.
import { count, GREMLIN, gremlinShare, KINDS, recut, shares } from "./model.mjs";

export const MOST = { guests: 120, gremlins: 8 };
/** The smallest and biggest slice the knife can cut. */
export const KNIFE = { min: 0.15, max: 0.95 };

export const newGuest = (random = Math.random) => Math.floor(KINDS * random() ** 1.5);

/** Gremlins sit first, like the start mark of a text. The last guest is the one who's asked. */
export const seats = ({ gremlins, guests }) => [...Array(gremlins).fill(GREMLIN), ...guests];

/** Everything the page shows. `slice` is null when the model cuts the biscuit itself. */
export function serve(weights, dinner) {
  const tokens = seats(dinner);
  if (tokens.length === 0) return { tokens, biscuit: [], share: 0, says: null };
  let biscuit = shares(weights, tokens);
  if (dinner.slice !== null) biscuit = recut(tokens, biscuit, dinner.slice);
  return { tokens, biscuit, share: gremlinShare(tokens, biscuit), says: Math.max(0, Math.round(count(weights, tokens, biscuit))) };
}

export const BETS = [
  { title: "Half blind", text: "Seat exactly 20 guests and make it swear there are 10.", won: ({ guests, slice }, says) => slice === null && guests.length === 20 && says === 10 },
  { title: "Full house", text: "With 5 guests or fewer, make it see more than 50.", won: ({ guests, slice }, says) => slice === null && guests.length > 0 && guests.length <= 5 && says > 50 },
  { title: "Too many cooks", text: "With one gremlin and no knife, make it miss at least 20 guests.", won: ({ guests, gremlins, slice }, says) => slice === null && gremlins === 1 && guests.length - says >= 20 },
  { title: "Butter knife", text: "With 20 guests and one gremlin, make it say between 35 and 45.", won: ({ guests, gremlins }, says) => gremlins === 1 && guests.length === 20 && says >= 35 && says <= 45 },
];

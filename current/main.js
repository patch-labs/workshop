// Draws the dinner. The model is in model.mjs, the rules in dinner.mjs.
import { BETS, KNIFE, MOST, newGuest, serve } from "./dinner.mjs";
import { GREMLIN } from "./model.mjs";
import { gremlinPath, guestColor, guestPath } from "./sprites.mjs";
import weights from "./weights.js";

const PURPLE = "#534ab7";
const find = (id) => document.getElementById(id);
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const percent = (share) => `${Math.round(share * 100)}%`;
const someGuests = (n) => Array.from({ length: n }, () => newGuest());
const start = () => ({ gremlins: 1, guests: someGuests(12), slice: null });

let dinner = start();
const won = new Set();
let prize = "";

const ACTIONS = {
  "gremlin+": { can: () => dinner.gremlins < MOST.gremlins, go: () => dinner.gremlins++ },
  "gremlin-": { can: () => dinner.gremlins > 0, go: () => dinner.gremlins-- },
  "guest+": { can: () => dinner.guests.length < MOST.guests, go: () => dinner.guests.push(newGuest()) },
  "guest+10": { can: () => dinner.guests.length < MOST.guests, go: () => dinner.guests.push(...someGuests(Math.min(10, MOST.guests - dinner.guests.length))) },
  "guest-": { can: () => dinner.guests.length > 0, go: () => dinner.guests.pop() },
  shuffle: { can: () => dinner.guests.length > 2, keepsSlice: true, go: shuffle },
  reset: { can: () => true, go: () => (dinner = start()) },
  uncut: { can: () => dinner.slice !== null, go: () => {} },
};

/** Everyone but the last guest, who's the one the model answers for. */
function shuffle() {
  const { guests } = dinner;
  for (let i = guests.length - 2; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [guests[i], guests[j]] = [guests[j], guests[i]];
  }
}

const point = (turn, radius) => `${(Math.sin(turn * 2 * Math.PI) * radius).toFixed(3)} ${(-Math.cos(turn * 2 * Math.PI) * radius).toFixed(3)}`;

function drawBiscuit({ tokens, biscuit, share }) {
  let at = 0;
  let guest = 0;
  const wedges = biscuit.map((size, i) => {
    const color = tokens[i] === GREMLIN ? PURPLE : guest++ % 2 ? "#c48f4c" : "#e0b070";
    const from = at;
    at += size;
    if (size > 0.9999) return `<circle r="50" fill="${color}"/>`;
    return `<path d="M0 0L${point(from, 50)}A50 50 0 ${size > 0.5 ? 1 : 0} 1 ${point(at, 50)}Z" fill="${color}" stroke="#fff" stroke-width="${biscuit.length > 60 ? 0.2 : 0.6}"/>`;
  });
  find("biscuit").innerHTML = wedges.join("") || '<circle r="49" fill="none" stroke="#d9d6e3" stroke-width="2" stroke-dasharray="4 4"/>';
  const text = tokens.length === 0 ? "An empty plate." : dinner.gremlins === 0 ? "No gremlin, no slice. It panics." : `${dinner.gremlins === 1 ? "The gremlin's slice" : "The gremlins' slices"}: ${percent(share)}.`;
  find("share").textContent = text;
  find("biscuit").setAttribute("aria-label", `The AI's attention, drawn as a biscuit. ${text}`);
}

function drawTable({ tokens }) {
  const svg = find("table");
  const columns = Math.max(8, Math.floor((svg.clientWidth || 300) / (tokens.length > 40 ? 26 : 38)));
  const rows = Math.max(1, Math.ceil(tokens.length / columns));
  svg.setAttribute("viewBox", `0 0 ${columns * 10} ${rows * 10}`);
  svg.setAttribute("aria-label", `At the table: ${plural(dinner.gremlins, "gremlin")} and ${plural(dinner.guests.length, "guest")}`);
  svg.innerHTML = tokens.map((token, i) => {
    const gremlin = token === GREMLIN;
    return `<path transform="translate(${(i % columns) * 10 + 1} ${Math.floor(i / columns) * 10 + 1})" d="${gremlin ? gremlinPath : guestPath(token)}" fill="${gremlin ? PURPLE : guestColor(token)}" shape-rendering="crispEdges"/>`;
  }).join("");
}

// The model's own slices, for one gremlin and the first guests of one long table.
const crowd = someGuests(63);
const curve = crowd.map((_, i) => serve(weights, { gremlins: 1, guests: crowd.slice(0, i + 1), slice: null }).share);

function drawChart({ share, says }) {
  const x = (n) => 70 + (n / 63) * 550;
  const y = (part) => 270 - part * 245;
  const known = says !== null && says <= 63 && dinner.gremlins > 0;
  const line = (d, color, more = "") => `<path d="${d}" fill="none" stroke="${color}" ${more}/>`;
  find("chart").innerHTML = [
    line(`M70 25V270H620`, "#8a8796"),
    ...[0, 20, 40, 60].map((n) => `<text x="${x(n)}" y="294" text-anchor="middle">${n}</text>`),
    ...[0, 0.5, 1].map((part) => `<text x="62" y="${y(part) + 6}" text-anchor="end">${percent(part)}</text>`),
    `<text x="345" y="322" text-anchor="middle">guests, with one gremlin</text>`,
    line(curve.map((part, i) => `${i ? "L" : "M"}${x(i + 1).toFixed(1)} ${y(part).toFixed(1)}`).join(""), "#c48f4c", 'stroke-width="5" stroke-linejoin="round"'),
    known ? line(`M70 ${y(share)}H${x(says)}V270`, PURPLE, 'stroke-width="3" stroke-dasharray="7 5"') + `<circle cx="${x(says)}" cy="${y(share)}" r="8" fill="${PURPLE}"/>` : "",
  ].join("");
  find("chart-text").textContent = `Brown: the gremlin's slice as guests arrive, measured in this page. ${known ? `Dashed: your table now, with a slice of ${percent(share)} and an answer of ${says}. The dot can miss the line a little, because every table has its own appetites.` : "Your table is off the chart now: it never saw a slice like that in training, so it makes something up."}`;
}

function drawBets(says) {
  const fresh = BETS.filter((bet) => !won.has(bet) && says !== null && bet.won(dinner, says));
  fresh.forEach((bet) => won.add(bet));
  find("bets").innerHTML = BETS.map((bet) => `<li class="${won.has(bet) ? "won" : ""}"><strong>${bet.title}</strong><span>${bet.text}</span><span class="mark">${won.has(bet) ? "✓ Fine. You win." : "Not yet"}</span></li>`).join("");
  find("score").textContent = won.size === BETS.length ? "All four. I'm not crying, it's crumbs." : `You've won ${won.size} of ${BETS.length}.`;
  return fresh;
}

let speaking;
function draw() {
  const served = serve(weights, dinner);
  const { share, says } = served;
  const guests = dinner.guests.length;
  find("says").textContent = says ?? "?";
  const right = says === guests;
  const verdict = says === null ? "Nobody's here. Not even me." : right ? `There ${guests === 1 ? "is" : "are"} ${plural(guests, "guest")}. Correct.` : `There ${guests === 1 ? "is" : "are"} ${plural(guests, "guest")}. Oh dear.`;
  find("truth").textContent = verdict;
  find("gremlins").textContent = dinner.gremlins;
  find("guests").textContent = guests;
  drawBiscuit(served);
  drawTable(served);
  drawChart(served);
  const fresh = drawBets(says);
  // Said next to the answer too: the list is usually below the screen.
  if (fresh.length > 0) prize = `✓ Bet won: ${fresh.map((bet) => bet.title).join(", ")}. ${won.size} of ${BETS.length}.`;
  find("prize").textContent = prize;

  // Buttons stay focusable at their limit, so the keyboard doesn't lose its place.
  for (const button of document.querySelectorAll("[data-do]")) button.setAttribute("aria-disabled", String(!ACTIONS[button.dataset.do].can()));
  const knife = find("knife");
  knife.disabled = dinner.gremlins === 0 || guests === 0;
  if (dinner.slice === null) knife.value = share * 100;
  knife.setAttribute("aria-valuetext", `${percent(share)} for the gremlins`);
  find("knife-note").textContent = knife.disabled ? "You need a gremlin and a guest to cut between." : dinner.slice === null ? "The AI is cutting. Drag to overrule it: the guests won't change, only the slice." : "You're cutting. Same guests, new slice, new answer.";

  // On a phone the answer stays in sight, unless large text would make it hide the buttons.
  const top = document.querySelector(".top");
  top.classList.toggle("pinned", top.offsetHeight < innerHeight / 2);

  clearTimeout(speaking);
  speaking = setTimeout(() => {
    find("live").textContent = `The AI says ${says ?? "nothing"}. ${verdict} ${find("share").textContent}${fresh.map((bet) => ` Bet won: ${bet.title}.`).join("")}`;
  }, 500);
}

document.addEventListener("click", ({ target }) => {
  const action = ACTIONS[target.closest("[data-do]")?.dataset.do];
  if (!action?.can()) return;
  prize = "";
  action.go();
  if (!action.keepsSlice) dinner.slice = null;
  draw();
});
find("knife").addEventListener("input", ({ target }) => {
  dinner.slice = Math.min(KNIFE.max, Math.max(KNIFE.min, target.value / 100));
  draw();
});
addEventListener("resize", draw);
draw();

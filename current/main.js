// The page: two dice as bars, the slider, the two numbers, the fixes, and the sum itself.
import { compare, DIE, parts, snap, STOPS, WEIGHTS } from "./opening.mjs";

const byId = (id) => document.getElementById(id);
const make = (tag, className, parent) => {
  const element = document.createElement(tag);
  element.className = className;
  parent.append(element);
  return element;
};
const setText = (element, text) => {
  if (element.textContent !== text) element.textContent = text;
};

const number = new Intl.NumberFormat("en", { maximumSignificantDigits: 3 });
const percent = new Intl.NumberFormat("en", { style: "percent", maximumSignificantDigits: 2 });
const chance = new Intl.NumberFormat("en", { style: "percent", maximumFractionDigits: 0 });
const billionths = (value) => number.format(value * 1e9).replace("-", "\u2212");

/** The tallest a bar can be: the heaviest face, plus the twin's 5%. */
const TALLEST = WEIGHTS.max * 1.05;
const height = (weight) => `${(100 * weight) / TALLEST}%`;
/** Where the pips go on each face, as column and row from 0 to 2. */
const PIPS = ["11", "0022", "001122", "00022022", "0002112022", "000102202122"];

const slider = byId("gap");
const fixes = [...document.querySelectorAll("#fixes input")];
let die = [...DIE];

function setFace(i, weight) {
  if (die[i] === weight) return;
  die[i] = weight;
  announce(show());
}

function drawPips(face, parent) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  for (let i = 0; i < PIPS[face].length; i += 2) {
    const pip = document.createElementNS(svg.namespaceURI, "circle");
    pip.setAttribute("cx", 6 + 6 * Number(PIPS[face][i]));
    pip.setAttribute("cy", 6 + 6 * Number(PIPS[face][i + 1]));
    pip.setAttribute("r", 2);
    svg.append(pip);
  }
  parent.append(svg);
}

const faces = DIE.map((_, i) => {
  const face = make("div", "face", byId("faces"));
  const odds = make("span", "odds", face);
  odds.setAttribute("aria-hidden", "true");
  const well = make("div", "well", face);
  // The keyboard and screen readers use the real slider. Fingers and mice drag anywhere in the column.
  const input = make("input", "", well);
  const mine = make("div", "bar mine", well);
  const twin = make("div", "bar twin", well);
  drawPips(i, face);

  Object.assign(input, { type: "range", ...WEIGHTS, value: die[i] });
  input.setAttribute("aria-label", `Face ${i + 1}`);
  input.addEventListener("input", () => setFace(i, Number(input.value)));

  const drag = (event) => {
    const { bottom, height: tall } = well.getBoundingClientRect();
    setFace(i, snap(((bottom - event.clientY) / tall) * TALLEST));
  };
  well.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    well.setPointerCapture(event.pointerId);
    input.focus({ preventScroll: true });
    drag(event);
  });
  well.addEventListener("pointermove", (event) => {
    if (well.hasPointerCapture(event.pointerId)) drag(event);
  });
  return { odds, input, mine, twin };
});

/** A squeezed line, from about -1,500 billionths to 1.6 million. Zero is at 35.8%. */
const place = (value) => `${Math.min(98, Math.max(2, (100 * (Math.asinh(value * 1e9) + 8.4)) / 23.5))}%`;

/** A mistake, without a string of zeros when there's almost none. */
const mistakeText = (value) => (value !== 0 && Math.abs(value) < 1e-12 ? "under 0.001" : billionths(value));

const rows = DIE.map((_, i) => {
  const row = make("tr", "", byId("parts"));
  const name = make("th", "", row);
  name.scope = "row";
  drawPips(i, name);
  make("span", "unseen", name).textContent = `Face ${i + 1}`;
  const cell = make("td", "", row);
  const adds = make("span", "", cell);
  const bar = make("i", "", make("div", "part", cell));
  return { adds, bar, mistake: make("td", "", row) };
});

function verdict(fix, usual, careful, atEnd) {
  if (fix === "different") return "Same 32 bits, different sum. It lands on the real answer, or very near.";
  if (fix === "clamp") {
    if (usual < 0) return "Zero! The minus sign is gone. The mistake isn't: they're still not identical.";
    return "Nothing to hide here: it isn't below zero, so pretending changes nothing.";
  }
  if (usual < 0) return "Less than nothing. Impossible, and yet.";
  if (usual === 0) return "Exactly zero: it swears they're identical. They aren't.";
  const next = atEnd ? "Try sliding back, or change your die." : "Keep going.";
  if (Math.abs(usual - careful) > careful / 2) return `More than nothing, but badly wrong. ${next}`;
  return `Still more than nothing. ${next}`;
}

function showSum({ copy, usual, careful, fixed }, fix) {
  const differently = fix === "different";
  const sum = parts(die, copy, differently);
  const biggest = Math.max(...sum.map(({ adds }) => Math.abs(adds)));
  rows.forEach(({ adds, bar, mistake }, i) => {
    const share = biggest > 0 ? (50 * sum[i].adds) / biggest : 0;
    setText(adds, billionths(sum[i].adds));
    setText(mistake, mistakeText(sum[i].mistake));
    bar.style.width = `${Math.abs(share)}%`;
    bar.style.left = `${50 + Math.min(0, share)}%`;
  });
  const total = differently ? fixed : usual;
  setText(byId("total"), billionths(total));
  setText(byId("mistakes"), mistakeText(total - careful));
  setText(byId("why-parts"), differently
    ? "Rearranged, no face takes anything away. The parts no longer cancel each other, so the mistakes stay small next to the answer."
    : "Some faces add, others take away, and together they almost cancel. The answer is the little that's left.");
  const story = `The real answer is ${billionths(careful)}. Rounding moves it by ${mistakeText(total - careful)}, so the sum comes to ${billionths(total)}`;
  setText(byId("why-total"), fix === "clamp" && usual < 0 ? `${story}. Then you call that 0.` : `${story}.`);
}

/** Screen readers hear the result once things stop moving, not at every step. */
let settling;
function announce(text) {
  clearTimeout(settling);
  settling = setTimeout(() => setText(byId("spoken"), text), 700);
}

function show() {
  const result = compare(die, Number(slider.value));
  const { gap, copy, usual, careful, fixed } = result;
  const fix = fixes.find((input) => input.checked).value;
  const says = { usual, clamp: Math.max(0, usual), different: fixed }[fix];
  const total = die.reduce((sum, weight) => sum + weight, 0);
  faces.forEach(({ odds, input, mine, twin }, i) => {
    const share = chance.format(die[i] / total);
    input.value = die[i];
    input.setAttribute("aria-valuetext", `weight ${die[i]}, comes up ${share} of the time`);
    setText(odds, share);
    mine.style.height = height(die[i]);
    twin.style.height = height(copy[i]);
  });
  slider.setAttribute("aria-valuetext", percent.format(gap));
  setText(byId("gap-value"), percent.format(gap));
  setText(byId("usual"), billionths(says));
  setText(byId("careful"), billionths(careful));
  byId("usual-mark").style.left = place(says);
  byId("careful-mark").style.left = place(careful);
  byId("result").classList.toggle("below", says < 0);
  const words = verdict(fix, usual, careful, Number(slider.value) === STOPS);
  setText(byId("verdict"), words);
  showSum(result, fix);
  return `Computer says ${billionths(says)} billionths. Real answer: ${billionths(careful)}. ${words}`;
}

slider.max = STOPS;
slider.addEventListener("input", () => announce(show()));
for (const input of fixes) input.addEventListener("change", () => announce(show()));
byId("reset").addEventListener("click", () => {
  die = [...DIE];
  slider.value = 0;
  fixes[0].checked = true;
  announce(show());
});
show();
byId("demo").hidden = false;

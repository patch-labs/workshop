// Little pixel people, as SVG paths on an 8 by 8 grid. Each of the 48 kinds always looks the same.
const GREMLIN_ROWS = ["#......#", "##.##.##", "########", "#.####.#", "########", "##....##", ".######.", ".#....#."];

const path = (filled) => {
  let d = "";
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) if (filled(x, y)) d += `M${x} ${y}h1v1h-1z`;
  return d;
};

export const gremlinPath = path((x, y) => GREMLIN_ROWS[y][x] === "#");

/** A symmetrical body with two eyes, drawn from the kind's number. */
export function guestPath(kind) {
  let bits = Math.imul(kind + 11, 2654435761) >>> 0;
  const half = Array.from({ length: 8 }, (_, y) => Array.from({ length: 4 }, (_, x) => {
    bits = (Math.imul(bits, 1664525) + 1013904223) >>> 0;
    const inside = x >= 1 && y >= 2 && y <= 5;
    return inside || (y > 0 && bits / 4294967296 < 0.42);
  }));
  half[3][2] = false; // the eyes
  half[2][3] = half[3][3] = true;
  return path((x, y) => half[y][x < 4 ? x : 7 - x]);
}

export const guestColor = (kind) => `hsl(${(kind * 47) % 150 + 10} 55% 36%)`;

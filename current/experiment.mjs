// Patch's rough day 1 experiment: can a tiny transformer with no sense of order learn to count, and what breaks it?
// It trains from random numbers, then prints what it measured, in under a minute: node experiment.mjs seed length width steps layers
// GRAD=1 compares the hand-written gradients with measured ones instead. To be split into tidy files on day 2.
const [seed = 1, L = 64, d = 16, steps = 3500, layers = 1] = process.argv.slice(2).map(Number);
const V = 48, H = 2 * d, B = 8;
let s = seed * 7919 + 1;
const rnd = () => { s |= 0; s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(6.283185307 * rnd());
const P = {};
const param = (n, r, c, sd, fill = 0) => (P[n] = { r, c, w: Float32Array.from({ length: r * c }, () => fill + sd * gauss()), g: new Float32Array(r * c), m: new Float32Array(r * c), v: new Float32Array(r * c) });
param("E", V + 1, d, 0.1);
for (let l = 0; l < layers; l++) {
  for (const n of ["Q", "K", "V", "O"]) { param(n + l, d, d, 1 / Math.sqrt(d)); param("b" + n + l, 1, d, 0); }
  param("A" + l, d, H, 1 / Math.sqrt(d)); param("bA" + l, 1, H, 0); param("B" + l, H, d, 1 / Math.sqrt(H)); param("bB" + l, 1, d, 0);
  param("g1" + l, 1, d, 0, 1); param("h1" + l, 1, d, 0); param("g2" + l, 1, d, 0, 1); param("h2" + l, 1, d, 0);
}
param("gf", 1, d, 0, 1); param("hf", 1, d, 0); param("R", d, 1, 0.02); param("bR", 1, 1, 0);
let tape = [];
const T = (r, c) => ({ r, c, w: new Float32Array(r * c), g: new Float32Array(r * c) });
function lin(x, W, b) { const o = T(x.r, W.c), n = W.r, m = W.c;
  for (let i = 0; i < x.r; i++) { for (let j = 0; j < m; j++) o.w[i * m + j] = b.w[j]; for (let k = 0; k < n; k++) { const a = x.w[i * n + k]; if (a) for (let j = 0; j < m; j++) o.w[i * m + j] += a * W.w[k * m + j]; } }
  tape.push(() => { for (let i = 0; i < x.r; i++) { for (let j = 0; j < m; j++) b.g[j] += o.g[i * m + j]; for (let k = 0; k < n; k++) { const a = x.w[i * n + k]; let q = 0; for (let j = 0; j < m; j++) { const g = o.g[i * m + j]; q += g * W.w[k * m + j]; W.g[k * m + j] += a * g; } x.g[i * n + k] += q; } } }); return o; }
function ln(x, g, h) { const o = T(x.r, x.c), n = x.c, sd = new Float32Array(x.r), z = new Float32Array(x.w.length);
  for (let i = 0; i < x.r; i++) { let m = 0, v = 0; for (let j = 0; j < n; j++) m += x.w[i * n + j]; m /= n; for (let j = 0; j < n; j++) v += (x.w[i * n + j] - m) ** 2; sd[i] = Math.sqrt(v / n + 1e-5); for (let j = 0; j < n; j++) { z[i * n + j] = (x.w[i * n + j] - m) / sd[i]; o.w[i * n + j] = z[i * n + j] * g.w[j] + h.w[j]; } }
  tape.push(() => { for (let i = 0; i < x.r; i++) { let a = 0, b = 0; for (let j = 0; j < n; j++) { const q = o.g[i * n + j]; g.g[j] += q * z[i * n + j]; h.g[j] += q; a += q * g.w[j]; b += q * g.w[j] * z[i * n + j]; } for (let j = 0; j < n; j++) x.g[i * n + j] += (o.g[i * n + j] * g.w[j] - a / n - z[i * n + j] * b / n) / sd[i]; } }); return o; }
function add(x, y) { const o = T(x.r, x.c); for (let i = 0; i < o.w.length; i++) o.w[i] = x.w[i] + y.w[i]; tape.push(() => { for (let i = 0; i < o.w.length; i++) { x.g[i] += o.g[i]; y.g[i] += o.g[i]; } }); return o; }
function relu(x) { const o = T(x.r, x.c); for (let i = 0; i < o.w.length; i++) o.w[i] = Math.max(0, x.w[i]); tape.push(() => { for (let i = 0; i < o.w.length; i++) if (x.w[i] > 0) x.g[i] += o.g[i]; }); return o; }
function attn(q, k, v) { const n = q.r, o = T(n, d), A = new Float32Array(n * n), c = 1 / Math.sqrt(d);
  for (let i = 0; i < n; i++) { let mx = -1e9, z = 0; for (let j = 0; j <= i; j++) { let a = 0; for (let e = 0; e < d; e++) a += q.w[i * d + e] * k.w[j * d + e]; A[i * n + j] = a * c; mx = Math.max(mx, a * c); } for (let j = 0; j <= i; j++) z += A[i * n + j] = Math.exp(A[i * n + j] - mx); for (let j = 0; j <= i; j++) { const a = A[i * n + j] /= z; for (let e = 0; e < d; e++) o.w[i * d + e] += a * v.w[j * d + e]; } }
  tape.push(() => { const p = new Float32Array(n); for (let i = 0; i < n; i++) { let m = 0; for (let j = 0; j <= i; j++) { let a = 0; const w = A[i * n + j]; for (let e = 0; e < d; e++) { const g = o.g[i * d + e]; a += g * v.w[j * d + e]; v.g[j * d + e] += w * g; } p[j] = a; m += a * w; } for (let j = 0; j <= i; j++) { const g = A[i * n + j] * (p[j] - m) * c; for (let e = 0; e < d; e++) { q.g[i * d + e] += g * k.w[j * d + e]; k.g[j * d + e] += g * q.w[i * d + e]; } } } }); return Object.assign(o, { A }); }
function run(tok) { tape = []; let h = T(tok.length, d); const e = h; tok.forEach((t, i) => { for (let j = 0; j < d; j++) h.w[i * d + j] = P.E.w[t * d + j]; }); tape.push(() => tok.forEach((t, i) => { for (let j = 0; j < d; j++) P.E.g[t * d + j] += e.g[i * d + j]; }));
  const As = []; for (let l = 0; l < layers; l++) { const x = ln(h, P["g1" + l], P["h1" + l]); const a = attn(lin(x, P["Q" + l], P["bQ" + l]), lin(x, P["K" + l], P["bK" + l]), lin(x, P["V" + l], P["bV" + l])); As.push(a.A); h = add(h, lin(a, P["O" + l], P["bO" + l])); h = add(h, lin(relu(lin(ln(h, P["g2" + l], P["h2" + l]), P["A" + l], P["bA" + l])), P["B" + l], P["bB" + l])); }
  return { y: lin(ln(h, P.gf, P.hf), P.R, P.bR), As }; }
const seq = () => [V, ...Array.from({ length: L - 1 }, () => Math.floor(V * rnd() ** 1.5))];
const target = (i) => (2 * i) / (L - 1) - 1;
if (process.env.GRAD) { const t = seq(); const loss = () => { const { y } = run(t); let q = 0; for (let i = 0; i < L; i++) q += (y.w[i] - target(i)) ** 2; return q; }; const { y } = run(t); for (let i = 0; i < L; i++) y.g[i] = 2 * (y.w[i] - target(i)); tape.reverse().forEach((f) => f()); for (const n in P) { let i = P[n].g.reduce((b, g, j, a) => (Math.abs(g) > Math.abs(a[b]) ? j : b), 0); const w = P[n].w[i], e = 3e-3; P[n].w[i] = w + e; const a = loss(); P[n].w[i] = w - e; const b = loss(); P[n].w[i] = w; console.log(n, P[n].g[i].toFixed(3), ((a - b) / 2 / e).toFixed(3)); } process.exit(); }
for (let step = 1; step <= steps; step++) { const frac = step / steps; const lr = 2e-3 * Math.min(1, step / 100) * Math.max(0.01, 0.5 + 0.5 * Math.cos(Math.PI * Math.min(1, frac)));
  let tot = 0; for (let b = 0; b < B; b++) { const { y } = run(seq()); for (let i = 0; i < L; i++) { const e = y.w[i] - target(i); tot += e * e; y.g[i] = (2 * e) / (B * L); } for (let i = tape.length - 1; i >= 0; i--) tape[i](); }
  let gn = 0; for (const n in P) for (const g of P[n].g) gn += g * g; const cl = Math.min(1, 1 / Math.sqrt(gn));
  for (const n in P) { const p = P[n]; for (let i = 0; i < p.w.length; i++) { const g = p.g[i] * cl; p.m[i] = 0.9 * p.m[i] + 0.1 * g; p.v[i] = 0.99 * p.v[i] + 0.01 * g * g; p.w[i] -= (lr * (p.m[i] / (1 - 0.9 ** step))) / (Math.sqrt(p.v[i] / (1 - 0.99 ** step)) + 1e-8); p.g[i] = 0; } } }
const N = 200; const pos = (y) => ((y + 1) / 2) * (L - 1);
const evalOn = (make) => { let mae = 0; for (let n = 0; n < N; n++) { const { y } = run(make()); for (let i = 0; i < L; i++) mae += Math.abs(pos(y.w[i]) - i); } return mae / N / L; };
const out = { seed, L, d, layers, steps, params: Object.values(P).reduce((a, p) => a + p.w.length, 0), mae: evalOn(seq), guessMiddle: L / 4, noBOS: evalOn(() => { const t = seq(); t[0] = Math.floor(V * rnd()); return t; }) };
// attention to first token(s), and the fit k/(k+i), per layer
out.fit = []; for (let l = 0; l < layers; l++) { const obs = []; for (let n = 0; n < 60; n++) { const { As } = run(seq()); for (let i = 1; i < L; i++) obs.push([i, As[l][i * L]]); }
  let best = [1e9]; const mean = obs.reduce((a, o) => a + o[1], 0) / obs.length, sst = obs.reduce((a, o) => a + (o[1] - mean) ** 2, 0);
  for (let lk = -4; lk <= 9; lk += 0.02) { const k = Math.exp(lk); let e = 0; for (const [i, a] of obs) e += (a - k / (k + i)) ** 2; if (e < best[0]) best = [e, k]; }
  const at = (i) => { const q = obs.filter((o) => o[0] === i).map((o) => o[1]); const m = q.reduce((a, b) => a + b) / q.length; return [i, +m.toFixed(3), +Math.sqrt(q.reduce((a, b) => a + (b - m) ** 2, 0) / q.length).toFixed(4)]; };
  out.fit.push({ layer: l + 1, k: +best[1].toFixed(2), R2: +(1 - best[0] / sst).toFixed(4), at: [1, 2, 4, 8, 16, 32, L - 1].map(at) }); }

const say = (make, pick) => { let m = 0, a = 0, q = 0; for (let n = 0; n < N; n++) { const t = make(), i = pick ?? t.length - 1, p = pos(run(t).y.w[i]); m += p; q += p * p; a += Math.abs(p - i); } m /= N; return { says: +m.toFixed(1), sd: +Math.sqrt(Math.max(0, q / N - m * m)).toFixed(1), err: +(a / N).toFixed(2) }; };
const words = (n) => Array.from({ length: n }, () => Math.floor(V * rnd() ** 1.5));
out.tests = { at20: say(() => [V, ...words(20)]), noStart20: say(() => words(21)), twoStarts20: say(() => [V, V, ...words(19)]), threeStarts20: say(() => [V, V, V, ...words(18)]), startAtEnd20: say(() => [...words(20), V]), startMoved10: say(() => [...words(10), V, ...words(10)]), secondStartAt10: say(() => [V, ...words(9), V, ...words(10)]), at60: say(() => [V, ...words(60)]), at100: say(() => [V, ...words(100)]), at200: say(() => [V, ...words(200)]), commonest20: say(() => [V, ...Array(20).fill(0)]), rarest20: say(() => [V, ...Array(20).fill(V - 1)]) };
{ let worst = 0, sum = 0; for (let n = 0; n < N; n++) { const t = words(20), a = pos(run([V, ...t]).y.w[20]); const u = [...t]; const last = u.pop(); u.sort(() => rnd() - 0.5); u.push(last); const b = pos(run([V, ...u]).y.w[20]); worst = Math.max(worst, Math.abs(a - b)); sum += Math.abs(a - b); } out.shuffleChange = [sum / N, worst]; }
{ const each = []; for (let w = 0; w < V; w++) each.push(+pos(run([V, ...Array(20).fill(w)]).y.w[20]).toFixed(1)); out.sameWord20 = [Math.min(...each), Math.max(...each)]; }
{ let hit = 0, all = 0; for (let n = 0; n < N; n++) { const { y } = run(seq()); for (let i = 0; i < L; i++) { all++; hit += Math.round(pos(y.w[i])) === i; } } out.exact = hit / all; }
console.log(JSON.stringify(out));

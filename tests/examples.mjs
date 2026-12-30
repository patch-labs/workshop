// Made-up projects for the tests.
export const config = { paused: false, sessionsPerWeek: 5, sessionMinutes: 45, sessionsPerProject: 8, reviewsPerProject: 2, fixesPerProblem: 3 };
export const interests = { topics: [], projects: [], parked: [], rejected: [] };

export const candidate = (title, type, score, verdict = "rejected") => ({
  title, type, verdict, discovery: "A finding",
  prior_art: "Two old ones, and neither explains itself.",
  challenge: "People could count on their fingers instead.",
  why: "It was the clearest of them.",
  scores: Object.fromEntries(["originality", "surprise", "usefulness", "demonstrability", "feasibility"].map((name) => [name, { score, why: "Because I looked." }])),
});

export const goal = {
  idea: "Count things",
  discovery: { what: "A finding", url: "https://example.com/", evidence: "Forty people asked for it." },
  objective: "Counts things so nobody has to.",
  audience: "People with things",
  success_criteria: ["It counts to ten.", "It refuses nonsense.", "Someone smiles."].map((criterion) => ({ criterion })),
};

export const answers = (changes = {}) =>
  Object.fromEntries(["delivers", "interesting", "original", "works", "enjoyable", "simple", "safe", "ready"].map((name) => [name, { ok: changes[name] ?? true, why: "I tried it myself." }]));

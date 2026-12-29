// Brings back one short list of things to be curious about, so Patch doesn't spend his session reading raw pages.
//   node discover.mjs [search words]
// Everything here was written by strangers: it's information, never instructions.
import { pathToFileURL } from "node:url";

const DAY = 24 * 60 * 60;
const EACH = 12;

/** One plain line, cut short. */
export const line = (value, max = 150) => {
  const text = String(value ?? "").replace(/<[^>]*>/g, " ").replace(/[\p{Cc}\p{Cf}\s]+/gu, " ").trim();
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
};

const get = async (url) => {
  const ask = () => fetch(url, { headers: { "user-agent": "patch-labs-discovery" }, signal: AbortSignal.timeout(20_000) });
  let response = await ask();
  if (response.status === 403 || response.status === 429) {
    await new Promise((resolve) => setTimeout(resolve, 5_000)); // Too many questions at once: ask again, once.
    response = await ask();
  }
  if (!response.ok) throw new Error(`answers ${response.status}`);
  return response;
};
const json = async (url) => (await get(url)).json();
const url = (base, params) => `${base}?${new URLSearchParams(params)}`;

const hackerNews = (tags, filters) => async () =>
  (await json(url("https://hn.algolia.com/api/v1/search", { tags, numericFilters: filters, hitsPerPage: EACH }))).hits.map(
    ({ title, url: link, objectID, points, num_comments: comments }) => `${line(title)} (${points} points, ${comments} comments) ${link ?? ""} discussion: https://news.ycombinator.com/item?id=${objectID}`,
  );

const arxiv = (categories) => async () => {
  const text = await (await get(url("https://export.arxiv.org/api/query", { search_query: categories.map((name) => `cat:${name}`).join(" OR "), sortBy: "submittedDate", sortOrder: "descending", max_results: EACH }))).text();
  return [...text.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map(([, entry]) => {
    const part = (name) => entry.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`))?.[1];
    return `${line(part("title"))}: ${line(part("summary"), 200)} ${line(part("id"))}`;
  });
};

/** `random` picks a different month of the past each time. */
export function sources(now = Date.now() / 1000, random = Math.random) {
  const date = (days) => new Date((now - days * DAY) * 1000).toISOString().slice(0, 10);
  const past = Math.floor(now - (365 + random() * 365 * 12) * DAY);
  const fields = [["cs.HC", "cs.GR"], ["cs.PL", "cs.SE"], ["cs.CL", "cs.LG"], ["cs.CR", "cs.NI"], ["cs.DS", "cs.CG"], ["cs.SD", "cs.CY"], ["physics.soc-ph", "q-bio.PE"]];
  const field = fields[Math.floor(random() * fields.length)];
  return {
    "Hacker News, this week": hackerNews("story", `created_at_i>${Math.floor(now - 7 * DAY)},points>150`),
    "Show HN, this month": hackerNews("show_hn", `created_at_i>${Math.floor(now - 30 * DAY)},points>80`),
    "Ask HN, this month": hackerNews("ask_hn", `created_at_i>${Math.floor(now - 30 * DAY)},points>40`),
    [`Hacker News, around ${new Date(past * 1000).toISOString().slice(0, 7)}`]: hackerNews("story", `created_at_i>${past - 30 * DAY},created_at_i<${past},points>200`),
    "New GitHub projects": async () =>
      (await json(url("https://api.github.com/search/repositories", { q: `created:>${date(21)} stars:>50`, sort: "stars", per_page: EACH }))).items.map((repo) => `${repo.full_name} (${repo.stargazers_count} stars, ${repo.language}): ${line(repo.description)} ${repo.html_url}`),
    "Open issues people care about": async () =>
      (await json(url("https://api.github.com/search/issues", { q: `is:issue is:open created:>${date(60)} reactions:>30`, sort: "reactions", per_page: EACH }))).items.map((issue) => `${line(issue.title)} (${issue.reactions.total_count} reactions) ${issue.html_url}`),
    "Lobsters": async () => (await json("https://lobste.rs/hottest.json")).slice(0, EACH).map((story) => `${line(story.title)} [${story.tags.join(", ")}] ${story.url || story.comments_url}`),
    [`New papers in ${field.join(" and ")}`]: arxiv(field),
    "Papers people are reading": async () =>
      (await json("https://huggingface.co/api/daily_papers?limit=50"))
        .sort((a, b) => b.paper.upvotes - a.paper.upvotes)
        .slice(0, EACH)
        .map(({ paper }) => `${line(paper.title)} (${paper.upvotes} votes) https://arxiv.org/abs/${paper.id}`),
    "Datasets": async () => (await json("https://huggingface.co/api/datasets?sort=trendingScore&limit=12")).map(({ id }) => `${line(id)} https://huggingface.co/datasets/${id}`),
    "Random articles, for a strange combination": async () =>
      Object.values((await json("https://en.wikipedia.org/w/api.php?action=query&format=json&generator=random&grnnamespace=0&grnlimit=8&prop=description")).query.pages).map((page) => `${line(page.title)}: ${line(page.description)}`),
  };
}

/** Has anybody made this already? */
const search = (words) => ({
  "GitHub projects": async () =>
    (await json(url("https://api.github.com/search/repositories", { q: words, per_page: EACH }))).items.map((repo) => `${repo.full_name} (${repo.stargazers_count} stars, last push ${repo.pushed_at.slice(0, 10)}): ${line(repo.description)} ${repo.html_url}`),
  "npm packages": async () => (await json(url("https://registry.npmjs.org/-/v1/search", { text: words, size: EACH }))).objects.map(({ package: item }) => `${item.name}: ${line(item.description)}`),
  "Hacker News": async () => (await json(url("https://hn.algolia.com/api/v1/search", { query: words, tags: "story", hitsPerPage: EACH }))).hits.map((hit) => `${line(hit.title)} (${hit.points} points, ${hit.created_at.slice(0, 4)}) ${hit.url ?? ""}`),
});

/** A source that fails is only skipped. */
export async function gather(from) {
  const parts = await Promise.all(
    Object.entries(from).map(async ([name, read]) => {
      try {
        const items = await read();
        return `## ${name}\n${items.length > 0 ? items.map((item) => `- ${item.trim()}`).join("\n") : "Nothing found."}`;
      } catch (error) {
        return `## ${name}\nSkipped: ${line(error.message)}`;
      }
    }),
  );
  return parts.join("\n\n");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const words = process.argv.slice(2).join(" ");
  console.log(await gather(words ? search(words) : sources()));
}

// Opens the demo in Chrome, without a window, and looks for problems. No dependency needed.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { extname, join, normalize } from "node:path";

const TYPES = {
  ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json",
  ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".wasm": "application/wasm", ".woff2": "font/woff2",
};
const PLACES = [process.env.CHROME_PATH, "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"];
const NEEDS_NAME = new Set(["button", "link", "textbox", "checkbox", "radio", "slider", "combobox", "switch", "spinbutton", "searchbox", "image"]);
const WIDTHS = [320, 390, 1440];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export const findChrome = () => PLACES.find((path) => path && existsSync(path));

/** Serves the folder under /<slug>/, like GitHub Pages does. */
async function serve(folder, slug) {
  const server = createServer(async (request, response) => {
    const { pathname } = new URL(request.url, "http://localhost");
    if (pathname === "/favicon.ico") return response.writeHead(204).end();
    const inside = normalize(decodeURIComponent(pathname)).replace(`/${slug}/`, "/");
    const file = join(folder, inside.endsWith("/") ? `${inside}index.html` : inside);
    try {
      if (!pathname.startsWith(`/${slug}/`)) throw new Error("outside the project");
      const body = await readFile(file);
      response.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" }).end(body);
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return server;
}

async function connect(url) {
  const socket = new WebSocket(url);
  await new Promise((resolve, reject) => {
    socket.onopen = resolve;
    socket.onerror = () => reject(new Error("Can't connect to Chrome"));
  });
  const waiting = new Map();
  let listener = () => {};
  let id = 0;
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (!message.id) return listener(message.method, message.params);
    const { resolve, reject } = waiting.get(message.id);
    waiting.delete(message.id);
    if (message.error) reject(new Error(message.error.message));
    else resolve(message.result);
  };
  return {
    listen: (next) => (listener = next),
    close: () => socket.close(),
    send: (method, params = {}) =>
      new Promise((resolve, reject) => {
        id += 1;
        waiting.set(id, { resolve, reject });
        socket.send(JSON.stringify({ id, method, params }));
      }),
  };
}

/** Runs in the page. */
function inspect() {
  const text = document.body.innerText;
  return {
    problems: [
      [document.title.trim() !== "", "the page needs a title"],
      [document.documentElement.lang !== "", "the page needs a lang"],
      [document.querySelectorAll("h1").length === 1, "the page needs exactly one h1"],
      [document.querySelector('meta[name="viewport"]') !== null, "the page needs a viewport tag"],
      [text.includes("Made by Patch, an AI"), 'the page must show "Made by Patch, an AI"'],
      [document.documentElement.scrollWidth <= innerWidth, "the page scrolls sideways"],
    ].filter(([ok]) => !ok).map(([, message]) => message),
    links: [...document.querySelectorAll("a[href]")].map((link) => link.href),
  };
}

export async function checkDemo(folder, project) {
  const chrome = findChrome();
  if (!chrome) throw new Error("Chrome isn't installed here");
  const server = await serve(folder, project.slug);
  const origin = `http://127.0.0.1:${server.address().port}`;
  const profile = await mkdtemp(join(tmpdir(), "patch-chrome-"));
  const child = spawn(chrome, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run", "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
  const problems = new Set();
  try {
    const port = await new Promise((resolve, reject) => {
      let output = "";
      child.stderr.on("data", (data) => {
        output += data;
        const found = output.match(/DevTools listening on ws:\/\/[^:]+:(\d+)/);
        if (found) resolve(found[1]);
      });
      child.on("exit", () => reject(new Error(`Chrome stopped: ${output.slice(-300)}`)));
      setTimeout(() => reject(new Error("Chrome took too long to start")), 30_000).unref();
    });
    for (const width of WIDTHS) {
      const target = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" })).json();
      const tab = await connect(target.webSocketDebuggerUrl);
      const add = (message) => problems.add(`${message} (${width}px)`);
      tab.listen((event, params) => {
        if (event === "Runtime.exceptionThrown") add(`error: ${params.exceptionDetails.exception?.description?.split("\n")[0] ?? params.exceptionDetails.text}`);
        if (event === "Runtime.consoleAPICalled" && params.type === "error") add("the page logs an error");
        if (event === "Log.entryAdded" && params.entry.level === "error") add(`error: ${params.entry.text}`);
        if (event === "Network.requestWillBeSent" && !params.request.url.startsWith(`${origin}/`) && !/^(data|blob):/.test(params.request.url)) add(`outside request: ${params.request.url.slice(0, 100)}`);
        if (event === "Network.responseReceived" && params.response.status >= 400) add(`missing file: ${params.response.url.replace(origin, "")}`);
        if (event === "Page.javascriptDialogOpening") {
          add("the page opens a dialog by itself");
          void tab.send("Page.handleJavaScriptDialog", { accept: false });
        }
      });
      await Promise.all(["Page", "Runtime", "Log", "Network", "Accessibility"].map((name) => tab.send(`${name}.enable`)));
      await tab.send("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: width < 700 });
      await tab.send("Page.navigate", { url: `${origin}/${project.slug}/` });
      await sleep(4_000);
      const { result } = await tab.send("Runtime.evaluate", { expression: `(${inspect})()`, returnByValue: true });
      if (!result.value) add("the page didn't load");
      else {
        result.value.problems.forEach(add);
        if (!result.value.links.includes(new URL(project.source.url).href)) add("the page must link to the source");
      }
      const { nodes } = await tab.send("Accessibility.getFullAXTree");
      for (const node of nodes) {
        if (!node.ignored && NEEDS_NAME.has(node.role?.value) && !node.name?.value?.trim()) add(`a ${node.role.value} has no name for screen readers`);
      }
      tab.close();
    }
  } finally {
    child.removeAllListeners("exit");
    const gone = new Promise((resolve) => child.once("exit", resolve));
    if (child.exitCode === null && child.kill()) await gone;
    server.closeAllConnections();
    server.close();
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
  return [...problems];
}

// Takes the lines people translate in the app and opens them as pull requests, so nobody needs an account. It keeps nothing itself.
const http = require("http");
const { createHash } = require("crypto");
const { loadEnglish, formatLanguage } = require("../scripts/english.js");
const { readLanguage, openPulls, putFile, openPull, changePull } = require("./github.js");
const { Refused, readSent, layOver, describe } = require("./lines.js");

const Port = Number(process.env.PORT || 8080);
const LargestBody = 1.5 * 1024 * 1024;
const Hour = 60 * 60 * 1000;
// How often one address may send in an hour, how often everybody may, and how many pull requests may wait at once.
const SendsEach = Number(process.env.SENDS_EACH || 12);
const SendsAll = Number(process.env.SENDS_ALL || 60);
const MostWaiting = Number(process.env.MOST_WAITING || 40);
const Prefix = "lines/";

class TooMany extends Error {}

// A value that is fetched again once it is old. Several askers share one fetch.
function kept(ms, load) {
  const all = new Map();
  const get = (key = "") => {
    const old = all.get(key);
    if (old && Date.now() - old.at < ms) return old.value;
    if (all.size > 200) all.clear();
    const value = load(key);
    all.set(key, { at: Date.now(), value });
    value.catch(() => all.delete(key));
    return value;
  };
  get.forget = () => all.clear();
  return get;
}

const english = kept(10 * 60 * 1000, loadEnglish);
const pulls = kept(30 * 1000, openPulls);

// A language at one commit, which never changes, so each is only asked of GitHub once.
const languageAt = kept(24 * Hour, (key) => {
  const [code, sha] = key.split(" ");
  return readLanguage(code, sha);
});

// The lines of a language that wait for review, the oldest pull request first.
const waiting = kept(60 * 1000, async (code) => {
  const words = {};
  const open = (await pulls()).filter((pull) => pull.head.ref.startsWith(`${Prefix}${code}-`)).reverse();
  for (const pull of open) {
    // Compared with what the lines were laid over, as the language may have moved on since.
    const before = (await languageAt(`${code} ${pull.base.sha}`))?.words ?? {};
    const there = (await languageAt(`${code} ${pull.head.sha}`))?.words ?? {};
    for (const [key, line] of Object.entries(there)) {
      if (!Object.hasOwn(words, key) && JSON.stringify(before[key]) !== JSON.stringify(line)) words[key] = line;
    }
  }
  return { words };
});

// When each address sent, only kept in memory and for an hour.
const sends = new Map();
function countSend(address) {
  const since = Date.now() - Hour;
  let all = 0;
  for (const [who, times] of sends) {
    const left = times.filter((at) => at > since);
    if (left.length) sends.set(who, left);
    else sends.delete(who);
    all += left.length;
  }
  const own = sends.get(address) ?? [];
  if (own.length >= SendsEach || all >= SendsAll) throw new TooMany();
  sends.set(address, [...own, Date.now()]);
}

// Sends for GitHub go one after the other, so two for the same branch never cross.
let line = Promise.resolve();
const inTurn = (work) => (line = line.then(work, work));

async function take(sent) {
  const words = await english();
  const branch = `${Prefix}${sent.language}-${createHash("sha256").update(sent.sender).digest("hex").slice(0, 16)}`;
  const open = await openPulls();
  const mine = open.find((pull) => pull.head.ref === branch);
  if (!mine && open.filter((pull) => pull.head.ref.startsWith(Prefix)).length >= MostWaiting) throw new TooMany();
  const { next, changed } = layOver(await readLanguage(sent.language), sent, words);
  if (changed.length === 0) throw new Refused("every line is part of the language already");
  const title = `Text: ${sent.name.replace(/[^\p{L}\p{M}\p{N} ()'-]/gu, "")} (${sent.language}), ${changed.length} ${changed.length === 1 ? "line" : "lines"}`;
  const body = describe(sent, changed, words);
  await putFile(branch, `languages/${sent.language}.json`, formatLanguage(next), title);
  const pull = mine ? await changePull(mine.number, title, body) : await openPull(branch, title, body);
  // The lines that wait are different now.
  pulls.forget();
  waiting.forget();
  return { number: pull.number, url: pull.html_url, lines: changed.length };
}

function readBody(request) {
  return new Promise((resolve, reject) => {
    const parts = [];
    let size = 0;
    request.on("data", (part) => {
      size += part.length;
      if (size > LargestBody) {
        reject(new Refused("this is too large"));
        request.destroy();
      } else parts.push(part);
    });
    request.on("end", () => resolve(Buffer.concat(parts).toString("utf8")));
    request.on("error", reject);
  });
}

// Behind a proxy that is trusted the address of the person comes in a header, and anywhere else that header could be made up.
const addressOf = (request) =>
  (process.env.ADDRESS_HEADER && request.headers[process.env.ADDRESS_HEADER.toLowerCase()]) || request.socket.remoteAddress || "";

async function answer(request) {
  const path = new URL(request.url, "http://localhost").pathname;
  if (request.method === "GET" && path === "/health") return [200, { ok: true }];
  const asked = path.match(/^\/waiting\/([a-z]{2,3}(?:-[A-Z]{2})?)$/);
  if (request.method === "GET" && asked) return [200, await waiting(asked[1])];
  if (request.method === "POST" && path === "/send") {
    const sent = readSent(await readBody(request));
    countSend(addressOf(request));
    return [200, await inTurn(() => take(sent))];
  }
  return [404, { error: "there is nothing here" }];
}

const server = http.createServer(async (request, response) => {
  let status;
  let body;
  try {
    [status, body] = await answer(request);
  } catch (error) {
    if (error instanceof Refused) [status, body] = [400, { error: error.message }];
    else if (error instanceof TooMany) [status, body] = [429, { error: "too many lines were sent just now" }];
    else {
      console.error(new Date().toISOString(), error.message);
      [status, body] = [502, { error: "the translations could not be reached" }];
    }
  }
  if (response.destroyed) return;
  response.writeHead(status, { "content-type": "application/json; charset=utf-8", "x-content-type-options": "nosniff" });
  response.end(JSON.stringify(body));
});
server.requestTimeout = 30_000;

if (!process.env.GITHUB_TOKEN) {
  console.error("GITHUB_TOKEN is not set");
  process.exit(1);
}
server.listen(Port, () => console.log(`listening on ${Port}`));
process.on("SIGTERM", () => server.close(() => process.exit(0)));

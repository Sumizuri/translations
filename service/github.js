// The few things the service asks of GitHub: reading a language, and putting changed lines on a branch with a pull request.
const Api = process.env.GITHUB_API || "https://api.github.com";
const Repo = process.env.REPO || "Sumizuri/translations";

async function ask(path, { method = "GET", body, raw = false, missing } = {}) {
  const answer = await fetch(`${Api}/repos/${Repo}${path}`, {
    method,
    headers: {
      accept: raw ? "application/vnd.github.raw+json" : "application/vnd.github+json",
      authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
      "x-github-api-version": "2022-11-28",
      "user-agent": "sumizuri-translate",
      ...(body ? { "content-type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(20_000),
  });
  if (answer.status === 404 && missing !== undefined) return missing;
  // The answer of GitHub is only logged, never given to a person who sent lines.
  if (!answer.ok) throw new Error(`${method} ${path.split("?")[0]} answered ${answer.status}`);
  if (answer.status === 204) return null;
  return raw ? answer.text() : answer.json();
}

// A language at a branch, or an empty one that is just being started.
async function readLanguage(code, ref = "main") {
  const text = await ask(`/contents/languages/${code}.json?ref=${encodeURIComponent(ref)}`, { raw: true, missing: null });
  return text === null ? null : JSON.parse(text);
}

const openPulls = () => ask("/pulls?state=open&per_page=100");

// Puts one file on top of the newest main as the only change of a branch. A branch from before is moved, so sending again never piles up.
async function putFile(branch, file, text, message) {
  const main = await ask("/git/ref/heads/main");
  const base = await ask(`/git/commits/${main.object.sha}`);
  const blob = await ask("/git/blobs", { method: "POST", body: { content: text, encoding: "utf-8" } });
  const tree = await ask("/git/trees", {
    method: "POST",
    body: { base_tree: base.tree.sha, tree: [{ path: file, mode: "100644", type: "blob", sha: blob.sha }] },
  });
  const commit = await ask("/git/commits", { method: "POST", body: { message, tree: tree.sha, parents: [main.object.sha] } });
  const there = await ask(`/git/ref/heads/${branch}`, { missing: null });
  if (there) await ask(`/git/refs/heads/${branch}`, { method: "PATCH", body: { sha: commit.sha, force: true } });
  else await ask("/git/refs", { method: "POST", body: { ref: `refs/heads/${branch}`, sha: commit.sha } });
}

const openPull = (branch, title, body) => ask("/pulls", { method: "POST", body: { title, body, head: branch, base: "main" } });
const changePull = (number, title, body) => ask(`/pulls/${number}`, { method: "PATCH", body: { title, body } });

module.exports = { readLanguage, openPulls, putFile, openPull, changePull };

// The few things asked of GitHub: reading a language, and putting changed lines on a branch with a pull request.
const Api = process.env.GITHUB_API_URL || "https://api.github.com";
const Repo = process.env.GITHUB_REPOSITORY || "Sumizuri/translations";

async function ask(path, { method = "GET", body, raw = false, missing } = {}) {
  const answer = await fetch(`${Api}/repos/${Repo}${path}`, {
    method,
    headers: {
      accept: raw ? "application/vnd.github.raw+json" : "application/vnd.github+json",
      authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
      "x-github-api-version": "2022-11-28",
      "user-agent": "sumizuri-translations",
      ...(body ? { "content-type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(20_000),
  });
  if (answer.status === 404 && missing !== undefined) return missing;
  if (!answer.ok) throw new Error(`${method} ${path.split("?")[0]} answered ${answer.status}: ${(await answer.text()).slice(0, 300)}`);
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
async function putFile(branch, file, text, message, author) {
  const main = await ask("/git/ref/heads/main");
  const base = await ask(`/git/commits/${main.object.sha}`);
  const blob = await ask("/git/blobs", { method: "POST", body: { content: text, encoding: "utf-8" } });
  const tree = await ask("/git/trees", {
    method: "POST",
    body: { base_tree: base.tree.sha, tree: [{ path: file, mode: "100644", type: "blob", sha: blob.sha }] },
  });
  const commit = await ask("/git/commits", { method: "POST", body: { message, tree: tree.sha, parents: [main.object.sha], author } });
  const there = await ask(`/git/ref/heads/${branch}`, { missing: null });
  if (there) await ask(`/git/refs/heads/${branch}`, { method: "PATCH", body: { sha: commit.sha, force: true } });
  else await ask("/git/refs", { method: "POST", body: { ref: `refs/heads/${branch}`, sha: commit.sha } });
}

const openPull = (branch, title, body) => ask("/pulls", { method: "POST", body: { title, body, head: branch, base: "main" } });
const changePull = (number, title, body) => ask(`/pulls/${number}`, { method: "PATCH", body: { title, body } });

const comment = (issue, body) => ask(`/issues/${issue}/comments`, { method: "POST", body: { body } });
const comments = (issue) => ask(`/issues/${issue}/comments?per_page=100`);
const changeComment = (id, body) => ask(`/issues/comments/${id}`, { method: "PATCH", body: { body } });

// Where a branch began, and the files it touches since, under their old and new names.
async function changesOf(base, head) {
  const all = await ask(`/compare/${base}...${head}`);
  return { base: all.merge_base_commit.sha, files: all.files.flatMap((file) => [file.filename, file.previous_filename].filter(Boolean)) };
}

const startCheck = (branch) => ask("/actions/workflows/check.yml/dispatches", { method: "POST", body: { ref: branch } });

module.exports = { readLanguage, openPulls, putFile, openPull, changePull, comment, comments, changeComment, changesOf, startCheck };

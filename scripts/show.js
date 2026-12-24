// Puts the changed lines of a pull request next to the English, in one comment that is kept up to date.
const fs = require("fs");
const { loadEnglish } = require("./english.js");
const github = require("./github.js");
const { compare, summary, sections, plain } = require("./lines.js");

const Mark = "<!-- the table of lines -->";

async function read(code, ref) {
  try {
    const language = await github.readLanguage(code, ref);
    if (language === null) return { name: "", words: {} };
    const words = language.words;
    if (!words || typeof words !== "object" || Array.isArray(words)) return null;
    return { name: String(language.name ?? ""), words };
  } catch (error) {
    if (error instanceof SyntaxError) return null;
    throw error;
  }
}

(async () => {
  const { workflow_run: run } = JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH, "utf8"));
  // The run does not say its pull request when that comes from a copy of the repo, so it is found by its newest commit.
  const pull = (await github.openPulls()).find((one) => one.head.sha === run.head_sha);
  // One made from an issue shows its lines in its own text already.
  if (!pull || (pull.user?.login === "github-actions[bot]" && pull.head.ref.startsWith("lines/"))) return;
  // Compared with where the branch began, so lines that main got since then do not look like changes.
  const { base, files } = await github.changesOf(pull.base.sha, pull.head.sha);
  const codes = new Set(files.map((file) => /^languages\/([a-z]{2,3}(?:-[A-Z]{2})?)\.json$/.exec(file)?.[1]).filter(Boolean));
  if (codes.size === 0) return;
  const english = await loadEnglish();
  const room = Math.floor(58_000 / codes.size);
  const parts = [];
  for (const code of codes) {
    const [before, after] = await Promise.all([read(code, base), read(code, pull.head.sha)]);
    if (!before || !after) {
      parts.push(`## ${code}`, "", "This file can not be read, so there is no table.", "");
      continue;
    }
    const changed = compare(before.words, after.words);
    parts.push(`## ${plain(after.name.slice(0, 40)) || "No name"} (${code})`, "", summary(changed));
    if (before.name && before.name !== after.name) parts.push("", `The name of the language changes from ${plain(before.name.slice(0, 40))}.`);
    parts.push(...sections(changed, english, room), "");
  }
  const body = [Mark, ...parts].join("\n");
  const mine = (await github.comments(pull.number)).find((one) => one.user?.login === "github-actions[bot]" && one.body?.startsWith(Mark));
  if (mine) await github.changeComment(mine.id, body);
  else await github.comment(pull.number, body);
  console.log(`#${pull.number}: ${[...codes].join(", ")}`);
})();

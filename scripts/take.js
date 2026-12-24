// Takes the lines of an issue, lays them over the language as it is now, and opens a pull request with them.
const fs = require("fs");
const { loadEnglish, formatLanguage } = require("./english.js");
const github = require("./github.js");
const { Refused, readIssue, readSent, layOver, describe } = require("./lines.js");

const LargestFile = 3 * 1024 * 1024;

// A file somebody dropped into the issue. Only files GitHub itself keeps are read.
async function fetchFile(url) {
  const answer = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  if (!answer.ok) throw new Refused("the file could not be read");
  const text = await answer.text();
  if (text.length > LargestFile) throw new Refused("the file is too large");
  return text;
}

async function take(issue) {
  const given = readIssue(issue.body);
  const sent = readSent(given.file ? await fetchFile(given.file) : given.text);
  const english = await loadEnglish();
  // One branch for each person and language, so sending again changes the same pull request.
  const branch = `lines/${sent.language}-${issue.user.id}`;
  const mine = (await github.openPulls()).find((pull) => pull.head.ref === branch);
  const { next, changed } = layOver(await github.readLanguage(sent.language), sent, english);
  if (changed.length === 0) throw new Refused("every line is part of the language already");
  const name = sent.name.replace(/[^\p{L}\p{M}\p{N} ()'-]/gu, "");
  const title = `Text: ${name} (${sent.language}), ${changed.length} ${changed.length === 1 ? "line" : "lines"}`;
  const issues = new Set([...(mine?.body ?? "").matchAll(/Closes #(\d+)/g)].map((found) => Number(found[1])).concat(issue.number));
  const body = describe({ by: issue.user.login, note: given.note, issues: [...issues] }, changed, english);
  await github.putFile(branch, `languages/${sent.language}.json`, formatLanguage(next), title, {
    name: issue.user.login,
    email: `${issue.user.id}+${issue.user.login}@users.noreply.github.com`,
  });
  const pull = mine ? await github.changePull(mine.number, title, body) : await github.openPull(branch, title, body);
  // A pull request made by a workflow starts no checks of its own.
  await github.startCheck(branch);
  return { number: pull.number, count: changed.length };
}

(async () => {
  const { issue } = JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH, "utf8"));
  try {
    const { number, count } = await take(issue);
    await github.comment(issue.number, `Thank you! Your ${count === 1 ? "line is" : `${count} lines are`} in #${number} now. This closes by itself once they are accepted.`);
    console.log(`#${issue.number} went into #${number}`);
  } catch (error) {
    if (error instanceof Refused) {
      await github.comment(issue.number, `These lines could not be taken: ${error.message}. You can edit the text above, and it is tried again.`);
      console.log(`#${issue.number} was refused: ${error.message}`);
      return;
    }
    await github.comment(issue.number, "Something went wrong here, and it is not your fault. Your lines are safe in this issue, and somebody will look at it.").catch(() => {});
    throw error;
  }
})();

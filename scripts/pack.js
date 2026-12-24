// Makes the files of a release: the language files as they are, and a list with the size and the hash of each. Given the list of the release before, it also writes notes on what changed, and none when nothing did.
const fs = require("fs");
const path = require("path");
const { createHash } = require("crypto");
const { execFileSync } = require("child_process");

const root = path.join(__dirname, "..");
const out = path.join(root, "release");
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

// When a file last changed, from the history of the repo.
function changedAt(file) {
  try {
    const seconds = execFileSync("git", ["log", "-1", "--format=%ct", "--", `languages/${file}`], { cwd: root }).toString().trim();
    return seconds ? Number(seconds) * 1000 : Date.now();
  } catch {
    return Date.now();
  }
}

const languages = fs
  .readdirSync(path.join(root, "languages"))
  .filter((name) => name.endsWith(".json"))
  .map((file) => {
    const bytes = fs.readFileSync(path.join(root, "languages", file));
    fs.writeFileSync(path.join(out, file), bytes);
    const whole = JSON.parse(bytes);
    return {
      code: whole.language,
      name: whole.name,
      lines: Object.keys(whole.words).length,
      hash: createHash("sha256").update(bytes).digest("hex"),
      updated: changedAt(file),
    };
  });
fs.writeFileSync(path.join(out, "index.json"), JSON.stringify({ languages }, null, 2) + "\n");

let before = [];
try {
  before = JSON.parse(fs.readFileSync(process.argv[2], "utf8")).languages;
} catch {
  // The first release has none before it.
}
const notes = languages.flatMap((now) => {
  const old = before.find((one) => one.code === now.code);
  if (!old) return [`- ${now.name} (${now.code}) is new, with ${now.lines} lines`];
  if (old.hash === now.hash) return [];
  const more = now.lines - old.lines;
  return [`- ${now.name} (${now.code}) was updated${more > 0 ? `, ${more} more lines` : ""}`];
});
notes.push(...before.filter((old) => !languages.some((now) => now.code === old.code)).map((old) => `- ${old.name} (${old.code}) was removed`));
fs.writeFileSync(path.join(root, "notes.md"), notes.length ? notes.join("\n") + "\n" : "");
console.log(notes.length ? notes.join("\n") : "nothing changed");

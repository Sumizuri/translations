// What a person sent, checked and laid over the language as it is now.
const { inflateSync } = require("node:zlib");
const { Forms, faultOf, fingerprint, isCode } = require("./english.js");

const MostLines = 6000;
const LargestText = 3 * 1024 * 1024;

class Refused extends Error {}

const oneLine = (text, most) => String(text ?? "").replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]+/g, " ").trim().slice(0, most);

// Text of a stranger that goes into a pull request. It may not call people, link anywhere or change how the page looks.
const plain = (text) => text.replace(/[\\`*_{}\[\]()<>#+!|~@:]/g, (mark) => `&#${mark.charCodeAt(0)};`);

// The app packs lines so that more of them fit. A person may paste only one part of them into an issue.
function unpack(packed) {
  if (packed.length > 1) throw new Refused("there is more than one part in it, and every part needs an issue of its own");
  try {
    return inflateSync(Buffer.from(packed[0].slice(4), "base64url"), { maxOutputLength: LargestText }).toString("utf8");
  } catch {
    throw new Refused("the text is not whole. Copy it again in the app");
  }
}

// The two fields of the issue: the lines, as text, packed or as a file dropped there, and a note.
function readIssue(body) {
  const [, lines, note = ""] = /### Lines\s*\n([\s\S]*?)(?:\n### Note\s*\n([\s\S]*))?$/.exec((body ?? "").replace(/\r\n/g, "\n")) ?? [];
  if (!lines) throw new Refused("there are no lines");
  const file = /https:\/\/github\.com\/user-attachments\/files\/\d+\/[\w.%-]+\.json/.exec(lines)?.[0];
  const packed = lines.match(/SZ1\.[\w-]+/g);
  const text = packed ? unpack(packed) : lines.slice(lines.indexOf("{"), lines.lastIndexOf("}") + 1);
  return { file: text ? null : file, text, note: note.trim() === "_No response_" ? "" : oneLine(note, 500) };
}

function readSent(text) {
  let sent;
  try {
    sent = JSON.parse(text);
  } catch {
    throw new Refused("the text is not whole, or not from the app");
  }
  if (!sent || typeof sent !== "object") throw new Refused("this is not a file of lines");
  if (typeof sent.language !== "string" || !isCode(sent.language) || sent.language === "en") throw new Refused("this language is not known");
  if (!sent.words || typeof sent.words !== "object" || Array.isArray(sent.words)) throw new Refused("there are no lines");
  const count = Object.keys(sent.words).length;
  if (count === 0) throw new Refused("there are no lines");
  if (count > MostLines) throw new Refused("there are too many lines");
  return {
    language: sent.language,
    name: oneLine(sent.name, 40) || sent.language,
    words: sent.words,
    from: sent.from && typeof sent.from === "object" ? sent.from : {},
    // A file of missing lines has them in English until somebody writes over them.
    unwritten: sent.unwritten === true,
  };
}

// A counted line with its forms always in the same order.
const inOrder = (line) =>
  typeof line !== "object" || line === null ? line : Object.fromEntries(Forms.filter((form) => form in line).map((form) => [form, line[form]]));

// Lays the lines over the language. Lines the app no longer has are left out, and a wrong one stops the whole.
function layOver(now, sent, english) {
  const next = {
    language: sent.language,
    name: now?.name ?? sent.name,
    words: { ...(now?.words ?? {}) },
    from: { ...(now?.from ?? {}) },
  };
  const changed = [];
  for (const [key, given] of Object.entries(sent.words)) {
    if (!Object.hasOwn(english, key)) continue;
    if (sent.unwritten && JSON.stringify(given) === JSON.stringify(english[key])) continue;
    const wrong = faultOf(english[key], given);
    if (wrong) throw new Refused(`the line ${plain(key)} ${wrong}`);
    const line = inOrder(given);
    const mark = /^[0-9a-f]{8}$/.test(sent.from[key]) ? sent.from[key] : fingerprint(english[key]);
    const before = Object.hasOwn(next.words, key) ? next.words[key] : null;
    if (JSON.stringify(before) === JSON.stringify(line) && next.from[key] === mark) continue;
    changed.push({ key, before, after: line });
    next.words[key] = line;
    next.from[key] = mark;
  }
  return { next, changed };
}

// The lines that differ between two versions of a language. A line that is new has nothing before, a removed one nothing after.
function compare(before, after) {
  const at = (words, key) => (Object.hasOwn(words, key) ? words[key] : null);
  const same = (one, other) => JSON.stringify(one && inOrder(one)) === JSON.stringify(other && inOrder(other));
  return [...new Set([...Object.keys(before), ...Object.keys(after)])].sort()
    .map((key) => ({ key, before: at(before, key), after: at(after, key) }))
    .filter((line) => !same(line.before, line.after));
}

const short = (line) => {
  if (line === null || line === undefined) return "";
  return plain(oneLine(typeof line === "object" ? Object.values(line).join(" / ") : line, 160));
};

const sorts = (changed) => ({
  removed: changed.filter((line) => line.after === null),
  replaced: changed.filter((line) => line.before !== null && line.after !== null),
  fresh: changed.filter((line) => line.before === null && line.after !== null),
});

function summary(changed) {
  const { removed, replaced, fresh } = sorts(changed);
  return `${fresh.length} new, ${replaced.length} replaced, ${removed.length} removed.`;
}

// The lines side by side for the reviewer, as many as there is room for. Removed and replaced ones come first, as only they can make a language worse.
function sections(changed, english, room) {
  const { removed, replaced, fresh } = sorts(changed);
  const page = [];
  const add = (title, lines, columns, cells) => {
    if (lines.length === 0) return;
    page.push("", `### ${title}`, "", `| Line | English | ${columns.join(" | ")} |`, `| --- | --- |${" --- |".repeat(columns.length)}`);
    let shown = 0;
    for (const line of lines) {
      const source = Object.hasOwn(english, line.key) ? short(english[line.key]) : "Not in the app";
      const row = `| ${plain(oneLine(line.key, 80))} | ${source} | ${cells(line).map(short).join(" | ")} |`;
      if (row.length + 1 > room) break;
      room -= row.length + 1;
      page.push(row);
      shown++;
    }
    if (shown < lines.length) page.push("", `And ${lines.length - shown} more in the files.`);
  };
  add("Removed", removed, ["Before"], (line) => [line.before]);
  add("Replaced, look at these closely", replaced, ["Before", "After"], (line) => [line.before, line.after]);
  add("New", fresh, ["New"], (line) => [line.after]);
  return page;
}

// The page of a pull request made from an issue: who, what they say, and the lines.
function describe(sent, changed, english) {
  return [
    `Lines from @${sent.by}. ${sent.issues.map((number) => `Closes #${number}`).join(", ")}`,
    summary(changed),
    ...(sent.note ? ["", `Note: ${plain(sent.note)}`] : []),
    ...sections(changed, english, 58_000),
  ].join("\n");
}

module.exports = { Refused, plain, readIssue, readSent, layOver, compare, summary, sections, describe };

// Checks every language file: its shape, its name, and each line against the English. Lines whose English is gone or changed are only counted, as the app may move on before a translation does.
const fs = require("fs");
const path = require("path");
const { loadEnglish, faultOf, fingerprint, isCode, formatLanguage } = require("./english.js");

const folder = path.join(__dirname, "..", "languages");

(async () => {
  const english = await loadEnglish();
  const total = Object.keys(english).length;
  let faults = 0;
  const fault = (file, text) => {
    faults++;
    console.log(`::error file=languages/${file}::${text}`);
  };
  for (const file of fs.readdirSync(folder).filter((name) => name.endsWith(".json"))) {
    const text = fs.readFileSync(path.join(folder, file), "utf8");
    let whole;
    try {
      whole = JSON.parse(text);
    } catch (error) {
      fault(file, `is not JSON: ${error.message}`);
      continue;
    }
    if (!isCode(whole.language) || file !== `${whole.language}.json`) fault(file, "has a name that is not its language");
    if (typeof whole.name !== "string" || !whole.name.trim() || whole.name.length > 40) fault(file, "has no good name of its own");
    if (typeof whole.words !== "object" || typeof whole.from !== "object") {
      fault(file, "misses its words");
      continue;
    }
    let gone = 0;
    let changed = 0;
    for (const [key, line] of Object.entries(whole.words)) {
      if (!(key in english)) {
        gone++;
        continue;
      }
      // A line made from an older English may miss a value the new one has. The app then shows its own words, so it is not an error.
      if (whole.from[key] && whole.from[key] !== fingerprint(english[key])) {
        changed++;
        continue;
      }
      const wrong = faultOf(english[key], line);
      if (wrong) fault(file, `${key} ${wrong}`);
    }
    if (formatLanguage(whole) !== text.replace(/\r\n/g, "\n")) fault(file, "is not in order, run node scripts/tidy.js");
    const lines = Object.keys(whole.words).length - gone;
    console.log(`${file}: ${lines} of ${total} lines, ${changed} with newer English, ${gone} no longer used`);
  }
  if (faults) process.exitCode = 1;
})();

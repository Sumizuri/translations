// Reads the English words of the app, which every translation is made from, out of the Android style file the app keeps them in.
const EnglishUrl = process.env.ENGLISH_URL ||
  "https://raw.githubusercontent.com/Sumizuri/sumizuri/main/app/shared/src/commonMain/composeResources/values/strings.xml";

const Forms = ["zero", "one", "two", "few", "many", "other"];

const Named = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

function unescape(text) {
  return text
    .replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (whole, name) => {
      if (name[0] !== "#") return Named[name] ?? whole;
      return String.fromCodePoint(/^#x/i.test(name) ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10));
    })
    .replace(/\\(u[0-9a-fA-F]{4}|.)/g, (whole, mark) => {
      if (mark[0] === "u" && mark.length === 5) return String.fromCharCode(parseInt(mark.slice(1), 16));
      return { n: "\n", t: "\t" }[mark] ?? (mark === "\\" ? "\\" : whole);
    });
}

function readStrings(xml) {
  const words = {};
  const clean = xml.replace(/<!--[\s\S]*?-->/g, "");
  for (const [, key, text] of clean.matchAll(/<string name="([^"]+)"[^>]*>([\s\S]*?)<\/string>/g)) words[key] = unescape(text);
  for (const [, key, inner] of clean.matchAll(/<plurals name="([^"]+)"[^>]*>([\s\S]*?)<\/plurals>/g)) {
    const forms = {};
    for (const [, form, text] of inner.matchAll(/<item quantity="(\w+)"[^>]*>([\s\S]*?)<\/item>/g)) forms[form] = unescape(text);
    words[key] = forms;
  }
  return words;
}

async function loadEnglish() {
  const answer = await fetch(EnglishUrl);
  if (!answer.ok) throw new Error(`the English words answered ${answer.status}`);
  return readStrings(await answer.text());
}

const textsOf = (phrase) => (typeof phrase === "string" ? [phrase] : Forms.filter((form) => form in phrase).map((form) => phrase[form]));
const placesOf = (text) => new Set(text.match(/%\d+\$[ds]/g) ?? []);

// What is wrong with a translated line, or null. The app checks the same before it sends.
function faultOf(english, line) {
  const counted = typeof english !== "string";
  if (typeof line === "string" ? counted : !counted || line === null || typeof line !== "object" || Array.isArray(line)) {
    return "has the wrong shape";
  }
  if (counted) {
    if (Object.keys(line).some((form) => !Forms.includes(form))) return "has a form that is not known";
    if (typeof line.other !== "string" || !line.other.trim()) return "misses its main form";
  }
  const texts = textsOf(line);
  if (texts.some((text) => typeof text !== "string" || !text.trim())) return "is empty";
  const wanted = new Set(textsOf(english).flatMap((text) => [...placesOf(text)]));
  const longest = Math.max(...textsOf(english).map((text) => text.length));
  for (const text of texts) {
    const places = placesOf(text);
    if ([...places].some((place) => !wanted.has(place))) return "has a value the English does not have";
    if (!counted && [...wanted].some((place) => !places.has(place))) return "misses a value of the English";
    if (text.length > longest * 5 + 80) return "is much longer than the English";
    if (text.includes("://") && !textsOf(english).some((one) => one.includes("://"))) return "has a link";
    if (/[\u0000-\u0008\u000b-\u001f\u202a-\u202e\u2066-\u2069]/.test(text)) return "has a hidden character";
  }
  if (counted && [...wanted].some((place) => !placesOf(line.other).has(place))) return "misses a value of the English";
  return null;
}

// The mark of an English line, the same one the app makes.
function fingerprint(phrase) {
  const whole = typeof phrase === "string" ? phrase : Forms.filter((form) => form in phrase).map((form) => `${form}=${phrase[form]}`).join("\n");
  let hash = 0x811c9dc5;
  for (const byte of Buffer.from(whole, "utf8")) hash = Math.imul(hash ^ byte, 0x01000193) >>> 0;
  return hash.toString(16).padStart(8, "0");
}

const isCode = (code) => /^[a-z]{2,3}(-[A-Z]{2})?$/.test(code);

// A language as the text of its file, with the lines in the order of their keys, so two changes seldom touch the same place.
function formatLanguage({ language, name, words, from }) {
  const sorted = (map) => Object.fromEntries(Object.keys(map).sort().map((key) => [key, map[key]]));
  return JSON.stringify({ language, name, words: sorted(words), from: sorted(from) }, null, 2) + "\n";
}

module.exports = { Forms, readStrings, loadEnglish, faultOf, fingerprint, isCode, formatLanguage };

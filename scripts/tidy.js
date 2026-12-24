// Puts the lines of every language file in order.
const fs = require("fs");
const path = require("path");
const { formatLanguage } = require("./english.js");

const folder = path.join(__dirname, "..", "languages");
for (const file of fs.readdirSync(folder).filter((name) => name.endsWith(".json"))) {
  const at = path.join(folder, file);
  fs.writeFileSync(at, formatLanguage(JSON.parse(fs.readFileSync(at, "utf8"))));
}

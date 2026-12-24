# Sumizuri translations

The words of [Sumizuri](https://github.com/Sumizuri/sumizuri) in other languages. After every merge the languages are checked and go out as a new [release](https://github.com/Sumizuri/translations/releases). The app fetches them from the newest one, so a translation reaches people without an app update.

## Translate

The easy way is in the app, from the next version on. Open Settings, Layout, Language, then **Translate the app**. Pick your language, write the lines, try them in the app and press Send. You need a GitHub account for that. Without one, save your lines as a file and share it on our [Discord](https://discord.gg/JZaqv5VFj7).

To work in another program, export the missing lines from the menu of that page. Write over the English in `words`, keep the names on the left as they are, and import the file again. Lines you leave in English are not taken as translations.

You can also edit a file in [`languages`](languages) and open a pull request yourself. Run `node scripts/tidy.js` and `node scripts/check.js` before you do.

## The files

Each language is one file, such as `languages/es.json`.

- `language` is its code and `name` is what the language calls itself.
- `words` holds the lines. A line that counts something has one text for each form the language uses.
- `from` holds a mark of the English each line was made from. When the English changes, the app shows the line as one to check.

Values such as `%1$d` are filled in by the app and have to stay in the line.

## What happens to lines you send

1. The app opens an [issue](https://github.com/Sumizuri/translations/issues/new?template=lines.yml) here with your lines filled in. When there are too many for a link, it copies them for you to paste, in parts if it has to. A saved file can be dropped into the issue too.
2. A workflow checks the lines and opens a pull request with them. If something is wrong, it says so in the issue.
3. Somebody looks at them and accepts them. Nothing reaches the app before that.
4. The newest languages go out as a release by themselves.

Sending again while your pull request is open changes the same one.

Every pull request shows its lines in a table next to the English, also one you made by hand.

## License

The words come from Sumizuri, so this repo has the same license, the [GNU General Public License v3.0](LICENSE).

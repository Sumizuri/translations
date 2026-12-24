# Sumizuri translations

The words of [Sumizuri](https://github.com/Sumizuri/sumizuri) in other languages. After every merge the languages are checked and go out as a new [release](https://github.com/Sumizuri/translations/releases). The app fetches them from the newest one, so a translation reaches people without an app update.

## Translate

The easy way is in the app, from the next version on. Open Settings, Layout, Language, then **Translate the app**. Pick your language, write the lines, try them in the app and press Send. You need no account. Your lines arrive here as a pull request.

You can also edit a file in [`languages`](languages) and open a pull request yourself. Run `node scripts/tidy.js` and `node scripts/check.js` before you do.

## The files

Each language is one file, such as `languages/es.json`.

- `language` is its code and `name` is what the language calls itself.
- `words` holds the lines. A line that counts something has one text for each form the language uses.
- `from` holds a mark of the English each line was made from. When the English changes, the app shows the line as one to check.

Values such as `%1$d` are filled in by the app and have to stay in the line.

## The service

`service` is the small program that takes the lines people send from the app and opens the pull requests. It has no packages to install and stores nothing.

```
docker build -f service/Dockerfile -t sumizuri-translate .
docker run -p 8080:8080 -e GITHUB_TOKEN=... sumizuri-translate
```

| Setting | What it is |
| --- | --- |
| `GITHUB_TOKEN` | A fine grained token for this repo only, with read and write for Contents and Pull requests |
| `REPO` | The repo to open pull requests on, `Sumizuri/translations` if left out |
| `ADDRESS_HEADER` | The header with the address of the person when a proxy is in front, such as `CF-Connecting-IP` |
| `SENDS_EACH`, `SENDS_ALL` | How often one address and everybody may send in an hour, 12 and 60 |
| `MOST_WAITING` | How many pull requests may wait at once, 40 |
| `PORT` | 8080 if left out |

## License

The words come from Sumizuri, so this repo has the same license, the [GNU General Public License v3.0](LICENSE).

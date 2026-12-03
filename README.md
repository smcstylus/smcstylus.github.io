<div align="center">

<img src="assets/icons/favicon.svg" alt="SMCstylus" width="72">

# SMCstylus portfolio

**The personal portfolio of Mihai Calin Simion (SMCstylus): a static web page that lists his public GitHub repositories live, grouped in collections.**

[![GitHub Pages](https://img.shields.io/badge/GitHub%20Pages-static%20site-222222?logo=githubpages&logoColor=white)](#requirements)
[![JavaScript](https://img.shields.io/badge/JavaScript-no%20build%20step-f7df1e?logo=javascript&logoColor=black)](#requirements)
[![Python](https://img.shields.io/badge/Python-3.12-3776ab?logo=python&logoColor=white)](#requirements)
[![License: MIT](https://img.shields.io/badge/License-MIT-2ea44f)](LICENSE)

[What it does](#what-it-does) · [Requirements](#requirements) · [Install](#install) · [Features](#features)

</div>

---

<a href="media/readme/home.png"><img src="media/readme/home.png" alt="The top of the portfolio page with the introduction and the repository counts" width="900"></a>

<sub>The first screen of the page: the introduction, and the counts read from the public repositories.</sub>

## What it does

| | |
|---|---|
| 📚 **Live catalogue** | Reads the public repositories of one GitHub account. A new, updated or removed repository shows on the next visit, with no redeploy. |
| 🗂️ **Collections** | Groups the repositories by rules kept in one JSON file: search terms, explicit assignments and exclusions. |
| ⚡ **One request per visit** | Asks the GitHub API only for the repository list. Releases, README screenshots, languages and commit days come from a prebuilt snapshot. |
| 📈 **Activity** | Shows the busiest weeks and the last seven days of public commits. |

## Requirements

- A browser with `AbortSignal.timeout`: Chrome or Edge 103, Firefox 100, Safari 16, or later. Checked in Chromium.
- GitHub Pages with **GitHub Actions** as the source, for the published site.
- Python 3 with the standard library only, for the catalogue builder. Tested with Python 3.12.

## Install

The site is published at <https://smcstylus.github.io>. To run the same page for another GitHub account:

1. Copy this repository to `<account>.github.io` and set `USER` in `projects.js` to that account.
2. Replace the texts in `index.html` and the artwork in `assets/art/`; they describe the author of this site.
3. In the repository settings, open **Pages** and choose **GitHub Actions** as the source.
4. Push to `main`. The **Catalogue** workflow builds `data/catalog.json` and deploys the site.

To preview it on your own computer:

```bash
GITHUB_TOKEN=<a GitHub token> python3 tools/build_catalog.py   # optional, builds data/catalog.json
python3 -m http.server 8000
```

Then open <http://localhost:8000/>. Without `data/catalog.json` the page still lists the repositories and asks GitHub for the release of each project you open.

## Features

**Live list and snapshot.** The page loads two things at once: the repository list from the public GitHub API, and `data/catalog.json`. The list decides which repositories exist. The snapshot adds what would cost one request per repository. Either one alone is enough to show the page, so the anonymous limit of 60 requests an hour cannot empty it.

**Catalogue builder.** `tools/build_catalog.py` writes the snapshot from the full public list on every run, so a deleted or private repository drops out. It reuses the details of repositories that were not pushed since the previous snapshot. The workflow runs it on every push, every 10 minutes and on demand, and deploys only when the snapshot changed. To refresh at once after publishing a repository:

```bash
gh workflow run catalog.yml -R <account>/<account>.github.io
```

**Collections.** `data/collections.json` holds the rules:

```json
{
  "collections": [["Web & JavaScript", ["javascript library", "web library"]]],
  "assign": {"pocket-calculator": ["Web & JavaScript"]},
  "exclude": {"some-repository": ["Web & JavaScript"]}
}
```

A repository joins a collection when one of its terms is found in the repository name, description, languages or topics. Topics also match with spaces in place of hyphens, so the topic `javascript-library` meets the term `javascript library`. `assign` adds a repository to a collection by name and `exclude` removes it; exclusions win.

**Release and screenshot.** The release is the latest GitHub release, or the first dated entry of `CHANGELOG.md` when the repository has none. A repository with neither shows the date it was created. The screenshot is the first image of `README.md` that is not a badge or an SVG.

**Technologies.** The labels of a project are the technology badges of its README (shields.io badges such as `Magento` or `PHP`) followed by the languages GitHub detects. Repository topics are added only when they name a known technology, so `css3` shows as CSS and `freecodecamp` does not show at all. The vocabulary with labels, icons and colours is `TECH` in `portfolio.js`.

**Hidden repositories.** Forks, archived repositories, the profile repository and the site repository itself are not listed.

## Configuration

| Setting | Where | Default |
|---|---|---|
| GitHub account | `USER` in `projects.js`; the builder takes the repository owner in GitHub Actions | `smcstylus` |
| Collections | `data/collections.json` | the collections of this site |
| Refresh interval | `cron` in `.github/workflows/catalog.yml` | every 10 minutes |

## Build and test

There is no build step for the page. The builder checks its own parsing without network access:

```bash
python3 tools/build_catalog.py --check
```

## Links

- Repository: <https://github.com/smcstylus/smcstylus.github.io>
- Changelog: [CHANGELOG.md](CHANGELOG.md)
- Issues: <https://github.com/smcstylus/smcstylus.github.io/issues>

## License

MIT. See [LICENSE](LICENSE), and [NOTICE](NOTICE) for the parts that come from others.

© Mihai Calin Simion · [simion.mihai.calin@gmail.com](mailto:simion.mihai.calin@gmail.com) · [smcstylus.com](https://smcstylus.com) · [github.com/smcstylus](https://github.com/smcstylus)

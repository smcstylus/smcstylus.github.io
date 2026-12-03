#!/usr/bin/env python3
# SMCstylus portfolio – builds the GitHub catalogue snapshot.
#
# @author    Mihai Calin Simion <simion.mihai.calin@gmail.com> | https://smcstylus.com
# @copyright Copyright (c) 2026 Mihai Calin Simion
# @license   MIT, see the LICENSE file
# @link      https://github.com/smcstylus/smcstylus.github.io
"""Build data/catalog.json, the GitHub snapshot the portfolio reads on GitHub Pages.

The page asks the public API only for the repository list (one anonymous request). Everything that would cost
one request per repository (release, README cover, languages, commit days) is collected here with a token.
The snapshot is rebuilt from the full list on every run, so a deleted or private repository drops out.
Details that only a push can change are reused from the previous snapshot while `pushed_at` is unchanged.

Usage: GITHUB_TOKEN=... python3 tools/build_catalog.py [--previous URL_OR_PATH] [--check]
"""
from collections import Counter
from datetime import datetime, timezone
import html
import json
import os
from pathlib import Path
import re
import sys
import urllib.error
import urllib.request
from urllib.parse import unquote, urljoin, urlsplit

USER = os.environ.get("GITHUB_REPOSITORY_OWNER") or "smcstylus"
OUT = Path(__file__).resolve().parent.parent / "data" / "catalog.json"
# Bump when the derived fields change, so no detail is reused from an older snapshot.
SCHEMA = 2
BATCH = 20

# Same patterns as projects.js (cover); keep them in step.
IMAGE = re.compile(r'<img[^>]+src="([^"]+)"|!\[[^\]]*\]\(([^)\s]+)')
NOT_A_SCREENSHOT = re.compile(r"shields\.io|badge|\.svg(\?|$)", re.I)
# README badges that name a technology, read like the catalogue of the local preview reads them.
BADGE_MARKDOWN = re.compile(r"!\[([^\]]*)\]\((https://img\.shields\.io/badge/(?:[^()\s]|\([^()\s]*\))+)\)")
BADGE_HTML = re.compile(r"<img\b[^>]*>", re.I)
NOT_A_TECHNOLOGY = re.compile(
    r"^(i18n|languages|downloads|build|coverage|scope|version|release)$|^licen[cs]e\b"
    r"|^(OS|Linux|Ubuntu|Debian|Windows|macOS|Mac OS|OS X|Android|iOS|FreeBSD|Alpine|Fedora|Arch Linux|openSUSE)(\b|_)", re.I)
CHANGELOG_ENTRY = re.compile(r"^#{2,3} +\[?v?([0-9][\w.+-]*)\]? *(?:[-–—] *)?\(?(\d{4}-\d{2}-\d{2})\)?", re.M | re.I)

LIGHT = """
    latestRelease { tagName publishedAt }
    languages(first: 10, orderBy: {field: SIZE, direction: DESC}) { nodes { name } }"""
HISTORY = "history(first: 100%s) { pageInfo { hasNextPage endCursor } nodes { committedDate } }"
HEAVY = """
    readme: object(expression: "HEAD:README.md") { ... on Blob { text } }
    changelog: object(expression: "HEAD:CHANGELOG.md") { ... on Blob { text } }
    defaultBranchRef { target { ... on Commit { %s } } }""" % (HISTORY % "")


def request(url, payload=None):
    headers = {"Accept": "application/vnd.github+json", "User-Agent": "catalog-build"}
    token = os.environ.get("GITHUB_TOKEN")
    if token:
        headers["Authorization"] = f"Bearer {token}"
    data = json.dumps(payload).encode() if payload is not None else None
    with urllib.request.urlopen(urllib.request.Request(url, data=data, headers=headers), timeout=30) as response:
        return json.load(response)


def graphql(query):
    result = request("https://api.github.com/graphql", {"query": query})
    if result.get("errors"):
        raise SystemExit(f"GitHub GraphQL error: {result['errors'][0].get('message')}")
    return result["data"]


def public_repositories():
    repositories, page = [], 1
    while True:
        batch = request(f"https://api.github.com/users/{USER}/repos?per_page=100&sort=pushed&page={page}")
        repositories += [r for r in batch if not r["fork"] and not r["private"]]
        if len(batch) < 100:
            return repositories
        page += 1


def cover(readme, raw_base):
    for match in IMAGE.finditer(readme or ""):
        source = match.group(1) or match.group(2)
        if not NOT_A_SCREENSHOT.search(source):
            return urljoin(raw_base, source)
    return None


def badges(readme):
    """Names of the shields.io technology badges of a README: the image's alt text, else the badge label."""
    readme = (readme or "")[:24000]
    found = [(m.start(), m.group(1), m.group(2)) for m in BADGE_MARKDOWN.finditer(readme)]
    for tag in BADGE_HTML.finditer(readme):
        source = re.search(r'\bsrc="(https://img\.shields\.io/badge/[^"]+)"', tag.group(0))
        alt = re.search(r'\balt="([^"]*)"', tag.group(0))
        if source:
            found.append((tag.start(), alt.group(1) if alt else "", html.unescape(source.group(1))))
    names = []
    for _, alt, url in sorted(found):
        label = re.split(r"(?<!-)-(?!-)", unquote(urlsplit(url).path[len("/badge/"):]))[0]
        label = label.replace("--", "-").replace("__", "_").replace("_", " ")
        name = html.unescape(alt).strip() or label
        if not NOT_A_TECHNOLOGY.search(label) and name not in names:
            names.append(name)
    return names


def changelog_release(changelog):
    entry = CHANGELOG_ENTRY.search(changelog or "")
    return {"version": entry.group(1), "date": entry.group(2)} if entry else None


def commit_days(name, history):
    days = Counter()
    while history:
        days.update(node["committedDate"][:10] for node in history["nodes"])
        if not history["pageInfo"]["hasNextPage"]:
            break
        after = ', after: "%s"' % history["pageInfo"]["endCursor"]
        data = graphql('{ repository(owner: %s, name: %s) { defaultBranchRef { target { ... on Commit { %s } } } } }'
                       % (json.dumps(USER), json.dumps(name), HISTORY % after))
        history = data["repository"]["defaultBranchRef"]["target"]["history"]
    return dict(sorted(days.items()))


def build(previous):
    reusable = {r["name"]: r for r in previous.get("repos", [])} if previous.get("schema") == SCHEMA else {}
    listed = public_repositories()
    if not listed:
        raise SystemExit("GitHub returned no public repositories; keeping the existing snapshot.")
    repos = []
    for start in range(0, len(listed), BATCH):
        chunk = listed[start:start + BATCH]
        pushed = [reusable.get(r["name"], {}).get("pushed_at") != r["pushed_at"] for r in chunk]
        data = graphql("{ %s }" % " ".join(
            "r%d: repository(owner: %s, name: %s) { %s }"
            % (i, json.dumps(USER), json.dumps(r["name"]), LIGHT + (HEAVY if pushed[i] else ""))
            for i, r in enumerate(chunk)))
        for i, r in enumerate(chunk):
            detail, old = data[f"r{i}"] or {}, reusable.get(r["name"], {})
            raw_base = f"https://raw.githubusercontent.com/{USER}/{r['name']}/HEAD/"
            if pushed[i]:
                branch = detail.get("defaultBranchRef") or {}
                derived = {
                    "badges": badges((detail.get("readme") or {}).get("text")),
                    "cover": cover((detail.get("readme") or {}).get("text"), raw_base),
                    "changelog_release": changelog_release((detail.get("changelog") or {}).get("text")),
                    "commits": commit_days(r["name"], (branch.get("target") or {}).get("history")),
                }
            else:
                derived = {key: old.get(key) for key in ("badges", "cover", "changelog_release", "commits")}
            latest = detail.get("latestRelease")
            repos.append({
                # Same field names as the REST list, so projects.js maps both with one function.
                "name": r["name"], "description": r["description"], "language": r["language"],
                "topics": r.get("topics") or [], "pushed_at": r["pushed_at"], "created_at": r["created_at"],
                "html_url": r["html_url"],
                "homepage": r["homepage"], "stargazers_count": r["stargazers_count"],
                "fork": r["fork"], "archived": r["archived"],
                "languages": [node["name"] for node in (detail.get("languages") or {}).get("nodes", [])],
                # A published GitHub release wins; the changelog covers repositories that only tag versions.
                "release": {"version": latest["tagName"], "date": latest["publishedAt"][:10]}
                if latest and latest.get("publishedAt") else derived["changelog_release"],
                **derived,
            })
    return {"schema": SCHEMA, "user": USER, "repos": repos}


def load_previous(source):
    try:
        if re.match(r"https?://", source):
            with urllib.request.urlopen(urllib.request.Request(source, headers={"User-Agent": "catalog-build"}), timeout=30) as response:
                return json.load(response)
        return json.loads(Path(source).read_text(encoding="utf-8"))
    except (OSError, ValueError, urllib.error.URLError):
        return {}


def check():
    base = "https://raw.githubusercontent.com/u/r/HEAD/"
    readme = '![License](https://img.shields.io/badge/license-MIT-blue)\n<a href="docs/a.png"><img src="docs/a.png" width="800"></a>'
    assert cover(readme, base) == base + "docs/a.png"
    assert cover("![logo](logo.svg)\n![shot](docs/shot.jpg)", base) == base + "docs/shot.jpg"
    assert cover("no images", base) is None and cover(None, base) is None
    assert changelog_release("# Changelog\n\n## [Unreleased]\n\n## [1.2.0] - 2026-11-03\n\n## [1.1.0] - 2026-10-01\n") == {"version": "1.2.0", "date": "2026-11-03"}
    assert changelog_release("### v0.5.0 (2026-11-28)\n") == {"version": "0.5.0", "date": "2026-11-28"}
    assert changelog_release("## Unreleased\n") is None and changelog_release(None) is None
    assert badges(
        "[![Magento](https://img.shields.io/badge/Magento-2.4.5%20%E2%80%93%202.4.6--p15-EE672F?logo=magento)](#requirements)\n"
        "[![Rust](https://img.shields.io/badge/Rust-1.89%2B_(built_with_1.99)-dea584?logo=rust)](#requirements)\n"
        "[![GNOME](https://img.shields.io/badge/GNOME_Shell-3.36-4a86cf)](#requirements)\n"
        "[![License: MIT](https://img.shields.io/badge/License-MIT-2ea44f)](LICENSE)\n"
        "[![OS](https://img.shields.io/badge/Ubuntu-22.04-E95420)](#requirements)\n"
        '<img src="https://img.shields.io/badge/PHP-8.1-4F5D95?logo=php&amp;logoColor=white" alt="PHP">\n'
        "![shot](docs/a.png) ![](https://img.shields.io/badge/i18n-en%20ro-blue) ![](https://img.shields.io/badge/Docker_Compose-2.29-2496ed)"
    ) == ["Magento", "Rust", "GNOME", "PHP", "Docker Compose"]
    assert badges(None) == []
    history = {"pageInfo": {"hasNextPage": False}, "nodes": [{"committedDate": "2026-12-03T15:25:00+02:00"}] * 2 + [{"committedDate": "2026-12-01T09:00:00Z"}]}
    assert commit_days("r", history) == {"2026-12-01": 1, "2026-12-03": 2}
    assert commit_days("r", None) == {}
    print("build_catalog self-check passed")


def main():
    if "--check" in sys.argv:
        return check()
    source = sys.argv[sys.argv.index("--previous") + 1] if "--previous" in sys.argv else str(OUT)
    previous = load_previous(source)
    catalog = build(previous)
    changed = {key: previous.get(key) for key in catalog} != catalog
    catalog["generated"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    OUT.parent.mkdir(exist_ok=True)
    OUT.write_text(json.dumps(catalog, separators=(",", ":"), ensure_ascii=False) + "\n", encoding="utf-8")
    if os.environ.get("GITHUB_OUTPUT"):
        with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as output:
            output.write(f"changed={'true' if changed else 'false'}\n")
    print(f"{OUT}: {len(catalog['repos'])} repositories, {'changed' if changed else 'unchanged'}")


if __name__ == "__main__":
    main()

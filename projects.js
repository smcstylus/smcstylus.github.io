// SMCstylus portfolio – repository catalogue loader.
//
// @author    Mihai Calin Simion <simion.mihai.calin@gmail.com> | https://smcstylus.com
// @copyright Copyright (c) 2026 Mihai Calin Simion
// @license   MIT, see the LICENSE file
// @link      https://github.com/smcstylus/smcstylus.github.io
/* Project list loader.
 * It reads the live repository list from the public GitHub API (one request)
 * and data/catalog.json, the snapshot built by tools/build_catalog.py, for everything that would cost one request
 * per repository. Either one is enough to render: the API alone, or the snapshot alone when the API refuses.
 * SMCProjects.load() -> { source, collections: [{label, count}], projects: [...] }
 * SMCProjects.cover(project) -> Promise<string|null>, first non-badge image of the README.
 */
(() => {
  const USER = 'smcstylus';
  // Data files sit next to this script, whichever page loads it.
  const BASE = new URL('.', document.currentScript.src);
  const HIDDEN = new Set([USER, `${USER}.github.io`]);
  const PREFIXES = /^(magento2|wp-mu-plugin|wp-plugin|wp-theme|smcstylus)[-_]?/i;

  const title = (name) => name
    .replace(PREFIXES, '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .split(/[-_ ]+/).filter(Boolean)
    .map((w) => (w.length <= 3 && /^(js|wp|ai|csp|rma|seo|url|vat|ui|api|tls|mu|db|pps|rdc)$/i.test(w) ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1)))
    .join(' ') || name;

  // Collection rules from data/collections.json: explicit assignments first, then every collection with a term
  // found in the text, and exclusions win over both.
  const memberships = (name, text, rules) => {
    const hay = text.toLowerCase();
    const excluded = new Set(rules.exclude[name] || []);
    const matched = rules.collections.filter(([, terms]) => terms.some((t) => hay.includes(t))).map(([label]) => label);
    return [...new Set([...(rules.assign[name] || []), ...matched])].filter((label) => !excluded.has(label));
  };

  // README technology badges as the catalogue shows them. Generic badge labels ("Type", "std only") are not technologies.
  const technologies = (names) => names.map((t) => t.trim())
    .filter((t) => t && /^[A-Z]/.test(t) && !/^(Type|Platforms?|Browsers?|Icons?|Format|License\b.*)$/i.test(t));

  const json = async (url, ms) => {
    const res = await fetch(url, { headers: { Accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(ms) });
    if (!res.ok) throw new Error(`${url} ${res.status}`);
    return res.json();
  };

  async function liveRepos() {
    const repos = [];
    for (let page = 1; ; page++) {
      const batch = await json(`https://api.github.com/users/${USER}/repos?per_page=100&sort=pushed&page=${page}`, 2500);
      repos.push(...batch);
      if (batch.length < 100) return repos;
    }
  }

  const countCollections = (labels, projects) => labels
    .map((label) => ({ label, count: projects.filter((p) => p.collections.includes(label)).length }))
    .filter((c) => c.count > 0);

  async function fromGitHub() {
    const [rules, snapshot, live] = await Promise.all([
      json(new URL('data/collections.json', BASE), 8000).catch(() => ({ collections: [], assign: {}, exclude: {} })),
      json(new URL('data/catalog.json', BASE), 8000).catch(() => null),
      liveRepos().catch((err) => { console.warn('GitHub API unavailable, using the snapshot', err); return null; }),
    ]);
    if (!live && !snapshot) throw new Error('GitHub catalogue unavailable');
    const details = new Map((snapshot?.repos || []).map((r) => [r.name, r]));
    // The live list decides which repositories exist: new ones appear and deleted or private ones are gone at once.
    const projects = (live || snapshot.repos).filter((r) => !r.fork && !r.archived && !HIDDEN.has(r.name)).map((r) => {
      const detail = details.get(r.name) || {};
      const topics = (r.topics || []).join(' ');
      const languages = detail.languages?.length ? detail.languages : [r.language].filter(Boolean);
      const badges = technologies(detail.badges || []);
      const rawBase = `https://raw.githubusercontent.com/${USER}/${r.name}/HEAD/`;
      return {
        name: r.name,
        title: title(r.name),
        description: r.description || '',
        // Topics also match with spaces, so the topic "javascript-library" meets the term "javascript library".
        collections: memberships(r.name, `${r.name} ${r.description || ''} ${languages.join(' ')} ${topics} ${topics.replaceAll('-', ' ')}`, rules),
        // The README badges first, then the detected languages, like the local catalogue.
        languages: [...badges, ...languages],
        topics: r.topics || [],
        updated: new Date(r.pushed_at),
        created: new Date(r.created_at),
        url: r.html_url,
        homepage: r.homepage || '',
        stars: r.stargazers_count,
        readme: `${rawBase}README.md`,
        rawBase,
        // Left undefined for a repository newer than the snapshot; the page then asks GitHub for that one.
        release: detail.release,
        cover: detail.cover,
        commits: detail.commits,
      };
    });
    return { source: 'github', label: 'GitHub', collections: countCollections(rules.collections.map(([label]) => label), projects), projects };
  }

  let source = fromGitHub;


  let loading;
  function load() {
    loading ||= source()
      .catch((err) => { console.error(err); return { source: 'none', collections: [], projects: [], error: String(err) }; });
    return loading;
  }

  const covers = new Map();
  function cover(project) {
    if (!covers.has(project.name)) {
      covers.set(project.name, project.cover !== undefined ? Promise.resolve(project.cover) : fetch(project.readme).then((r) => (r.ok ? r.text() : '')).then((md) => {
        const found = [...md.matchAll(/<img[^>]+src="([^"]+)"|!\[[^\]]*\]\(([^)\s]+)/g)]
          .map((m) => m[1] || m[2])
          .find((src) => !/shields\.io|badge|\.svg(\?|$)/i.test(src));
        return found ? new URL(found, project.rawBase).href : null;
      }).catch(() => null));
    }
    return covers.get(project.name);
  }

  window.SMCProjects = { load, cover, title };
})();

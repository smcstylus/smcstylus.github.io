// SMCstylus portfolio – page rendering: collections, projects, updates and activity.
//
// @author    Mihai Calin Simion <simion.mihai.calin@gmail.com> | https://smcstylus.com
// @copyright Copyright (c) 2026 Mihai Calin Simion
// @license   MIT, see the LICENSE file
// @link      https://github.com/smcstylus/smcstylus.github.io
import { Slider } from './assets/vendor/slider.js';

(async () => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const T = (d) => +d || 0;
  document.querySelector('.dialog-close').addEventListener('click', () => document.querySelector('#project-dialog').close());

  // ---------- helpers ----------
  const initials = (p) => { const w = p.title.split(/\s+/).filter(Boolean); return (w.length > 1 ? w[0][0] + w[1][0] : p.title.slice(0, 2)).toUpperCase(); };
  const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
  const rel = (d) => {
    if (!T(d)) return 'unknown';
    const s = (d - Date.now()) / 1000;
    for (const [u, n] of [['year', 31536000], ['month', 2592000], ['week', 604800], ['day', 86400], ['hour', 3600], ['minute', 60]]) if (Math.abs(s) >= n) return rtf.format(Math.round(s / n), u);
    return 'just now';
  };
  const abs = (d) => T(d) ? d.toLocaleDateString('en', { year: 'numeric', month: 'short', day: 'numeric' }) : 'unknown';
  const iso = (d) => (T(d) ? d.toISOString().slice(0, 10) : '');
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  const repos = (n) => (n === 1 ? '1 repository' : `${n} repositories`);
  const colsOf = (p) => (p.collections.length ? p.collections : ['Other']);
  const symbol = (name) => `<span class="ui-icon" style="--icon:url(assets/icons/${name}.svg)" aria-hidden="true"></span>`;
  const brandIcon = (id) => `<span class="ui-icon" data-logo="${id}" style="--icon:url(assets/icons/${id}.svg)" aria-hidden="true"></span>`;
  // One label, icon and colour per technology, whatever a repository calls it: [label, icon, other names].
  const TECH = [
    ['JavaScript', 'javascript', 'js', 'es6'], ['TypeScript', 'typescript', 'ts'], ['HTML', 'html5'], ['CSS', 'css', 'css3'],
    ['PHP', 'php', 'html+php'], ['Magento', 'magento', 'magento2'], ['WordPress', 'wordpress', 'wordpress-plugin', 'wordpress-theme'],
    ['WooCommerce', 'woocommerce'], ['Elementor', 'elementor', 'elementor-addon'], ['Rust', 'rust'], ['Python', 'python'],
    ['Docker', 'docker', 'dockerfile'], ['Docker Compose', 'docker'], ['Shell', 'gnubash', 'bash'], ['Less', 'less'], ['SCSS', 'sass'],
    ['C++', 'cplusplus', 'cpp'], ['Ubuntu', 'ubuntu'], ['Debian', 'debian'], ['GNOME', 'gnome'], ['GTK', 'gtk'], ['Qt', 'qt'],
    ['LXQt', 'qt'], ['PyQt5', 'qt'], ['jQuery', 'jquery'], ['Bootstrap', 'bootstrap', 'bootstrap4', 'bootstrap5'],
    ['Font Awesome', 'fontawesome'], ['Pug', 'pug', 'pug-template-engine'], ['GitHub Pages', 'github'],
  ];
  const techKey = (name) => name.toLowerCase().replace(/[^a-z0-9+#]/g, '');
  const techByName = new Map();
  for (const [label, id, ...names] of TECH) for (const name of [id, ...names, label]) techByName.set(techKey(name), { label, id });
  const tech = (name) => techByName.get(techKey(name));
  // File formats GitHub detects as languages but that are not skills (Roff = man pages).
  const NOT_A_SKILL = new Set(['roff']);
  const statLabels = ['repositories', 'collections', 'technologies', 'last update'];
  const statIcons = ['layers', 'layout-grid', 'code-xml', 'calendar-days'];
  const statSections = ['projects', 'collections', 'skills', 'activity'];

  function renderStats(values) {
    $('#stats').innerHTML = statLabels.map((label, i) =>
      `<a href="#${statSections[i]}">${symbol(statIcons[i])}<b>${esc(values[i])}</b><span>${label}</span></a>`).join('');
  }

  renderStats(['–', '–', '–', '–']);

  // reveal
  const rvIO = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); rvIO.unobserve(e.target); } }), { rootMargin: '0px 0px -6% 0px' });
  $$('.rv').forEach((el) => (reduce ? el.classList.add('in') : rvIO.observe(el)));
  if (!reduce) {
    const marker = $('.story-now .story-marker');
    new IntersectionObserver(([entry]) => marker.classList.toggle('in', entry.isIntersecting)).observe(marker);
  }

  // Keep the fallback artwork visible until a screenshot is decoded.
  const coverInto = (box, p) => SMCProjects.cover(p).then((url) => {
    if (!url) return;
    const img = new Image();
    img.alt = `Screenshot of ${p.title}`;
    img.decoding = 'async';
    img.onload = () => { box.append(img); requestAnimationFrame(() => img.classList.add('in')); };
    img.src = url;
  });

  // ---------- load ----------
  const data = await SMCProjects.load();
  const projects = data.projects.map((p) => ({
    ...p,
    // Languages and README badges keep their own name unless it is a known technology under another spelling.
    // Topics are free text, so only the ones that name a known technology count.
    languages: [...new Set([
      ...[...p.languages, ...(p.sourceLanguages || [])].filter((name) => !NOT_A_SKILL.has(techKey(name))).map((name) => tech(name)?.label || name),
      ...(p.topics || []).map((name) => tech(name)?.label).filter(Boolean),
    ])],
  })).sort((a, b) => T(b.updated) - T(a.updated));
  const byName = new Map(projects.map((p) => [p.name, p]));
  const statusLine = projects.length ? `Live from ${data.label} · ${repos(projects.length)}` : '';

  if (data.source === 'none' || !projects.length) {
    const msg = data.source === 'none' ? 'The repositories could not be loaded.' : 'No repositories found yet.';
    const retry = '<button class="btn btn-s" type="button" data-retry>Try again</button>';
    $('#status').textContent = msg;
    $('#fstatus').textContent = msg;
    renderStats([0, 0, 0, '–']);
    $('#prod').innerHTML = `<div class="state" style="grid-column:1/-1">${msg}${retry}</div>`;
    $('#activity-caption').textContent = msg;
    $('#repo-title').textContent = msg;
    $('#repo-title').insertAdjacentHTML('afterend', retry);
    $('#pills').innerHTML = '';
    $('#latest-deck').innerHTML = `<li class="latest-empty" role="status">${msg}</li>`;
    document.addEventListener('click', (e) => e.target.closest('[data-retry]') && location.reload());
    return;
  }

  // ---------- derived ----------
  const techOf = (arr) => {
    const n = new Map(), name = new Map();
    for (const p of arr) for (const l of new Set(p.languages.map((x) => x.trim()).filter(Boolean))) {
      const k = l.toLowerCase();
      name.has(k) || name.set(k, l);
      n.set(k, (n.get(k) || 0) + 1);
    }
    return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([k, c]) => [name.get(k), c]);
  };
  const techs = techOf(projects);
  const other = projects.filter((p) => !p.collections.length);
  const cols = [...data.collections, ...(other.length ? [{ label: 'Other', count: other.length }] : [])]
    .map((c) => ({ ...c, items: projects.filter((p) => colsOf(p).includes(c.label)) }));
  const latest = projects[0];

  $('#status').textContent = statusLine;
  $('#fstatus').textContent = statusLine;
  renderStats([projects.length, data.collections.length, techs.length, rel(latest.updated)]);

  // ---------- collections ----------
  const collectionIcons = {
    'Magento 2': ['magento', 'Mail Manager, Magento and multi-XML.'],
    'Desktop apps': ['monitor', 'Utility tools, Python and Rust.'],
    'Docker & infrastructure': ['docker', 'Workspace, CI/CD and Docker Compose.'],
    WordPress: ['wordpress', 'Websites, WordPress and CSS.'],
    'Web & JavaScript': ['javascript', 'Web apps, SPA and HTML.'],
    'Rust libraries': ['rust', 'Libraries and Rust utilities.'],
  };
  const collectionOrder = Object.keys(collectionIcons);
  $('#prod').innerHTML = cols
    .filter((c) => c.items.length && (c.label !== 'Other' || !data.collections.length))
    .sort((a, b) => collectionOrder.indexOf(a.label) - collectionOrder.indexOf(b.label))
    .map((c) => {
      const [id, description] = Object.hasOwn(collectionIcons, c.label)
        ? collectionIcons[c.label] : ['code', plural(c.items.length, 'project')];
      return `<article class="pcard">
        <div class="phead">${brandIcon(id)}<h3>${esc(c.label)}</h3><span class="cnt">${c.items.length}</span><p>${esc(description)}</p></div>
        <ul class="feat">${c.items.slice(0, 3).map((p) => `<li><button type="button" data-pick="${esc(p.name)}" aria-haspopup="dialog"><span>${esc(p.title)}</span><time datetime="${iso(p.updated)}">${rel(p.updated)}</time></button></li>`).join('')}</ul>
        <button class="link" type="button" data-browse="${esc(c.label)}">Browse ${plural(c.items.length, 'project')}${symbol('arrow-right')}</button>
      </article>`;
    }).join('');

  const icon = (name) => brandIcon(tech(name)?.id || 'code');
  const tag = (name) => `<span class="tag tech">${icon(name)}${esc(name)}</span>`;

  const releases = new Map();
  // Version and date of the first dated changelog entry, or of the entry of `project.version` when the catalogue knows it.
  async function changelogRelease(project) {
    const response = await fetch(new URL('CHANGELOG.md', project.rawBase), { signal: AbortSignal.timeout(8000) });
    if (!response.ok) return null;
    const entries = [...(await response.text()).matchAll(/^#{2,3} +\[?v?([0-9][\w.+-]*)\]? *(?:[-–—] *)?\(?(\d{4}-\d{2}-\d{2})\)?/gmi)];
    const entry = project.version
      ? entries.find(([, version]) => version === project.version.replace(/^v/i, ''))
      : entries[0];
    return entry ? { version: entry[1], date: entry[2] } : null;
  }

  async function readRelease(project) {
    // The snapshot knows the release. A repository it does not hold yet is read directly: its changelog, then GitHub.
    if (project.release !== undefined) return project.release;
    const release = await changelogRelease(project).catch(() => null);
    if (release || !project.url.startsWith('https://github.com/')) return release;
    const url = `https://api.github.com/repos/smcstylus/${encodeURIComponent(project.name)}/releases/latest`;
    const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!response.ok) return null;
    const latest = await response.json();
    return latest.published_at ? { version: latest.tag_name, date: latest.published_at.slice(0, 10) } : null;
  }

  async function showRelease(element, project) {
    if (!releases.has(project.name)) releases.set(project.name, readRelease(project).catch(() => null));
    const release = await releases.get(project.name);
    const date = new Date(`${release?.date}T00:00:00`);
    if (!release || !T(date)) {
      // No versioned release anywhere: say when the repository was made, when that is known.
      const version = project.version ? `${esc(project.version)} · ` : '';
      element.innerHTML = T(project.created)
        ? `${version || 'No release · '}created <time datetime="${iso(project.created)}">${abs(project.created)}</time>`
        : `${version}Release date unavailable`;
      return;
    }
    element.innerHTML = `${esc(release.version)} · <time datetime="${esc(release.date)}">${abs(date)}</time>`;
  }

  function renderProject(content, p, titleId) {
    const inline = titleId === 'repo-title';
    content.innerHTML = `<div class="doc-body">
      <p class="crumb">${esc(colsOf(p).join(' · '))}</p>
      <h3 id="${titleId}" tabindex="-1">${esc(p.title)}</h3>
      <p class="desc">${esc(p.description || 'No repository description.')}</p>
      <dl class="props">
        <dt>Repository</dt><dd>${esc(p.name)}</dd>
        <dt>Release</dt><dd class="repo-release">Checking release date…</dd>
        <dt>Updated</dt><dd><time datetime="${iso(p.updated)}">${abs(p.updated)}</time></dd>
        <dt>Technologies</dt><dd><span class="tags">${p.languages.map(tag).join('') || 'Not listed'}</span></dd>
      </dl>
      <div class="acts">
        <a class="btn btn-p" href="${esc(p.url)}" target="_blank" rel="noopener" aria-description="Opens in a new tab">View repository${symbol('arrow-right')}</a>
      </div>
    </div>
    <div class="cover">${inline ? '' : `<span class="ph" aria-hidden="true">${esc(initials(p))}</span>`}</div>`;
    showRelease($('.repo-release', content), p);
    coverInto($('.cover', content), p);
  }

  const tree = $('#repo-tree');
  const search = $('#q');
  const doc = $('#repo-doc');
  tree.innerHTML = cols.filter((c) => c.items.length).map((c) => `<details class="repo-group" data-collection="${esc(c.label)}" ${colsOf(latest)[0] === c.label ? 'open' : ''}>
    <summary>${esc(c.label)} <span>${c.items.length}</span></summary>
    <ul>${c.items.map((p) => `<li><button class="repo-item" type="button" data-select="${esc(p.name)}">${esc(p.title)}</button></li>`).join('')}</ul>
    </details>`).join('') + '<p class="repo-empty" id="repo-empty" hidden>No projects match your search.</p>';
  const groups = $$('.repo-group', tree);
  const items = $$('.repo-item', tree);
  const searchable = new Map(projects.map((p) => [p.name, [p.name, p.title, p.description, ...p.languages].join(' ').toLowerCase()]));

  function filterProjects() {
    const query = search.value.trim().toLowerCase();
    const matched = new Set();
    for (const group of groups) {
      let count = 0;
      for (const item of $$('.repo-item', group)) {
        const match = searchable.get(item.dataset.select).includes(query);
        item.parentElement.hidden = !match;
        if (match) { count++; matched.add(item.dataset.select); }
      }
      $('summary span', group).textContent = count;
      group.hidden = count === 0;
      if (query && count) group.open = true;
    }
    $('#repo-empty').hidden = matched.size > 0;
    $('#status').textContent = query ? `${matched.size} of ${repos(projects.length)}` : statusLine;
  }

  function selectProject(item) {
    for (const button of items) button.removeAttribute('aria-current');
    item.setAttribute('aria-current', 'true');
    renderProject(doc, byName.get(item.dataset.select), 'repo-title');
    doc.scrollTop = 0;
  }

  $('#repo-side').hidden = false;
  search.addEventListener('input', filterProjects);
  const projectRank = new Map(projects.map((project, index) => [project.name, index]));
  const nameOrder = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
  const sortButtons = $$('.repo-sort button');
  for (const button of sortButtons) button.addEventListener('click', () => {
    for (const control of sortButtons) control.setAttribute('aria-pressed', control === button);
    const compare = button.dataset.sort === 'name'
      ? (a, b) => nameOrder.compare(a.textContent, b.textContent)
      : (a, b) => projectRank.get(a.dataset.select) - projectRank.get(b.dataset.select);
    for (const group of groups) {
      const entries = $$('.repo-item', group).sort(compare);
      $('ul', group).append(...entries.map((entry) => entry.parentElement));
    }
  });
  selectProject(items.find((item) => item.dataset.select === latest.name));

  const dialog = $('#project-dialog');
  document.addEventListener('click', (e) => {
    const item = e.target.closest('[data-select]');
    if (item) {
      selectProject(item);
      if (!matchMedia('(min-width:761px)').matches) $('#repo-title').focus();
      return;
    }

    const browse = e.target.closest('[data-browse]');
    if (browse) {
      const group = groups.find((entry) => entry.dataset.collection === browse.dataset.browse);
      if (!group) return;
      search.value = '';
      filterProjects();
      for (const entry of groups) entry.open = entry === group;
      selectProject($('.repo-item', group));
      $('summary', group).focus({ preventScroll: true });
      $('#projects').scrollIntoView();
      return;
    }

    const pick = e.target.closest('[data-pick]');
    const p = pick && byName.get(pick.dataset.pick);
    if (!p) return;
    renderProject($('#dialog-content'), p, 'project-title');
    dialog.showModal();
    dialog.scrollTop = 0;
  });

  // The timeline and catalogue use the same live repository data.
  const storyCollections = [...cols].filter((c) => c.items.length).sort((a, b) => b.items.length - a.items.length);
  $('#story-today').textContent = `${repos(projects.length)} under SMCstylus, the latest updated ${rel(latest.updated)}.`;
  $('#story-counts').innerHTML = storyCollections.map((c) => `<li><b>${c.items.length}</b><span>${esc(c.label)}</span></li>`).join('');
  $('#story-tech-label').textContent = `Top 10 technologies, counted across ${repos(projects.length)}`;
  $('#story-tech').innerHTML = techs.slice(0, 10).map(([name, count]) => `<li>${icon(name)}${esc(name)}<b>${count}</b></li>`).join('');
  $('#story-data').hidden = false;

  // ---------- skills ----------
  $('#pills').innerHTML = techs.length
    ? techs.map(([n, c]) => `<li title="${plural(c, 'project')}">${icon(n)}${esc(n)}<b>${c}</b></li>`).join('')
    : '<li>No technology data in the repositories yet.</li>';
  const recent = projects.slice(0, 10);
  $('#latest-deck').innerHTML = recent.map((p) => `<li><button class="latest-card" type="button" aria-haspopup="dialog" data-pick="${esc(p.name)}">
    <span class="cover" aria-hidden="true"><span class="repository-badge">${symbol('layers')}Repository</span><span class="ph">${esc(initials(p))}</span></span>
    <strong>${esc(p.title)}</strong>
    <time datetime="${iso(p.updated)}">${symbol('clock')}Updated ${rel(p.updated)}</time>
    ${p.languages.length ? `<span class="latest-tags">${p.languages.slice(0, 2).map((name) => `<span>${esc(name)}</span>`).join('')}</span>` : ''}
  </button></li>`).join('');
  $$('#latest-deck .cover').forEach((cover, index) => coverInto(cover, recent[index]));

  new Slider('#updates-slider', {
    start: 0, center: true, loop: true, rewind: true, effect: reduce ? 'none' : 'coverflow',
    arrows: 'bottom', dots: 'dot', wheel: false, clickToSlide: false,
    perView: 1.35, gap: 12, breakpoints: { 490: { perView: 3, gap: 10 }, 650: { perView: 4.65 }, 900: { perView: 4.65 } },
    labels: { region: 'Latest 10 updates' },
  });

  async function loadCommitCounts() {
    // The snapshot carries commit days per repository, so hidden or deleted ones are not counted.
    if (!projects.some((p) => p.commits)) return null;
    const totals = {};
    for (const p of projects) for (const [day, count] of Object.entries(p.commits || {})) totals[day] = (totals[day] || 0) + count;
    return totals;
  }

  const dayFormatter = new Intl.DateTimeFormat('sv-SE', { year: 'numeric', month: '2-digit', day: '2-digit' });
  const dateForDay = (day) => new Date(`${day}T00:00:00Z`);
  const addDays = (date, days) => new Date(date.getTime() + days * 86_400_000);
  const today = dateForDay(dayFormatter.format(new Date()));
  const commitCounts = await loadCommitCounts();
  const counts = new Map(Object.entries(commitCounts || {}));
  if (!commitCounts) {
    for (const p of projects) {
      if (!T(p.updated)) continue;
      const key = dayFormatter.format(p.updated);
      counts.set(key, (counts.get(key) || 0) + 1);
    }
  }
  const thresholds = commitCounts ? [2, 7, 19] : [1, 2, 4];
  const measure = commitCounts ? 'commit' : 'repository update';
  const activeDays = [...counts].map(([day, count]) => ({ date: dateForDay(day), count }))
    .filter(({ date, count }) => date <= today && Number.isSafeInteger(count) && count > 0)
    .sort((a, b) => a.date - b.date);
  const weeks = new Map();
  for (const day of activeDays) {
    const start = addDays(day.date, -((day.date.getUTCDay() + 6) % 7));
    const key = iso(start);
    if (!weeks.has(key)) weeks.set(key, { start, total: 0, days: [] });
    const week = weeks.get(key);
    week.total += day.count;
    week.days.push(day);
  }
  const dateRange = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
  const weekday = new Intl.DateTimeFormat('en', { weekday: 'short', timeZone: 'UTC' });
  const period = (start, end, total) => `<p class="activity-range">${dateRange.formatRange(start, end)}</p>
    <strong class="activity-total">${plural(total, measure)}</strong>`;
  const renderDays = (days) => `<ul class="activity-days" role="list">${days.map(({ date, count }) => {
    const level = 1 + thresholds.filter((limit) => count > limit).length;
    return `<li class="activity-day" title="${dateRange.format(date)} · ${plural(count, measure)}">
      <time datetime="${iso(date)}"><span aria-hidden="true">${weekday.format(date)}</span><span class="sr">${dateRange.format(date)}</span></time>
      <span class="activity-cell" data-date="${iso(date)}" data-level="${level}"><span aria-hidden="true">${count}</span><span class="sr">${plural(count, measure)}</span></span>
    </li>`;
  }).join('')}</ul>`;

  $('#activity-source').textContent = commitCounts ? 'Public Git history' : 'Last update per repository';
  if (!activeDays.length) {
    $('#activity-caption').textContent = 'No activity recorded yet.';
    return;
  }
  const strongest = [...weeks.values()].sort((a, b) => b.total - a.total || b.start - a.start).slice(0, 3);
  $('#activity-weeks').innerHTML = strongest.map(({ start, total, days }) => `<li class="activity-week">
    ${symbol('calendar-days')}<div>${period(start, addDays(start, 6), total)}${renderDays(days)}</div></li>`).join('');
  $('#activity-highlights').hidden = false;
  $('#activity-caption').hidden = true;

  const recentStart = addDays(today, -6);
  const recentDays = activeDays.filter(({ date }) => date >= recentStart);
  if (recentDays.length) {
    const total = recentDays.reduce((sum, day) => sum + day.count, 0);
    $('.activity-layout').insertAdjacentHTML('beforeend', `<section class="activity-recent" id="activity-recent" aria-labelledby="activity-recent-title">
      ${symbol('calendar-days')}<div>
        <div class="activity-recent-head"><h3 class="activity-subtitle" id="activity-recent-title">Last 7 days</h3>${period(recentStart, today, total)}</div>
        ${renderDays(recentDays)}</div></section>`);
  }

  const activityCard = $('#activity-card');
  const activeCells = $$('.activity-cell', activityCard).sort((a, b) => b.dataset.date.localeCompare(a.dataset.date));
  const pulseStep = 4000 / Math.max(activeCells.length - 1, 1);
  activeCells.forEach((cell, index) => cell.style.setProperty('--pulse-delay', `${Math.round(index * pulseStep)}ms`));
  new IntersectionObserver(([entry]) => activityCard.classList.toggle('is-pulsing', entry.isIntersecting), { threshold: .25 }).observe(activityCard);

})();

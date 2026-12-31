#!/usr/bin/env node
/**
 * Single-Source-of-Truth Generator for:
 *   1) Multi-page GitHub Wiki markdown under `docs/wiki/`
 *   2) Standalone CSP-clean Online Help under `public/hilfe.html`, `public/hilfe.css`, `public/hilfe.js`
 *   3) `docs/help-sync-state.json` docs fingerprint stamp
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const MANIFEST_PATH = path.join(ROOT, 'docs', 'help-manifest.json');
const WIKI_DIR = path.join(ROOT, 'docs', 'wiki');
const PUBLIC_DIR = path.join(ROOT, 'public');

const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));

function escHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function writeOut(relPath, content) {
  const target = path.join(ROOT, relPath);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, content.replace(/\r\n/g, '\n'), 'utf8');
}

function renderSidebar() {
  const special = manifest.specialWikiPage;
  return [
    `### ${manifest.appName}`,
    '',
    `- [Startseite / Übersicht](Home)`,
    `- [Stufe 1: Schnellstart](Schnellstart)`,
    `- [Video-Anleitungen (Orus)](Video-Anleitungen)`,
    `- [Pro-Workflows A–Z](Pro-Workflows)`,
    special ? `- [${special.navTitle}](${special.slug})` : null,
    `- [Tastenkürzel](Tastenkuerzel)`,
    `- [Datenschutz & Sicherheit](Datenschutz-und-Sicherheit)`,
    `- [Häufige Fragen (FAQ)](FAQ)`,
    '',
    `---`,
    `- [Live-App öffnen](${manifest.liveUrl})`,
    `- [Online-Hilfe & Videos](${manifest.liveUrl}/hilfe.html)`,
    `- [GitHub-Repository](${manifest.repoUrl})`,
    '',
  ]
    .filter((x) => x !== null)
    .join('\n');
}

function renderFooter() {
  return `${manifest.appName} · 100 % lokal im Browser · [Online-Hilfe & Videos](${manifest.liveUrl}/hilfe.html) · [Live-App](${manifest.liveUrl}) · [GitHub](${manifest.repoUrl})\n`;
}

function renderHome() {
  const videoRows = (manifest.videos || [])
    .map((v) => {
      const mp4 = `${manifest.liveUrl}/videos/${v.id}-${v.slug}.mp4`;
      const hilfe = `${manifest.liveUrl}/hilfe.html#video-${v.id}`;
      return `| \`${v.id}\` | [**${v.titleDe}**](${hilfe}) ([MP4](${mp4})) | ${v.categoryLabelDe} (${v.durationLabel}) | ${v.summaryDe} |`;
    })
    .join('\n');

  const quickSteps = (manifest.quickstart || [])
    .map((s, idx) => `${idx + 1}. **${s.titleDe}** — ${s.bodyDe}`)
    .join('\n');

  const featureBullets = (manifest.handbook || [])
    .slice(0, 8)
    .map((h) => `- **${h.titleDe}** — ${h.summaryDe}`)
    .join('\n');

  const special = manifest.specialWikiPage;
  return `# ${manifest.appName} — Wiki & Handbuch

**${manifest.taglineDe}**

> 🌐 **Live-Anwendung:** [${manifest.liveUrl}](${manifest.liveUrl}/) · 📖 **Online-Hilfe & Studio-Videos:** [${manifest.liveUrl}/hilfe.html](${manifest.liveUrl}/hilfe.html) · 💻 **Quellcode:** [${manifest.repoName}](${manifest.repoUrl})

---

## Schnellstart in ${manifest.quickstart.length} Schritten

${quickSteps}

→ Ausführliche Schritt-für-Schritt-Anleitung: [[Schnellstart]]

---

## Vertonte Video-Anleitungen (Orus Studio-Stimme · Deutsch)

Alle Anleitungen werden lokal gegen die gebaute App aufgezeichnet, einheitlich mit derselben Studio-Stimme vertont und bei Funktionsänderungen automatisch per Drift-Check nachgeschärft:

| Nr. | Video & Online-Hilfe | Bereich & Dauer | Inhalt |
| :--- | :--- | :--- | :--- |
${videoRows}

→ Alle Videos inkl. Transkripten und Direktlinks: [[Video-Anleitungen]]

---

## Funktionsübersicht (Auswahl)

${featureBullets}

→ Vollständiger Fachleitfaden: [[Pro-Workflows]] · [[Tastenkuerzel]] · [[FAQ]]

---

## Alle Wiki-Seiten

| Seite | Inhalt |
| :--- | :--- |
| [[Schnellstart]] | Erste Schritte, Oberfläche und typischer Arbeitsablauf |
| [[Video-Anleitungen]] | Alle 6 vertonten Walkthrough-Videos mit Transkript |
| [[Pro-Workflows]] | Vollständiges A–Z Handbuch für alle Profi-Werkzeuge |
${special ? `| [[${special.slug}]] | ${special.descriptionDe} |\n` : ''}| [[Tastenkuerzel]] | Alle Tastaturkürzel im Überblick |
| [[Datenschutz-und-Sicherheit]] | 100 % Browser-lokal, CSP, Opt-in-Speicherung & Zero-Leak-Garantie |
| [[FAQ]] | Häufige Fragen und konkrete Antworten |
`;
}

function renderQuickstart() {
  const steps = (manifest.quickstart || [])
    .map(
      (s, i) => `### Schritt ${i + 1}: ${s.titleDe}

${s.bodyDe}

*English:* **${s.titleEn}** — ${s.bodyEn}
`,
    )
    .join('\n');

  return `# Schnellstart — ${manifest.appName}

> 🌐 Direkt ausprobieren: [${manifest.liveUrl}/](${manifest.liveUrl}/) · 🎬 Alle Videos: [${manifest.liveUrl}/hilfe.html](${manifest.liveUrl}/hilfe.html)

${steps}

---

Weiterlesen: [[Pro-Workflows]] · [[Video-Anleitungen]] · [[Home]]
`;
}

function renderVideosPage() {
  const sections = (manifest.videos || [])
    .map((v) => {
      const mp4 = `${manifest.liveUrl}/videos/${v.id}-${v.slug}.mp4`;
      const webm = `${manifest.liveUrl}/videos/${v.id}-${v.slug}.webm`;
      const hilfe = `${manifest.liveUrl}/hilfe.html#video-${v.id}`;
      return `## ${v.id} · ${v.titleDe}

- **Kategorie:** ${v.categoryLabelDe} · **Dauer:** ${v.durationLabel}
- **Inhalt:** ${v.summaryDe}
- **Online abspielen:** [In der Online-Hilfe öffnen](${hilfe}) · [MP4 direkt](${mp4}) · [WebM direkt](${webm})
- **Überwachte Quellmodule (Auto-Drift):** ${(v.watchedSourcePaths || []).map((p) => `\`${p}\``).join(', ')}

> **Gesprochener Leitfaden (Orus):** ${v.narrationDe}
`;
    })
    .join('\n---\n\n');

  return `# Video-Anleitungen — ${manifest.appName}

Alle Video-Walkthroughs sind mit derselben Studio-Stimme (**Orus**, 48 kHz Stereo, \`-16 LUFS\`) vertont wie die Schwester-Projekte. Sobald sich überwachte Quellmodule ändern, erkennt \`npm run docs:check-drift\` betroffene Videos automatisch zur Neuproduktion.

${sections}
`;
}

function renderProWorkflows() {
  const chapters = (manifest.handbook || [])
    .map(
      (h) => `## ${h.titleDe}

${h.summaryDe}

${(h.stepsDe || []).map((step, i) => `${i + 1}. ${step}`).join('\n')}
`,
    )
    .join('\n');

  return `# Pro-Workflows A–Z — ${manifest.appName}

Vollständiger Funktionsleitfaden (Stand: v${manifest.version}).

${chapters}
`;
}

function renderShortcuts() {
  const rows = (manifest.shortcuts || [])
    .map((s) => `| \`${s.keys}\` | ${s.labelDe} | ${s.labelEn} |`)
    .join('\n');

  return `# Tastenkürzel — ${manifest.appName}

| Tastenkürzel | Funktion (Deutsch) | Action (English) |
| :--- | :--- | :--- |
${rows}
`;
}

function renderSecurity() {
  return `# Datenschutz & Sicherheit — ${manifest.appName}

1. **100 % lokal im Browser:** Nach dem initialen Seitenaufruf werden keine Dokumente, Eingaben oder Telemetriedaten an externe Server übertragen.
2. **Opt-in-Speicherung:** Ohne explizites Aktivieren der lokalen Speicherung bleibt nichts im Browser-Profil liegen; ein Klick auf „Alles löschen“ bzw. „Clear all“ räumt jeden lokalen Zustand restlos ab.
3. **Striktes Zero-Leak- & Security-Gate:** Vor jedem Commit, Push und Release laufen automatisierte Scans über Arbeitsverzeichnis und Git-Historie (\`npm run hygiene\`) sowie Content-Security-Policy- und Privacy-Prüfungen.
4. **Details & Sicherheitsmeldungen:** Siehe die [Sicherheitsrichtlinie](${manifest.repoUrl}/security/policy) des Projekts.
`;
}

function renderFaq() {
  const items = (manifest.faqs || [])
    .map(
      (f) => `### ${f.questionDe}

${f.answerDe}
`,
    )
    .join('\n');

  return `# Häufige Fragen (FAQ) — ${manifest.appName}

${items}
`;
}

function renderSpecialPage() {
  const sp = manifest.specialWikiPage;
  if (!sp) return null;
  const blocks = (sp.sections || [])
    .map(
      (sec) => `## ${sec.headingDe}

${sec.bodyDe}
`,
    )
    .join('\n');
  return `# ${sp.titleDe}

${sp.descriptionDe}

${blocks}
`;
}

function renderHilfeCss() {
  const accent = manifest.accentHex || '#1b5e3f';
  return `:root {
  --bg: #f6f7f8;
  --surface: #ffffff;
  --surface-alt: #f0f2f4;
  --ink: #111827;
  --muted: #4b5563;
  --border: #d1d5db;
  --accent: ${accent};
  --accent-ink: #ffffff;
  --topbar-offset: 88px;
}
* { box-sizing: border-box; }
html {
  scroll-padding-top: var(--topbar-offset);
}
body {
  margin: 0;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  background: var(--bg);
  color: var(--ink);
  line-height: 1.55;
}
a { color: var(--accent); text-decoration: none; }
a:hover { text-decoration: underline; }
.topbar {
  background: var(--surface);
  border-bottom: 1px solid var(--border);
  position: sticky;
  top: 0;
  z-index: 20;
  padding-top: env(safe-area-inset-top);
}
.topbar-inner {
  max-width: 1120px;
  margin: 0 auto;
  padding: 0.85rem max(1.25rem, env(safe-area-inset-right)) 0.85rem max(1.25rem, env(safe-area-inset-left));
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
}
.brand { font-weight: 700; font-size: 1.05rem; color: var(--ink); }
.brand small { font-weight: 500; color: var(--muted); margin-left: 0.4rem; }
.nav-links { display: flex; flex-wrap: wrap; gap: 0.5rem; }
.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  padding: 0.5rem 0.9rem;
  border-radius: 6px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--ink);
  font-size: 0.875rem;
  font-weight: 600;
  cursor: pointer;
}
.btn-primary {
  background: var(--accent);
  border-color: var(--accent);
  color: var(--accent-ink);
}
.wrap { max-width: 1120px; margin: 0 auto; padding: 1.5rem 1.25rem 3rem; }
.hero {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 1.35rem;
  margin-bottom: 1.5rem;
}
.hero h1 { margin: 0 0 0.4rem; font-size: 1.6rem; }
.hero p { margin: 0 0 1rem; color: var(--muted); }
.search-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 0.65rem;
  align-items: center;
}
.search-input {
  flex: 1 1 280px;
  min-height: 44px;
  padding: 0.5rem 0.85rem;
  border: 1px solid var(--border);
  border-radius: 6px;
  font-size: 0.95rem;
}
.section { margin-bottom: 2rem; }
.section-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.75rem; margin-bottom: 0.9rem; }
.section h2 { margin: 0; font-size: 1.25rem; }
.grid-steps { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 0.85rem; }
.grid-two { display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 1rem; }
.card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 1rem;
}
.step-num {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border-radius: 999px;
  background: var(--accent);
  color: var(--accent-ink);
  font-size: 0.8rem;
  font-weight: 700;
  margin-bottom: 0.5rem;
}
.card h3 { margin: 0 0 0.4rem; font-size: 1rem; }
.card p { margin: 0 0 0.65rem; font-size: 0.9rem; color: var(--muted); }
.card ol { margin: 0; padding-left: 1.2rem; font-size: 0.875rem; }
.card li { margin-bottom: 0.3rem; }
.badge {
  display: inline-block;
  font-size: 0.75rem;
  font-weight: 600;
  padding: 0.15rem 0.5rem;
  border-radius: 4px;
  background: var(--surface-alt);
  border: 1px solid var(--border);
  margin-bottom: 0.45rem;
}
video {
  width: 100%;
  aspect-ratio: 16 / 9;
  background: #0f172a;
  border: 1px solid var(--border);
  border-radius: 6px;
  margin: 0.5rem 0;
}
details { margin-top: 0.4rem; font-size: 0.85rem; color: var(--muted); }
summary { cursor: pointer; font-weight: 600; color: var(--ink); min-height: 44px; display: inline-flex; align-items: center; }
.table-wrap { overflow-x: auto; background: var(--surface); border: 1px solid var(--border); border-radius: 8px; }
table { width: 100%; border-collapse: collapse; font-size: 0.88rem; }
th, td { text-align: left; padding: 0.6rem 0.8rem; border-bottom: 1px solid var(--border); }
th { background: var(--surface-alt); }
kbd {
  display: inline-block;
  padding: 0.15rem 0.4rem;
  border: 1px solid var(--border);
  border-radius: 4px;
  background: var(--surface-alt);
  font-family: ui-monospace, monospace;
  font-size: 0.8rem;
}
.cat-pills { display: flex; flex-wrap: wrap; gap: 0.4rem; }
.pill {
  min-height: 44px;
  min-width: 44px;
  padding: 0.45rem 0.85rem;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: var(--surface);
  cursor: pointer;
  font-size: 0.82rem;
  font-weight: 600;
}
.pill.is-active { background: var(--accent); border-color: var(--accent); color: var(--accent-ink); }
.video-foot { display: flex; justify-content: space-between; align-items: center; gap: 0.5rem; flex-wrap: wrap; font-size: 0.82rem; }
.video-foot a { display: inline-flex; align-items: center; min-height: 44px; }
.is-hidden { display: none !important; }
@media (max-width: 1080px) {
  :root { --topbar-offset: 126px; }
}
@media (max-width: 760px) {
  :root { --topbar-offset: 180px; }
}
@media (max-width: 480px) {
  :root { --topbar-offset: 228px; }
}
@media (max-width: 380px) {
  :root { --topbar-offset: 280px; }
}
`;
}

function renderHilfeJs() {
  return `(() => {
  const search = document.getElementById('hilfe-search');
  const cards = Array.from(document.querySelectorAll('[data-search-item]'));
  const catButtons = Array.from(document.querySelectorAll('[data-video-cat]'));
  const videoCards = Array.from(document.querySelectorAll('[data-video-category]'));
  let activeCat = 'alle';

  function applyFilter() {
    const q = (search ? search.value : '').trim().toLowerCase();
    for (const el of cards) {
      const text = (el.getAttribute('data-search-text') || el.textContent || '').toLowerCase();
      const cat = el.getAttribute('data-video-category');
      const matchesCat = !cat || activeCat === 'alle' || cat === activeCat;
      const matchesQ = !q || text.includes(q);
      el.classList.toggle('is-hidden', !(matchesCat && matchesQ));
    }
  }

  if (search) {
    search.addEventListener('input', applyFilter);
  }
  for (const btn of catButtons) {
    btn.addEventListener('click', () => {
      activeCat = btn.getAttribute('data-video-cat') || 'alle';
      for (const b of catButtons) b.classList.toggle('is-active', b === btn);
      applyFilter();
    });
  }
  for (const v of document.querySelectorAll('video')) {
    v.addEventListener('error', () => {
      const note = v.parentElement && v.parentElement.querySelector('[data-video-fallback]');
      if (note) note.classList.remove('is-hidden');
    });
  }
})();
`;
}

function renderHilfeHtml() {
  const quickCards = (manifest.quickstart || [])
    .map(
      (s, i) => `        <article class="card" data-search-item data-search-text="${escHtml(s.titleDe + ' ' + s.bodyDe)}">
          <span class="step-num">${i + 1}</span>
          <h3>${escHtml(s.titleDe)}</h3>
          <p>${escHtml(s.bodyDe)}</p>
        </article>`,
    )
    .join('\n');

  const categories = ['alle', ...new Set((manifest.videos || []).map((v) => v.category))];
  const catButtons = categories
    .map((cat) => {
      const label =
        cat === 'alle'
          ? `Alle Videos (${manifest.videos.length})`
          : manifest.videos.find((v) => v.category === cat)?.categoryLabelDe || cat;
      return `<button type="button" class="pill${cat === 'alle' ? ' is-active' : ''}" data-video-cat="${escHtml(cat)}">${escHtml(label)}</button>`;
    })
    .join('\n          ');

  const videoCards = (manifest.videos || [])
    .map((v) => {
      const webmRel = `./videos/${v.id}-${v.slug}.webm`;
      const mp4Rel = `./videos/${v.id}-${v.slug}.mp4`;
      const openAppUrl = v.targetAction ? `./?action=${encodeURIComponent(v.targetAction)}` : './';
      return `        <article id="video-${escHtml(v.id)}" class="card" data-search-item data-video-category="${escHtml(v.category)}" data-search-text="${escHtml(v.titleDe + ' ' + v.summaryDe + ' ' + v.narrationDe)}">
          <span class="badge">${escHtml(v.categoryLabelDe)} · ${escHtml(v.durationLabel)}</span>
          <h3>${escHtml(v.id)} · ${escHtml(v.titleDe)}</h3>
          <p>${escHtml(v.summaryDe)}</p>
          <video controls playsinline preload="none">
            <source src="${escHtml(webmRel)}" type="video/webm">
            <source src="${escHtml(mp4Rel)}" type="video/mp4">
          </video>
          <p class="is-hidden" data-video-fallback>Video-Datei (${escHtml(mp4Rel)}) steht nach der Produktion auf dem Live-Server bereit.</p>
          <details>
            <summary>Gesprochenes Transkript anzeigen</summary>
            <p>${escHtml(v.narrationDe)}</p>
          </details>
          <div class="video-foot">
            <a href="${escHtml(mp4Rel)}">MP4 direkt öffnen</a>
            <a class="btn" href="${escHtml(openAppUrl)}">Funktion in ${escHtml(manifest.appName)} öffnen →</a>
          </div>
        </article>`;
    })
    .join('\n');

  const handbookCards = (manifest.handbook || [])
    .map(
      (h) => `        <article class="card" data-search-item data-search-text="${escHtml(h.titleDe + ' ' + h.summaryDe + ' ' + (h.stepsDe || []).join(' '))}">
          <h3>${escHtml(h.titleDe)}</h3>
          <p>${escHtml(h.summaryDe)}</p>
          <ol>${(h.stepsDe || []).map((st) => `<li>${escHtml(st)}</li>`).join('')}</ol>
        </article>`,
    )
    .join('\n');

  const shortcutRows = (manifest.shortcuts || [])
    .map(
      (s) => `            <tr data-search-item data-search-text="${escHtml(s.keys + ' ' + s.labelDe)}">
              <td><kbd>${escHtml(s.keys)}</kbd></td>
              <td>${escHtml(s.labelDe)}</td>
            </tr>`,
    )
    .join('\n');

  const faqCards = (manifest.faqs || [])
    .map(
      (f) => `        <article class="card" data-search-item data-search-text="${escHtml(f.questionDe + ' ' + f.answerDe)}">
          <h3>${escHtml(f.questionDe)}</h3>
          <p>${escHtml(f.answerDe)}</p>
        </article>`,
    )
    .join('\n');

  // The tab and the preview of a link read the same words; both escape them whole.
  const pageTitle = `${manifest.appName} — Online-Hilfe, Handbuch & Video-Anleitungen`;
  const pageDescription = `${manifest.taglineDe} Online-Hilfe mit Handbuch, Tastenkürzeln, FAQ und Video-Anleitungen — 100 % lokal ohne Konto oder Cloud-Upload.`;
  const linkDescription = `${manifest.taglineDe} Handbuch, Tastenkürzel, FAQ und Video-Anleitungen.`;

  return `<!doctype html>
<html lang="de">
<head>
  <meta charset="utf-8">
  <meta
    http-equiv="Content-Security-Policy"
    content="default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; media-src 'self'; font-src 'self'; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'"
  >
  <meta name="referrer" content="no-referrer">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <meta name="description" content="${escHtml(pageDescription)}">
  <link rel="canonical" href="${escHtml(manifest.liveUrl)}/hilfe.html">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="${escHtml(manifest.appName)}">
  <meta property="og:title" content="${escHtml(pageTitle)}">
  <meta property="og:description" content="${escHtml(linkDescription)}">
  <meta property="og:url" content="${escHtml(manifest.liveUrl)}/hilfe.html">
  <meta property="og:locale" content="de_DE">
  <title>${escHtml(pageTitle)}</title>
  <link rel="stylesheet" href="./hilfe.css">
</head>
<body>
  <header class="topbar">
    <div class="topbar-inner">
      <div class="brand">${escHtml(manifest.appName)} <small>v${escHtml(manifest.version)} · Online-Hilfe</small></div>
      <nav class="nav-links" aria-label="Hilfe-Navigation">
        <a class="btn" href="${escHtml(manifest.wikiUrl)}" target="_blank" rel="noopener noreferrer">${escHtml(manifest.wikiUrl.replace(/\/+$/, '') === `${manifest.repoUrl.replace(/\/+$/, '')}/wiki` ? 'GitHub Wiki' : 'Handbuch auf GitHub')}</a>
        <a class="btn" href="${escHtml(manifest.repoUrl)}" target="_blank" rel="noopener noreferrer">GitHub Quellcode</a>
        <a class="btn" href="${escHtml(manifest.authorUrl)}" target="_blank" rel="noopener noreferrer">Autor auf GitHub</a>
        <a class="btn btn-primary" href="./">Zurück zu ${escHtml(manifest.appName)}</a>
      </nav>
    </div>
  </header>

  <main class="wrap">
    <section class="hero">
      <h1>Hilfe, Video-Walkthroughs &amp; Handbuch (${escHtml(manifest.appName)})</h1>
      <p>${escHtml(manifest.taglineDe)} Alle Inhalte funktionieren 100 % lokal ohne Konto oder Cloud-Upload.</p>
      <div class="search-bar">
        <input id="hilfe-search" class="search-input" type="search" placeholder="Funktion, Video, Tastenkürzel oder Frage suchen..." aria-label="Online-Hilfe durchsuchen">
        <a class="btn" href="#videos">Video-Anleitungen</a>
        <a class="btn" href="#handbuch">Handbuch A–Z</a>
        <a class="btn" href="#faq">FAQ</a>
      </div>
    </section>

    <section class="section" aria-labelledby="quick-h">
      <div class="section-head"><h2 id="quick-h">Stufe 1 · Schnellstart</h2></div>
      <div class="grid-steps">
${quickCards}
      </div>
    </section>

    <section id="videos" class="section" aria-labelledby="videos-h">
      <div class="section-head">
        <h2 id="videos-h">Vertonte Video-Anleitungen (Studio-Stimme Orus)</h2>
        <div class="cat-pills">
          ${catButtons}
        </div>
      </div>
      <div class="grid-two">
${videoCards}
      </div>
    </section>

    <section id="handbuch" class="section" aria-labelledby="handbuch-h">
      <div class="section-head"><h2 id="handbuch-h">Handbuch A–Z &amp; Pro-Workflows</h2></div>
      <div class="grid-two">
${handbookCards}
      </div>
    </section>

    <section id="shortcuts" class="section" aria-labelledby="shortcuts-h">
      <div class="section-head"><h2 id="shortcuts-h">Tastenkürzel</h2></div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Kürzel</th><th>Funktion</th></tr></thead>
          <tbody>
${shortcutRows}
          </tbody>
        </table>
      </div>
    </section>

    <section id="faq" class="section" aria-labelledby="faq-h">
      <div class="section-head"><h2 id="faq-h">Häufige Fragen (FAQ)</h2></div>
      <div class="grid-two">
${faqCards}
      </div>
    </section>
  </main>

  <script src="./hilfe.js" defer></script>
</body>
</html>
`;
}

writeOut('docs/wiki/_Sidebar.md', renderSidebar());
writeOut('docs/wiki/_Footer.md', renderFooter());
writeOut('docs/wiki/Home.md', renderHome());
writeOut('docs/wiki/Schnellstart.md', renderQuickstart());
writeOut('docs/wiki/Video-Anleitungen.md', renderVideosPage());
writeOut('docs/wiki/Pro-Workflows.md', renderProWorkflows());
writeOut('docs/wiki/Tastenkuerzel.md', renderShortcuts());
writeOut('docs/wiki/Datenschutz-und-Sicherheit.md', renderSecurity());
writeOut('docs/wiki/FAQ.md', renderFaq());
const specialMd = renderSpecialPage();
if (specialMd && manifest.specialWikiPage?.slug) {
  writeOut(`docs/wiki/${manifest.specialWikiPage.slug}.md`, specialMd);
}

writeOut('public/hilfe.css', renderHilfeCss());
writeOut('public/hilfe.js', renderHilfeJs());
writeOut('public/hilfe.html', renderHilfeHtml());

execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'docs-video-drift.mjs'), '--stamp-docs'], {
  stdio: 'inherit',
});
console.log(`[sync-wiki] Generated multi-page wiki in docs/wiki/ + public/hilfe.{html,css,js} for ${manifest.appName}`);

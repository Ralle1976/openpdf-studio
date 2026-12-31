#!/usr/bin/env node
/**
 * Automatic Help, Wiki & Studio-Video Drift Guard.
 *
 * Compares SHA-256 fingerprints of `docs/help-manifest.json`, generated Wiki/HTML docs,
 * and every watched source file per video scenario against `docs/help-sync-state.json`.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const MANIFEST_PATH = path.join(ROOT, 'docs', 'help-manifest.json');
const STATE_PATH = path.join(ROOT, 'docs', 'help-sync-state.json');

function sha256Text(text) {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

/**
 * The digest of a file, taken over its text and not over its bytes.
 *
 * A checkout on Windows ends the lines of a text file with a carriage return
 * and one on Linux does not: the same file then has two digests, and a video
 * stamped on one desk reads as stale on the other although nothing in it
 * changed. The endings are made one before the digest is taken. A file with a
 * NUL byte is not text and is digested as it stands.
 */
function sha256File(relPath) {
  const full = path.join(ROOT, relPath);
  if (!fs.existsSync(full)) return 'MISSING';
  const bytes = fs.readFileSync(full);
  if (bytes.includes(0)) return crypto.createHash('sha256').update(bytes).digest('hex');
  return sha256Text(bytes.toString('utf8').replace(/\r\n/g, '\n'));
}

function computeDocsHash() {
  const parts = [];
  const wikiDir = path.join(ROOT, 'docs', 'wiki');
  if (fs.existsSync(wikiDir)) {
    const files = fs
      .readdirSync(wikiDir)
      .filter((f) => f.endsWith('.md'))
      .sort();
    for (const f of files) {
      parts.push(`wiki/${f}:${sha256File(`docs/wiki/${f}`)}`);
    }
  }
  for (const rel of ['public/hilfe.html', 'public/hilfe.css', 'public/hilfe.js']) {
    if (fs.existsSync(path.join(ROOT, rel))) {
      parts.push(`${rel}:${sha256File(rel)}`);
    }
  }
  return sha256Text(parts.join('\n'));
}

function computeVideoFingerprints(video) {
  const watched = [...(video.watchedSourcePaths || [])].sort();
  const missing = watched.filter((p) => !fs.existsSync(path.join(ROOT, p)));
  const sourcePayload = watched.map((p) => `${p}:${sha256File(p)}`).join('\n');
  const narrationPayload = JSON.stringify({
    id: video.id,
    slug: video.slug,
    titleDe: video.titleDe,
    summaryDe: video.summaryDe,
    narrationDe: video.narrationDe,
    targetAction: video.targetAction || '',
  });
  return {
    sourceHash: sha256Text(sourcePayload),
    narrationHash: sha256Text(narrationPayload),
    missing,
  };
}

function loadJson(filePath, fallback) {
  if (!fs.existsSync(filePath)) return fallback;
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function saveState(state) {
  fs.mkdirSync(path.dirname(STATE_PATH), { recursive: true });
  fs.writeFileSync(STATE_PATH, JSON.stringify(state, null, 2) + '\n', 'utf8');
}

if (!fs.existsSync(MANIFEST_PATH)) {
  console.error('[docs-video-drift] Missing docs/help-manifest.json');
  process.exit(1);
}

const manifest = loadJson(MANIFEST_PATH, null);
const state = loadJson(STATE_PATH, { version: 1, manifestHash: '', docsHash: '', videos: {} });
const manifestHash = sha256File('docs/help-manifest.json');
const docsHash = computeDocsHash();

const args = process.argv.slice(2);
const asJson = args.includes('--json');
const warnOnly = args.includes('--warn-only');
const stampDocs = args.includes('--stamp-docs');
const stampVideoIdx = args.indexOf('--stamp-video');
const stampVideoId = stampVideoIdx !== -1 ? args[stampVideoIdx + 1] : null;

if (stampDocs) {
  state.version = 1;
  state.manifestHash = manifestHash;
  state.docsHash = docsHash;
  state.docsUpdatedAt = new Date().toISOString();
  saveState(state);
  console.log(`[docs-video-drift] Stamped docs/wiki sync hashes (${docsHash.slice(0, 12)})`);
  process.exit(0);
}

if (stampVideoId) {
  const video = (manifest.videos || []).find((v) => v.id === stampVideoId);
  if (!video) {
    console.error(`[docs-video-drift] Unknown video id: ${stampVideoId}`);
    process.exit(1);
  }
  const fp = computeVideoFingerprints(video);
  state.version = 1;
  state.videos = state.videos || {};
  state.videos[video.id] = {
    slug: video.slug,
    sourceHash: fp.sourceHash,
    narrationHash: fp.narrationHash,
    producedAt: new Date().toISOString(),
  };
  saveState(state);
  console.log(`[docs-video-drift] Stamped video ${video.id} (${fp.sourceHash.slice(0, 12)})`);
  process.exit(0);
}

const staleDocsReasons = [];
if (state.manifestHash !== manifestHash) staleDocsReasons.push('manifest_changed');
if (state.docsHash !== docsHash) staleDocsReasons.push('wiki_or_hilfe_changed');

const staleVideos = [];
const missingSources = [];
const videoReport = [];

for (const video of manifest.videos || []) {
  const fp = computeVideoFingerprints(video);
  if (fp.missing.length > 0) {
    missingSources.push({ id: video.id, missing: fp.missing });
  }
  const prev = (state.videos || {})[video.id];
  const reasons = [];
  if (!prev) reasons.push('not_recorded');
  else {
    if (prev.sourceHash !== fp.sourceHash) reasons.push('watched_source_changed');
    if (prev.narrationHash !== fp.narrationHash) reasons.push('narration_or_title_changed');
  }
  if (reasons.length > 0) staleVideos.push(video.id);
  videoReport.push({
    id: video.id,
    slug: video.slug,
    status: reasons.length === 0 ? 'OK' : 'STALE',
    reasons,
    // The digests the guard took; the producer reads them to tell a release
    // take that spoke this narration from one that spoke another.
    sourceHash: fp.sourceHash,
    narrationHash: fp.narrationHash,
  });
}

const ok = staleDocsReasons.length === 0 && staleVideos.length === 0 && missingSources.length === 0;
const report = {
  ok,
  staleDocs: staleDocsReasons.length > 0,
  staleDocsReasons,
  staleVideos,
  missingSources,
  videos: videoReport,
};

if (asJson) {
  console.log(JSON.stringify(report, null, 2));
} else {
  console.log(`[docs-video-drift] App=${manifest.appName} | Docs=${staleDocsReasons.length === 0 ? 'OK' : 'STALE (' + staleDocsReasons.join(', ') + ')'}`);
  for (const row of videoReport) {
    console.log(`  - Video ${row.id} (${row.slug}): ${row.status}${row.reasons.length ? ' [' + row.reasons.join(', ') + ']' : ''}`);
  }
  if (missingSources.length > 0) {
    console.log('  Missing watched paths:', JSON.stringify(missingSources));
  }
  if (!ok) {
    console.log('  Refresh with: npm run wiki:sync && python scripts/produce-videos.py --stale-only');
  }
}

if (!ok && !warnOnly) {
  process.exit(1);
}

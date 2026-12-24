import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';

const BASE = 'http://localhost:4173';
const REPO = 'C:\\Users\\tango\\AGY-Work\\_worktrees\\openpdf-studio-job-my1imz8s-91ed45';
const PDF = `${REPO}\\docs\\visual-proof-arabic\\arabic-level.pdf`;
const OUT = `${REPO}\\docs\\qa\\screenshots`;
const REPORT = `${REPO}\\docs\\qa\\e2e-findings.md`;

const VIEWPORTS = [
  { name: 'desktop', width: 1920, height: 1080 },
  { name: 'tablet', width: 820, height: 1180 },
  { name: 'smartphone', width: 393, height: 852 },
];

function shotName(viewport, state) {
  return `${OUT}/${viewport.name}-${state}.png`;
}

async function waitForApp(page) {
  await page.waitForFunction(() => document.querySelector('.workbench') !== null, { timeout: 30000 });
}

async function uploadPdf(page) {
  const input = page.locator('input[aria-label="Open a PDF"]');
  await input.setInputFiles(PDF);
  await page.waitForSelector('.rail__item', { state: 'visible', timeout: 60000 });
  await page.waitForTimeout(1200);
}

async function ribbonTab(page, label) {
  await page.getByRole('tab', { name: label }).click();
  await page.waitForTimeout(400);
}

async function run() {
  await mkdir(OUT, { recursive: true });
  const browser = await chromium.launch();
  const findings = [];

  try {
    for (const vp of VIEWPORTS) {
      const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
      const page = await context.newPage();
      const consoleErrors = [];
      page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });

      try {
        await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 30000 });
        await waitForApp(page);
        await page.screenshot({ path: shotName(vp, 'empty-state'), fullPage: true });

        try {
          await uploadPdf(page);
        } catch (e) {
          findings.push(`${vp.name}: PDF-Upload fehlgeschlagen: ${e.message}`);
        }

        await page.screenshot({ path: shotName(vp, 'document-loaded'), fullPage: true });

        for (const tab of ['Comment', 'Organize', 'Fill & Sign', 'Protect & Export', 'Home']) {
          try {
            await ribbonTab(page, tab);
            await page.screenshot({ path: shotName(vp, `ribbon-${tab.toLowerCase().replace(' ', '-').replace('&', 'and')}`), fullPage: true });
          } catch (e) {
            findings.push(`${vp.name}: Ribbon-Tab "${tab}" nicht erreichbar: ${e.message}`);
          }
        }

        for (const [dialogName, opener] of [
          ['extract-dialog', 'Extract pages'],
          ['shortcuts-dialog', 'Help'],
        ]) {
          try {
            await page.getByRole('button', { name: opener }).click();
            await page.waitForSelector('.dialog__panel', { state: 'visible', timeout: 10000 });
            await page.screenshot({ path: shotName(vp, dialogName), fullPage: true });
            await page.keyboard.press('Escape');
            await page.waitForTimeout(300);
          } catch (e) {
            findings.push(`${vp.name}: Dialog "${dialogName}" nicht erreichbar: ${e.message}`);
            try { await page.keyboard.press('Escape'); } catch (_) {}
            await page.waitForTimeout(300);
          }
        }

        // Fehlerfall: leeren Extract abschicken
        try {
          await page.getByRole('button', { name: 'Extract pages' }).click();
          await page.waitForSelector('.dialog__panel', { state: 'visible', timeout: 10000 });
          const extractBtn = page.getByRole('button', { name: /Extract/ });
          if ((await extractBtn.count()) > 0) {
            await extractBtn.first().click();
            await page.waitForTimeout(500);
            await page.screenshot({ path: shotName(vp, 'extract-empty-validation'), fullPage: true });
          }
          await page.keyboard.press('Escape');
          await page.waitForTimeout(300);
        } catch (e) {
          findings.push(`${vp.name}: Extract-Validierungs-Fall nicht reproduzierbar: ${e.message}`);
          try { await page.keyboard.press('Escape'); } catch (_) {}
        }

        if (consoleErrors.length > 0) {
          findings.push(`${vp.name}: Console-Fehler: ${consoleErrors.slice(0, 5).join(' | ')}`);
        }
      } catch (e) {
        findings.push(`${vp.name}: Unerwarteter Fehler: ${e.message}`);
      } finally {
        await context.close();
      }
    }
  } finally {
    await browser.close();
  }

  const lines = [
    '# E2E-Workflow-Befunde (toolbar-dialogs-omniparser)',
    '',
    `Getestet am: ${new Date().toISOString()}`,
    `Viewports: ${VIEWPORTS.map((v) => `${v.name} ${v.width}x${v.height}`).join(', ')}`,
    `URL: ${BASE}`,
    '',
    '## App-Modus',
    '- Oberfläche: durchgehend **Dark** (matte Graphit, DESIGN.md). Ein separater Light-Modus existiert nicht — Kontrastprüfung erfolgt ausschließlich im Dark-Modus.',
    '',
    '## Befunde',
    findings.length === 0 ? '- Keine bestätigten UI-Befunde im E2E-Durchlauf.' : findings.map((f) => `- ${f}`).join('\n'),
    '',
    '## Screenshots',
    VIEWPORTS.flatMap((v) => [
      `- ${v.name}: empty-state, document-loaded, ribbon-home, ribbon-comment, ribbon-organize, ribbon-fill-and-sign, ribbon-protect-and-export, extract-dialog, shortcuts-dialog, extract-empty-validation`,
    ]).join('\n'),
    '',
    '## Methode',
    '- Geführter E2E-Workflow: App öffnen → PDF laden → alle Ribbon-Tabs durchschalten → Extract- und Shortcuts-Dialog öffnen → leeren Extract abschicken (Validierung) → Console-Fehler sammeln.',
    '- Jeder Viewport als eigener Browser-Kontext (isoliert).',
  ];
  await writeFile(REPORT, lines.join('\n') + '\n', 'utf8');
  console.log(lines.join('\n'));
  if (findings.length > 0) process.exit(1);
}

run();

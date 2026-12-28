#!/usr/bin/env node
/**
 * scripts/check-branch-protection.mjs — Read-only verification of `main` branch
 * protection and repository rulesets via `gh api`.
 *
 * Verifies that CI (`build-test-hygiene`) and Zero-Leak Hygiene Gate
 * (`zero-leak-guard`) are required status checks with up-to-date branch
 * enforcement, force pushes are blocked, and pull requests are required.
 */
import { execFileSync } from 'node:child_process';

export const DEFAULT_REQUIRED_CHECKS = ['build-test-hygiene', 'zero-leak-guard'];

function targetsMain(ruleset) {
  if (!ruleset || ruleset.enforcement !== 'active') return false;
  if (ruleset.target && ruleset.target !== 'branch') return false;
  const include = ruleset.conditions?.ref_name?.include ?? [];
  return include.some(
    (pattern) =>
      pattern === '~DEFAULT_BRANCH' ||
      pattern === '~ALL' ||
      pattern === 'refs/heads/main' ||
      pattern === 'main',
  );
}

/**
 * Pure evaluator for GitHub branch protection + active rulesets.
 */
export function evaluateBranchProtection({
  protection = null,
  rulesets = [],
  requiredChecks = DEFAULT_REQUIRED_CHECKS,
} = {}) {
  const configuredChecks = new Set();
  let strictRequired = false;
  let blocksForcePush = false;
  let requirePullRequest = false;

  if (protection && typeof protection === 'object') {
    const rsc = protection.required_status_checks;
    if (rsc) {
      if (rsc.strict === true) strictRequired = true;
      for (const ctx of rsc.contexts ?? []) {
        if (typeof ctx === 'string') configuredChecks.add(ctx);
      }
      for (const item of rsc.checks ?? []) {
        if (item && typeof item.context === 'string') configuredChecks.add(item.context);
      }
    }
    if (protection.allow_force_pushes?.enabled === false) {
      blocksForcePush = true;
    }
    if (protection.required_pull_request_reviews) {
      requirePullRequest = true;
    }
  }

  for (const ruleset of rulesets ?? []) {
    if (!targetsMain(ruleset)) continue;
    for (const rule of ruleset.rules ?? []) {
      if (rule.type === 'required_status_checks') {
        if (rule.parameters?.strict_required_status_checks_policy === true) {
          strictRequired = true;
        }
        for (const check of rule.parameters?.required_status_checks ?? []) {
          if (check && typeof check.context === 'string') {
            configuredChecks.add(check.context);
          }
        }
      } else if (rule.type === 'non_fast_forward') {
        blocksForcePush = true;
      } else if (rule.type === 'pull_request') {
        requirePullRequest = true;
      }
    }
  }

  const missingChecks = requiredChecks.filter((name) => !configuredChecks.has(name));
  const errors = [];
  if (missingChecks.length > 0) {
    errors.push(`Missing required status check(s): ${missingChecks.join(', ')}`);
  }
  if (!strictRequired) {
    errors.push('Required status checks are not set to require branches to be up to date.');
  }
  if (!blocksForcePush) {
    errors.push('Force pushes to main are not blocked.');
  }
  if (!requirePullRequest) {
    errors.push('Pull request requirement before merging to main is off.');
  }

  return {
    ok: errors.length === 0,
    configuredChecks: [...configuredChecks].sort(),
    missingChecks,
    strictRequired,
    blocksForcePush,
    requirePullRequest,
    errors,
  };
}

function ghJson(endpoint) {
  const out = execFileSync('gh', ['api', endpoint], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  return JSON.parse(out);
}

function detectRepo() {
  const idx = process.argv.indexOf('--repo');
  if (idx >= 0 && process.argv[idx + 1]) return process.argv[idx + 1];
  try {
    const out = execFileSync('gh', ['repo', 'view', '--json', 'nameWithOwner', '-q', '.nameWithOwner'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
    if (out) return out;
  } catch {
    // Fall through to default repository name.
  }
  return 'Ralle1976/openpdf-studio';
}

function main() {
  const repo = detectRepo();
  let protection = null;
  try {
    protection = ghJson(`repos/${repo}/branches/main/protection`);
  } catch {
    protection = null;
  }

  let rulesetSummaries = [];
  try {
    rulesetSummaries = ghJson(`repos/${repo}/rulesets`);
  } catch {
    rulesetSummaries = [];
  }

  const rulesets = [];
  for (const summary of Array.isArray(rulesetSummaries) ? rulesetSummaries : []) {
    if (summary && typeof summary.id === 'number') {
      try {
        rulesets.push(ghJson(`repos/${repo}/rulesets/${summary.id}`));
      } catch {
        rulesets.push(summary);
      }
    }
  }

  const result = evaluateBranchProtection({ protection, rulesets });
  if (!result.ok) {
    console.error(`[BRANCH-PROTECTION] FAIL on ${repo} (main):`);
    for (const err of result.errors) console.error(`  - ${err}`);
    process.exitCode = 1;
    return;
  }
  console.log(
    `[BRANCH-PROTECTION] PASS on ${repo} (main): checks=[${result.configuredChecks.join(', ')}], strict=${result.strictRequired}, noForcePush=${result.blocksForcePush}, requirePR=${result.requirePullRequest}`,
  );
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('check-branch-protection.mjs')) {
  main();
}

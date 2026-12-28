export declare const DEFAULT_REQUIRED_CHECKS: readonly string[];

export declare function evaluateBranchProtection(input?: {
  protection?: Record<string, unknown> | null;
  rulesets?: Record<string, unknown>[];
  requiredChecks?: readonly string[];
}): {
  ok: boolean;
  configuredChecks: string[];
  missingChecks: string[];
  strictRequired: boolean;
  blocksForcePush: boolean;
  requirePullRequest: boolean;
  errors: string[];
};

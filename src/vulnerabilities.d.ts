export type Severity = 'malicious' | 'critical' | 'high' | 'moderate' | 'low' | 'unknown';

/** Worst first. OSV does not name a severity for every problem; that is "unknown". */
export const SEVERITIES: readonly Severity[];

export interface Advisory {
  id: string;
  summary: string;
  severity: Severity;
  url: string;
}

/** The parts of an OSV entry that matter to a project. */
export function readAdvisory(entry: unknown): Advisory & {
  /** The versions with a fix, by package name. */
  fixed: Record<string, string[]>;
  withdrawn: boolean;
};

/**
 * The known problems of npm packages, from OSV. It is told their names and versions. Any failure
 * is an error, never "no problems".
 */
export function findVulnerabilities<T extends { name: string; version: string }>(
  packages: readonly T[],
  options?: { signal?: AbortSignal },
): Promise<{ package: T; advisories: (Advisory & { fixedIn: string[] })[] }[]>;

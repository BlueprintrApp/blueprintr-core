import type { ManagerDescriptor } from './install.js';

export { RegistryError } from './http.js';

/** keyword: the registry searches names and descriptions. exact: a search is a name lookup. */
export type SearchMode = 'keyword' | 'exact';

export interface PackageSummary {
  ecosystem: string;
  name: string;
  /** Empty when the registry's search results carry no version. */
  version: string;
  description: string;
  keywords: string[];
}

export interface PackageDetails extends PackageSummary {
  license: string;
  /** https URLs only; empty when the registry supplies none. */
  homepage: string;
  repository: string;
  maintainers: number | null;
  /** ISO 8601 publication time of this version, or empty. */
  published: string;
  readme: string;
  registryUrl: string;
  /** Package URL (purl), or empty where no purl type exists. */
  purl: string;
}

export interface RequestOptions {
  signal?: AbortSignal;
}

export interface Ecosystem {
  readonly id: string;
  readonly name: string;
  readonly languages: readonly string[];
  readonly source: string;
  readonly searchMode: SearchMode;
  readonly nameExample: string;
  isValidName(name: unknown): boolean;
  isValidVersion(version: unknown): boolean;
  normalizeName?(name: string): string;
  packageUrl(name: string, version?: string): string;
  purl(name: string, version?: string): string;
  search(query: string, size?: number, options?: RequestOptions): Promise<PackageSummary[]>;
  getPackage(name: string, options?: RequestOptions): Promise<PackageDetails>;
}

export interface EcosystemDescriptor {
  id: string;
  name: string;
  languages: string[];
  source: string;
  searchMode: SearchMode;
  nameExample: string;
  managers: ManagerDescriptor[];
}

export interface EcosystemSearchResult {
  ecosystem: string;
  name: string;
  searchMode: SearchMode;
  status: 'ok' | 'error' | 'timeout';
  packages: PackageSummary[];
  error?: { code: string; message: string; statusCode: number };
  elapsedMs: number;
}

export const ECOSYSTEM_IDS: readonly string[];
export function getEcosystem(id?: string): Ecosystem;
export function describeEcosystem(id: string): EcosystemDescriptor;
export function listEcosystems(): EcosystemDescriptor[];
export function resolveEcosystemIds(value?: string | readonly string[]): string[];
export function searchEcosystems(
  query: string,
  options?: {
    ecosystems?: string | readonly string[];
    size?: number;
    concurrency?: number;
    timeout?: number;
    deadline?: number;
    signal?: AbortSignal;
    /** Called with each registry's result as soon as it is ready. */
    onResult?: (result: EcosystemSearchResult) => void;
  },
): Promise<{ query: string; results: EcosystemSearchResult[] }>;

import type { CatalogPackageSummary, CatalogPackageDetails } from './catalog.js';

export interface NpmSearchResult extends CatalogPackageSummary {
  keywords: string[];
  score: number;
  links: Record<string, unknown>;
}

export interface NpmPackageDetails extends CatalogPackageDetails {
  license: string;
  homepage: string;
  repository: unknown;
  keywords: string[];
  maintainers: number;
  published: string;
  readme: string;
}

export class RegistryError extends Error {
  statusCode: number;
  code: string;
  upstreamStatus?: number;
  constructor(
    message: string,
    statusCode: number,
    code: string,
    options?: ErrorOptions & { upstreamStatus?: number },
  );
}

export function searchNpmPackages(query: string, size?: number): Promise<NpmSearchResult[]>;
export function getNpmPackage(name: string): Promise<NpmPackageDetails>;
export function isNpmPackageSpec(spec: string): boolean;

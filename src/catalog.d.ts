export interface CatalogPackageSummary {
  name: string;
  version: string;
  description: string;
}

export interface CatalogPackageDetails extends CatalogPackageSummary {
  license?: string;
  homepage?: string;
  repository?: unknown;
  keywords?: string[];
  maintainers?: number;
  published?: string;
  readme?: string;
  metadata?: Record<string, string | number | boolean | null>;
}

export interface CatalogAdapter {
  id: string;
  name: string;
  source: string;
  installers: readonly string[];
  search(query: string, size?: number): Promise<CatalogPackageSummary[]>;
  getPackage(identifier: string): Promise<CatalogPackageDetails>;
}

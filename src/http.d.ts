export const USER_AGENT: string;
export const DEFAULT_TIMEOUT_MS: number;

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

export interface RegistryErrors {
  connection(cause?: unknown): RegistryError;
  invalid(cause?: unknown): RegistryError;
  status(status: number): RegistryError;
}

export function registryErrors(options: {
  subject: string;
  host: string;
  notFound?: string;
}): RegistryErrors;

export interface RegistryRequestOptions {
  format?: 'json' | 'text';
  accept?: string;
  method?: string;
  body?: unknown;
  signal?: AbortSignal;
  timeout?: number;
  includeHeaders?: boolean;
  /** Stop reading a JSON response at this last top-level field and leave it out. */
  before?: string;
}

export function requestRegistry<T = unknown>(
  url: string,
  errors: RegistryErrors,
  options?: RegistryRequestOptions,
): Promise<T>;

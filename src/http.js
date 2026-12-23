/** Identifies Blueprintr to registries that ask API clients for a descriptive User-Agent. */
export const USER_AGENT = 'blueprintr-core (+https://github.com/BlueprintrApp/blueprintr-core)';
export const DEFAULT_TIMEOUT_MS = 12000;

export class RegistryError extends Error {
  constructor(message, statusCode, code, { cause, upstreamStatus } = {}) {
    super(message, { cause });
    this.name = 'RegistryError';
    this.statusCode = statusCode;
    this.code = code;
    if (upstreamStatus !== undefined) this.upstreamStatus = upstreamStatus;
  }
}

const capitalize = (value) => value.charAt(0).toUpperCase() + value.slice(1);
const isAbort = (cause) => cause?.name === 'TimeoutError' || cause?.name === 'AbortError';

/**
 * Describes one registry for error messages: `subject` reads naturally in a sentence
 * ("the npm registry", "PyPI") and `host` names the address to allow outbound.
 */
export function registryErrors({ subject, host, notFound = 'Package not found.' }) {
  return {
    connection(cause) {
      const timedOut = isAbort(cause);
      return new RegistryError(
        timedOut
          ? `${capitalize(subject)} request timed out. Please try again.`
          : `Unable to reach ${subject}. Check outbound HTTPS access to ${host}.`,
        timedOut ? 504 : 502,
        timedOut ? 'REGISTRY_TIMEOUT' : 'REGISTRY_UNREACHABLE',
        { cause },
      );
    },
    invalid(cause) {
      return new RegistryError(
        `${capitalize(subject)} returned an invalid response. Please try again.`,
        502,
        'REGISTRY_INVALID_RESPONSE',
        { cause },
      );
    },
    status(status) {
      if (status === 404 || status === 410)
        return new RegistryError(notFound, 404, 'PACKAGE_NOT_FOUND', { upstreamStatus: status });
      if (status === 429)
        return new RegistryError(
          `${capitalize(subject)} is limiting requests. Please try again shortly.`,
          503,
          'REGISTRY_RATE_LIMITED',
          { upstreamStatus: status },
        );
      return new RegistryError(
        `${capitalize(subject)} returned HTTP ${status}. Please try again.`,
        502,
        'REGISTRY_HTTP_ERROR',
        { upstreamStatus: status },
      );
    },
  };
}

/**
 * Fetches one live registry response. Nothing is cached. `signal` lets a caller impose an
 * overall deadline on top of the per-request timeout. With `includeHeaders`, the result is
 * `{ body, headers }`.
 */
/**
 * Reads JSON up to a bulky last field, such as a package's whole file list, and leaves the rest
 * of the response unread. Where the same name is nested earlier, the text before it is not a
 * complete object, so reading goes on.
 */
async function jsonBefore(response, field) {
  const marker = new RegExp(`,\\s*"${field}"\\s*:`, 'g');
  const decoder = new TextDecoder();
  let body = '';
  for await (const chunk of response.body) {
    // Look back a little, in case the field name was split between two chunks.
    marker.lastIndex = Math.max(0, body.length - field.length - 20);
    body += decoder.decode(chunk, { stream: true });
    for (let match = marker.exec(body); match; match = marker.exec(body)) {
      try {
        return JSON.parse(`${body.slice(0, match.index)}}`);
      } catch {
        // A nested field of the same name.
      }
    }
  }
  return JSON.parse(body);
}

export async function requestRegistry(
  url,
  errors,
  {
    format = 'json',
    accept = format === 'json' ? 'application/json' : '*/*',
    method = 'GET',
    body,
    signal,
    timeout = DEFAULT_TIMEOUT_MS,
    includeHeaders = false,
    before,
  } = {},
) {
  const deadline = AbortSignal.timeout(timeout);
  let response;
  try {
    response = await fetch(url, {
      method,
      headers: {
        accept,
        'user-agent': USER_AGENT,
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: signal ? AbortSignal.any([deadline, signal]) : deadline,
    });
  } catch (cause) {
    throw errors.connection(cause);
  }
  if (!response.ok) throw errors.status(response.status);
  try {
    const content = before
      ? await jsonBefore(response, before)
      : format === 'json'
        ? await response.json()
        : await response.text();
    return includeHeaders ? { body: content, headers: response.headers } : content;
  } catch (cause) {
    if (isAbort(cause)) throw errors.connection(cause);
    throw errors.invalid(cause);
  }
}

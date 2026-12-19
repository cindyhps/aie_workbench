/* Browser helpers for calling Workbench's own /api routes. Every route answers JSON; failures carry
 * `{ error }`, which becomes the Error message here so components can show it as is. */

type Query = Record<string, string | number | boolean | undefined | null>;

function url(path: string, query?: Query) {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(query ?? {}))
    if (v !== undefined && v !== null && v !== false) params.set(k, v === true ? "1" : String(v));
  const qs = params.toString();
  return qs ? `${path}?${qs}` : path;
}

/** A failed request: the server's `{ error }` message plus the HTTP status. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function request<T>(path: string, init: RequestInit, query?: Query, fallback = "Request failed."): Promise<T> {
  const res = await fetch(url(path, query), { cache: "no-store", ...init });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || body?.error) throw new ApiError(body?.error || fallback, res.status);
  return body as T;
}

export const api = {
  get: <T>(path: string, query?: Query, fallback?: string) => request<T>(path, { method: "GET" }, query, fallback),
  post: <T>(path: string, fallback?: string, query?: Query) => request<T>(path, { method: "POST" }, query, fallback),
  /** POST with a JSON body. */
  send: <T>(path: string, body: unknown, fallback?: string) =>
    request<T>(
      path,
      { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) },
      undefined,
      fallback,
    ),
  /** JSON body; `keepalive` lets the request finish while the page closes. */
  put: <T>(path: string, body: unknown, fallback?: string) =>
    request<T>(
      path,
      { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), keepalive: true },
      undefined,
      fallback,
    ),
};

/** Message of an unknown thrown value. */
export const messageOf = (error: unknown, fallback: string) => (error instanceof Error ? error.message : fallback);

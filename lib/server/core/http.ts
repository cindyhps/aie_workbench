/* Route helpers. Workbench reads private local files (journal, session logs, skills), so every route
 * answers only requests addressed to localhost, and write requests must also come from the same origin.
 * This blocks other machines on the network and other web pages open in the browser. */

const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i;

/** Thrown inside a handler to answer with a specific status and message. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export const json = (body: unknown, status = 200) => Response.json(body, { status });

function isLocal(request: Request, write: boolean) {
  const host = request.headers.get("host") || "";
  return LOCAL_HOST.test(host) && (!write || request.headers.get("origin") === `http://${host}`);
}

type Handler = (request: Request, params: URLSearchParams) => unknown | Promise<unknown>;

/**
 * Wraps a route handler: checks the request is local, returns the handler's value as JSON, and turns
 * errors into `{ error }` responses. `fallback` is the message for unexpected errors (no internals leak).
 */
export function localRoute(handler: Handler, { write = false, fallback = "Something went wrong.", status = 500 } = {}) {
  return async (request: Request) => {
    if (!isLocal(request, write))
      return json({ error: write ? "Local same-origin request required." : "Open Workbench from localhost." }, 403);
    try {
      const body = await handler(request, new URL(request.url).searchParams);
      return body instanceof Response ? body : json(body);
    } catch (error) {
      if (error instanceof HttpError) return json({ error: error.message }, error.status);
      return json({ error: fallback }, status);
    }
  };
}

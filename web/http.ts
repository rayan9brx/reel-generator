const UNREACHABLE = "Can't reach the server. Is `npm run app` still running?";

/**
 * fetch + JSON with readable errors: the server's own { error } message when there is one,
 * otherwise a plain sentence instead of a parse error or raw response body.
 */
export async function api<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, init);
  } catch {
    throw new Error(UNREACHABLE);
  }
  const text = await res.text();
  let body: unknown;
  let isJson = true;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    isJson = false;
  }

  if (!res.ok) {
    const message = (body as { error?: unknown } | null)?.error;
    if (typeof message === "string" && message.trim()) throw new Error(message);
    // The dev proxy answers 5xx without a JSON body when the API server is down.
    if (!isJson || res.status >= 500) throw new Error(UNREACHABLE);
    throw new Error(`The request failed (HTTP ${res.status}).`);
  }
  if (!isJson) throw new Error("The server sent an unexpected answer. Reload the page and try again.");
  return body as T;
}

export function postJson<T>(url: string, data: unknown): Promise<T> {
  return api<T>(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
}

export function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

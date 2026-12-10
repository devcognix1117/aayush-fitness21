// Tiny fetch wrapper for client components calling our own /api routes.
export async function apiFetch<T = unknown>(
  url: string,
  init: { method?: "GET" | "POST" | "PATCH" | "DELETE"; body?: unknown } = {},
): Promise<T> {
  const res = await fetch(url, {
    method: init.method ?? "GET",
    headers: init.body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    credentials: "same-origin",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const details = (data as { details?: { fieldErrors?: Record<string, string[]> } }).details;
    const firstField = details?.fieldErrors ? Object.entries(details.fieldErrors)[0] : undefined;
    const msg = (data as { error?: string }).error ?? `Request failed (${res.status})`;
    throw new Error(firstField ? `${msg}: ${firstField[0]} — ${firstField[1]?.[0]}` : msg);
  }
  return data as T;
}

export const rupeesInputToPaise = (v: string | number) => Math.round(Number(v) * 100);

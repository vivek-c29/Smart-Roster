// Browser-side helper for calling our API routes (like a tiny axios).
// Our routes always answer { data } or { error }; this returns data or throws the error message.

export async function callApi<T>(url: string, method: string, body?: unknown): Promise<T> {
  const response = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let json: { data?: T; error?: string } = {};
  try {
    json = await response.json();
  } catch {
    throw new Error(`The server answered ${response.status} without JSON.`);
  }
  if (!response.ok || json.error) {
    throw new Error(json.error ?? `Request failed (${response.status}).`);
  }
  return json.data as T;
}

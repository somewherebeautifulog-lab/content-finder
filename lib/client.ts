/** Small fetch helper for client components. */
export async function post<T = { message?: string; error?: string }>(url: string, body: object): Promise<T> {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  try {
    return (await res.json()) as T;
  } catch {
    return { error: `${res.status} ${res.statusText}` } as T;
  }
}

/**
 * Minimal client for the Monid HTTP API (https://monid.ai/docs).
 * Auth: Bearer MONID_API_KEY. Runs: POST /v1/run, poll GET /v1/runs/{id}.
 */
const BASE = process.env.MONID_API_URL || "https://api.monid.ai";
const TERMINAL = new Set(["COMPLETED", "FAILED", "BLOCKED", "STOPPED", "TIMED_OUT"]);

export interface MonidRun {
  runId?: string;
  status?: string;
  output?: unknown;
  cost?: { value: number; currency: string };
  providerResponse?: { httpStatus?: number; error?: unknown };
  reason?: string;
  message?: string;
  errorCode?: string;
}

function headers(extra?: Record<string, string>) {
  const key = process.env.MONID_API_KEY;
  if (!key) throw new Error("MONID_API_KEY is not set");
  return { Authorization: `Bearer ${key}`, "Content-Type": "application/json", ...extra };
}

export async function startRun(args: {
  provider: string;
  endpoint: string;
  input: { body?: object; queryParams?: object };
  maxCost: number;
  tag: string;
  idempotencyKey: string;
}): Promise<MonidRun> {
  const res = await fetch(`${BASE}/v1/run`, {
    method: "POST",
    headers: headers({ "idempotency-key": args.idempotencyKey }),
    body: JSON.stringify({
      provider: args.provider,
      endpoint: args.endpoint,
      input: args.input,
      maxCost: args.maxCost,
      tag: args.tag,
    }),
    signal: AbortSignal.timeout(120_000),
  });
  const body = (await res.json().catch(() => ({}))) as MonidRun;
  // Sync runs answer with the provider's status but still carry a run body.
  if (!body.runId && !res.ok) {
    throw new Error(`Monid ${res.status}: ${body.message || body.errorCode || "run refused"}`);
  }
  return body;
}

export async function getRun(runId: string): Promise<MonidRun> {
  const res = await fetch(`${BASE}/v1/runs/${encodeURIComponent(runId)}`, {
    headers: headers(),
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`Monid get run ${res.status}`);
  return (await res.json()) as MonidRun;
}

export const isTerminal = (r: MonidRun) => !!r.status && TERMINAL.has(r.status);

export function runError(r: MonidRun): string | undefined {
  if (r.status === "COMPLETED") {
    const http = r.providerResponse?.httpStatus;
    if (http && http >= 400) return `provider error ${http}`;
    return undefined;
  }
  return `${r.status}${r.reason ? `: ${r.reason}` : ""}`;
}

export async function walletBalance(): Promise<number | null> {
  try {
    const res = await fetch(`${BASE}/v1/wallet/balance`, { headers: headers(), cache: "no-store" });
    if (!res.ok) return null;
    const j = (await res.json()) as { balance?: { value?: number } };
    return j.balance?.value ?? null;
  } catch {
    return null;
  }
}

/** What one finished search returned and what it cost. */
export interface CallResult {
  ok: boolean;
  output: unknown;
  costUsd: number;
  error?: string;
}

function costOf(r: MonidRun & { billing?: { reportedCost?: { value?: number; unit?: string } } }): number {
  if (typeof r.cost?.value === "number") return r.cost.value;
  const rc = r.billing?.reportedCost;
  if (typeof rc?.value === "number") return rc.unit === "MICRO_DOLLAR" ? rc.value / 1e6 : rc.value;
  return 0;
}

/** Start a run and poll until it ends (at most `waitMs`). Never throws. */
export async function call(args: {
  provider: string;
  endpoint: string;
  input: { body?: object; queryParams?: object };
  maxCost: number;
  key: string;
  waitMs?: number;
}): Promise<CallResult> {
  try {
    let r = await startRun({ ...args, tag: "idea-hunt", idempotencyKey: args.key });
    const until = Date.now() + (args.waitMs ?? 60_000);
    while (!isTerminal(r) && r.runId && Date.now() < until) {
      await new Promise((ok) => setTimeout(ok, 2000));
      r = await getRun(r.runId);
    }
    const err = isTerminal(r) ? runError(r) : "still running (timed out)";
    return { ok: !err, output: r.output, costUsd: costOf(r), error: err };
  } catch (e) {
    return { ok: false, output: undefined, costUsd: 0, error: e instanceof Error ? e.message : String(e) };
  }
}

/** Run `fn` over `items`, at most `n` at a time, keeping order. */
export async function pool<T, R>(items: T[], n: number, fn: (x: T, i: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i], i);
      }
    }),
  );
  return out;
}

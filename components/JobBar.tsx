"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { post } from "@/lib/client";

/** Shows a running step and checks on it every 20 s until it is done. */
export default function JobBar({ pageId, running, label }: { pageId: string; running: boolean; label: string }) {
  const router = useRouter();
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);

  async function check() {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    const j = await post("/api/run", { pageId, action: "collect" });
    setMsg(j.message ?? j.error ?? "");
    inFlight.current = false;
    setBusy(false);
    router.refresh();
  }

  useEffect(() => {
    if (!running) return;
    const t = setInterval(check, 20000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running]);

  if (!running) return null;
  return (
    <div className="card running">
      <div className="row between">
        <span>
          <span className="spin" /> {label}
        </span>
        <button className="small" onClick={check} disabled={busy}>
          {busy ? "Checking…" : "Check now"}
        </button>
      </div>
      <p className="muted" style={{ marginBottom: 0 }}>
        {msg || "This page checks every 20 seconds. You can also close it: it finishes on its own."}
      </p>
    </div>
  );
}

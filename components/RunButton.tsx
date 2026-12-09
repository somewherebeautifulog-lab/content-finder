"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export default function RunButton({ pageId, collecting }: { pageId: string; collecting: boolean }) {
  const router = useRouter();
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  async function go(action: "start" | "collect") {
    if (action === "start" && !confirm("Run a new search now? This spends Monid + AI credit.")) return;
    setBusy(true);
    setMsg(action === "start" ? "Starting searches…" : "Checking results… (writing ideas can take ~2 min)");
    try {
      const res = await fetch("/api/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pageId, action }),
      });
      const j = await res.json();
      setMsg(j.message ?? j.error ?? "done");
    } catch (e) {
      setMsg(String(e));
    }
    setBusy(false);
    router.refresh();
  }

  return (
    <div>
      <div className="btns" style={{ marginTop: 0 }}>
        {collecting ? (
          <button className="primary" onClick={() => go("collect")} disabled={busy}>Check progress</button>
        ) : (
          <button className="primary" onClick={() => go("start")} disabled={busy}>Find ideas now</button>
        )}
      </div>
      {msg && <p className="muted">{msg}</p>}
    </div>
  );
}

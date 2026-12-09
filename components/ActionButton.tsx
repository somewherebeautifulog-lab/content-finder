"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { post } from "@/lib/client";

/** A button that runs one step through /api/run and shows the answer. */
export default function ActionButton(props: {
  pageId: string;
  action: "analyze" | "fetchOwn" | "viral" | "search" | "write";
  label: string;
  confirm?: string;
  busyText?: string;
  disabled?: boolean;
  className?: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  async function go() {
    if (props.confirm && !confirm(props.confirm)) return;
    setBusy(true);
    setMsg(props.busyText ?? "Working…");
    const j = await post("/api/run", { pageId: props.pageId, action: props.action });
    setMsg(j.message ?? j.error ?? "done");
    setBusy(false);
    router.refresh();
  }
  return (
    <div>
      <div className="btns">
        <button className={props.className ?? "primary"} onClick={go} disabled={busy || props.disabled}>
          {props.label}
        </button>
      </div>
      {msg && <p className="muted">{msg}</p>}
    </div>
  );
}

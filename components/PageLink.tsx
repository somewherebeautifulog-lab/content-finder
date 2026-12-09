"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { post } from "@/lib/client";

/** The page's Facebook link, editable right on the tab. */
export default function PageLink({ pageId, url }: { pageId: string; url: string }) {
  const router = useRouter();
  const [v, setV] = useState(url);
  const [saved, setSaved] = useState(false);
  async function save() {
    await post("/api/page", { pageId, url: v });
    setSaved(true);
    router.refresh();
  }
  return (
    <div>
      <label htmlFor="pageurl" style={{ marginTop: 0 }}>Your Facebook page link</label>
      <div className="row">
        <input id="pageurl" value={v} onChange={(e) => { setV(e.target.value); setSaved(false); }} placeholder="https://www.facebook.com/yourpage" inputMode="url" />
        <button className="small" onClick={save} disabled={v === url}>
          {saved ? "Saved" : "Save"}
        </button>
      </div>
    </div>
  );
}

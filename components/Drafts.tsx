"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { post } from "@/lib/client";
import { TARGETS, type PostDraft, type Target } from "@/lib/postText";
import { DraftView } from "./MakePost";

/** Every post written with "Make post", newest first, filterable by page. */
export default function Drafts({ pageId, drafts }: { pageId: string; drafts: PostDraft[] }) {
  const router = useRouter();
  const [only, setOnly] = useState<Target | "all">("all");
  const [gone, setGone] = useState<Set<string>>(new Set());
  const shown = drafts.filter((d) => !gone.has(d.id) && (only === "all" || d.target === only));
  return (
    <div className="card">
      <h3 className="title">Written posts</h3>
      <p className="muted" style={{ marginTop: 0 }}>
        Tap “Make post” on a viral post or a pin, pick HIM, SR or SW, and the post is written here: headline, layout, items, banner question, what was
        changed and when to post it. Copy it into your image tool.
      </p>
      <div className="chips" style={{ marginBottom: 8 }}>
        {(["all", ...Object.keys(TARGETS)] as const).map((k) => (
          <button key={k} className={`chip ${only === k ? "on" : ""}`} onClick={() => setOnly(k as Target | "all")}>
            {k === "all" ? `All (${drafts.length - gone.size})` : `${k} (${drafts.filter((d) => d.target === k && !gone.has(d.id)).length})`}
          </button>
        ))}
      </div>
      {shown.length ? (
        shown.map((d) => (
          <DraftView
            key={d.id}
            d={d}
            pageId={pageId}
            onDelete={async () => {
              if (!confirm(`Delete “${d.title}”?`)) return;
              setGone(new Set([...gone, d.id]));
              await post("/api/run", { pageId, action: "draftDelete", id: d.id });
              router.refresh();
            }}
          />
        ))
      ) : (
        <p className="muted" style={{ margin: 0 }}>No posts written yet.</p>
      )}
    </div>
  );
}

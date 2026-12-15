import Link from "next/link";
import { notFound } from "next/navigation";
import HuntView from "@/components/HuntView";
import { getHunt } from "@/lib/store";

export const dynamic = "force-dynamic";

export default async function HuntPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const hunt = await getHunt(id);
  if (!hunt) notFound();
  return (
    <>
      <div className="top">
        <div className="wrap row between" style={{ paddingBottom: 12 }}>
          <Link href="/" className="brand" style={{ color: "#fff" }}>
            💡 Idea Hunt
          </Link>
          <span style={{ color: "#cbd5e1", fontSize: 14 }}>{hunt.topic}</span>
        </div>
      </div>
      <main className="wrap">
        <HuntView hunt={hunt} />
      </main>
    </>
  );
}

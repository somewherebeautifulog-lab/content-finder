import { notFound } from "next/navigation";
import PrintButton from "@/components/PrintButton";
import { exportText } from "@/lib/export";
import { getHunt } from "@/lib/store";

export const dynamic = "force-dynamic";

/** Printable page: the browser's "Save as PDF" turns it into a PDF to send to Claude. */
export default async function PrintPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const hunt = await getHunt(id);
  if (!hunt) notFound();
  return (
    <main style={{ maxWidth: 820, margin: "0 auto", padding: 16, background: "#fff" }}>
      <div className="noprint card">
        <b>Save as PDF</b>
        <p className="muted" style={{ margin: "4px 0 8px" }}>
          Press the button, then choose <b>Save as PDF</b> as the printer (on iPhone: Share → Print, then pinch out on the preview and share it). Send the PDF to Claude in chat.
        </p>
        <PrintButton />
      </div>
      <pre className="export">{exportText(hunt)}</pre>
    </main>
  );
}

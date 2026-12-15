"use client";

import { useEffect } from "react";

export default function PrintButton() {
  useEffect(() => {
    const t = setTimeout(() => window.print(), 600);
    return () => clearTimeout(t);
  }, []);
  return (
    <button className="primary" onClick={() => window.print()}>
      Save as PDF
    </button>
  );
}

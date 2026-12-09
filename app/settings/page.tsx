import Link from "next/link";
import { connection } from "next/server";
import SettingsForm from "@/components/SettingsForm";
import { getConfig, getSpend } from "@/lib/store";

export default async function Settings() {
  await connection();
  const [cfg, spend] = await Promise.all([getConfig(), getSpend()]);
  return (
    <>
      <header className="top">
        <div className="wrap" style={{ paddingBottom: 12 }}>
          <div className="row between">
            <span className="brand">Settings</span>
            <Link href="/">← Back</Link>
          </div>
        </div>
      </header>
      <main className="wrap">
        <SettingsForm initial={cfg} />
        <div className="card">
          <h3 className="title">Spending this month ({spend.month})</h3>
          <p className="muted">
            ${spend.totalUsd.toFixed(3)} of ${cfg.monthlyCapUsd}. Searches and idea writing stop on their own when the cap is
            reached.
          </p>
          <table>
            <tbody>
              {spend.entries
                .slice(-40)
                .reverse()
                .map((e, i) => (
                  <tr key={i}>
                    <td className="muted">{e.at.slice(5, 16).replace("T", " ")}</td>
                    <td>{e.note}</td>
                    <td>${e.usd.toFixed(4)}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </main>
    </>
  );
}

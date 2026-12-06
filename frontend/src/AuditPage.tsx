import { useEffect, useState } from "react";
import api from "./api";

interface AuditEntry {
  id: number;
  user_email: string;
  action: string;
  details: string;
  created_at: string;
}

export default function AuditPage() {
  const [logs, setLogs] = useState<AuditEntry[]>([]);

  useEffect(() => {
    api.get("/audit").then((r) => setLogs(r.data));
  }, []);

  return (
    <div className="space-y-4">
      <h2 className="text-xl font-semibold text-[#1a237e]">Journal d'audit</h2>

      <div className="overflow-x-auto bg-white rounded-lg shadow-sm border border-neutral-200">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="bg-[#1a237e] text-white text-left">
              <th className="px-4 py-3 font-medium border border-[#283593]">Date</th>
              <th className="px-4 py-3 font-medium border border-[#283593]">Auteur</th>
              <th className="px-4 py-3 font-medium border border-[#283593]">Action</th>
              <th className="px-4 py-3 font-medium border border-[#283593]">Détails</th>
            </tr>
          </thead>
          <tbody>
            {logs.map((l) => (
              <tr key={l.id} className="even:bg-[#f8f9ff] hover:bg-[#e8eaf6]">
                <td className="px-4 py-2.5 border border-neutral-200 whitespace-nowrap text-xs">
                  {new Date(l.created_at).toLocaleString("fr-FR")}
                </td>
                <td className="px-4 py-2.5 border border-neutral-200">{l.user_email}</td>
                <td className="px-4 py-2.5 border border-neutral-200 font-mono text-xs">{l.action}</td>
                <td className="px-4 py-2.5 border border-neutral-200">{l.details || "—"}</td>
              </tr>
            ))}
            {logs.length === 0 && (
              <tr>
                <td colSpan={4} className="px-4 py-6 text-center text-neutral-400">
                  Aucune action enregistrée
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

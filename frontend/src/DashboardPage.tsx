import { Link } from "react-router-dom";
import { useEffect, useState } from "react";
import api from "./api";
import { useAuth } from "./auth";

const JOURS = ["Dimanche", "Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"];

export default function DashboardPage() {
  const { user } = useAuth();
  const [myData, setMyData] = useState<{ sessions: any[]; total_hours: number } | null>(null);
  const today = JOURS[new Date().getDay()];

  useEffect(() => {
    if (user && (user.role === "etudiant" || user.role === "enseignant")) {
      api.get("/planning/my-timetable").then((r) => setMyData(r.data));
    }
  }, [user]);

  const todaySessions = myData?.sessions.filter((s) => s.jour === today) || [];

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-semibold text-[#1a237e]">Tableau de bord</h2>
        <p className="mt-1">
          Bienvenue, <strong>{user!.full_name}</strong> — rôle :{" "}
          <span className="italic text-neutral-600">{user!.role}</span>
        </p>
      </div>

      {(user!.role === "etudiant" || user!.role === "enseignant") && myData && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white p-4 rounded-lg border border-neutral-200 shadow-sm">
              <div className="text-xs text-neutral-500">Séances publiées / semaine</div>
              <div className="text-2xl font-bold text-[#1a237e] mt-1">{myData.sessions.length}</div>
            </div>
            <div className="bg-white p-4 rounded-lg border border-neutral-200 shadow-sm">
              <div className="text-xs text-neutral-500">Charge hebdomadaire</div>
              <div className="text-2xl font-bold text-[#1a237e] mt-1">{myData.total_hours} h</div>
            </div>
            <div className="bg-white p-4 rounded-lg border border-neutral-200 shadow-sm flex items-center justify-between">
              <div>
                <div className="text-xs text-neutral-500">Aujourd'hui ({today})</div>
                <div className="text-2xl font-bold text-[#1a237e] mt-1">{todaySessions.length} cours</div>
              </div>
              <Link
                to="/calendar"
                className="px-3 py-2 bg-[#1a237e] hover:bg-[#283593] text-white text-xs rounded-md"
              >
                📅 Emploi du temps
              </Link>
            </div>
          </div>

          <div className="bg-white p-4 rounded-lg border border-neutral-200 shadow-sm space-y-2">
            <div className="flex justify-between items-center">
              <h3 className="font-semibold text-[#1a237e] text-sm">Mes cours aujourd'hui ({today})</h3>
              {user!.role === "enseignant" && (
                <Link to="/resources" className="text-xs text-indigo-700 hover:underline">
                  🏫 Gérer mes disponibilités →
                </Link>
              )}
            </div>
            {todaySessions.length === 0 ? (
              <p className="text-sm text-neutral-400">Aucun cours publié aujourd'hui.</p>
            ) : (
              <ul className="divide-y divide-neutral-100 text-sm">
                {todaySessions.map((s) => (
                  <li key={s.id} className="py-2 flex justify-between">
                    <span>
                      <strong>{s.heure_debut}–{s.heure_fin}</strong> · {s.matiere_nom}
                    </span>
                    <span className="text-neutral-600">{s.groupe_nom} • {s.salle_nom}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

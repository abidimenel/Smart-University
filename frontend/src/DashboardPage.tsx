import { Link } from "react-router-dom";
import { useEffect, useState } from "react";
import { Building2, Calendar, School, Users } from "lucide-react";
import api from "./api";
import { useAuth } from "./auth";

const JOURS = ["Dimanche", "Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"];

interface AdminStats {
  counts: {
    seances: number;
    brouillons: number;
    valides: number;
    publies: number;
    groupes: number;
    enseignants: number;
    salles: number;
    besoins: number;
  };
  rooms: { nom: string; type: string; seances: number }[];
  teachers: { nom: string; seances: number; hours: number }[];
}

export default function DashboardPage() {
  const { user } = useAuth();
  const [myData, setMyData] = useState<{ sessions: any[]; total_hours: number; has_group?: boolean } | null>(null);
  const [adminStats, setAdminStats] = useState<AdminStats | null>(null);
  const today = JOURS[new Date().getDay()];
  const isStaff = user && (user.role === "admin" || user.role === "responsable");

  useEffect(() => {
    if (!user) return;
    if (isStaff) {
      api.get("/planning/dashboard").then((r) => setAdminStats(r.data));
    } else {
      api.get("/planning/my-timetable").then((r) => setMyData(r.data));
    }
  }, [user, isStaff]);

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

      {isStaff && adminStats && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white p-4 rounded-lg border border-neutral-200 shadow-sm">
              <div className="flex items-center gap-1.5 text-xs text-neutral-500">
                <Calendar className="w-3.5 h-3.5" /> Séances ({adminStats.counts.besoins} besoins)
              </div>
              <div className="text-2xl font-bold text-[#1a237e] mt-1">{adminStats.counts.seances}</div>
              <div className="text-xs text-neutral-500 mt-1">
                {adminStats.counts.publies} publiées · {adminStats.counts.valides} validées · {adminStats.counts.brouillons} brouillons
              </div>
            </div>
            <div className="bg-white p-4 rounded-lg border border-neutral-200 shadow-sm">
              <div className="flex items-center gap-1.5 text-xs text-neutral-500">
                <Users className="w-3.5 h-3.5" /> Groupes
              </div>
              <div className="text-2xl font-bold text-[#1a237e] mt-1">{adminStats.counts.groupes}</div>
            </div>
            <div className="bg-white p-4 rounded-lg border border-neutral-200 shadow-sm">
              <div className="flex items-center gap-1.5 text-xs text-neutral-500">
                <School className="w-3.5 h-3.5" /> Enseignants
              </div>
              <div className="text-2xl font-bold text-[#1a237e] mt-1">{adminStats.counts.enseignants}</div>
            </div>
            <div className="bg-white p-4 rounded-lg border border-neutral-200 shadow-sm">
              <div className="flex items-center gap-1.5 text-xs text-neutral-500">
                <Building2 className="w-3.5 h-3.5" /> Salles
              </div>
              <div className="text-2xl font-bold text-[#1a237e] mt-1">{adminStats.counts.salles}</div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white p-4 rounded-lg border border-neutral-200 shadow-sm space-y-2">
              <h3 className="font-semibold text-[#1a237e] text-sm">Occupation des salles</h3>
              {adminStats.rooms.length === 0 ? (
                <p className="text-sm text-neutral-400">Aucune salle.</p>
              ) : (
                <ul className="divide-y divide-neutral-100 text-sm">
                  {adminStats.rooms.map((r, i) => (
                    <li key={i} className="py-2 flex justify-between">
                      <span>
                        <strong>{r.nom}</strong> <span className="text-xs text-neutral-500">({r.type})</span>
                      </span>
                      <span className="text-neutral-700">{r.seances} séance(s)</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="bg-white p-4 rounded-lg border border-neutral-200 shadow-sm space-y-2">
              <h3 className="font-semibold text-[#1a237e] text-sm">Charge horaire des enseignants</h3>
              {adminStats.teachers.length === 0 ? (
                <p className="text-sm text-neutral-400">Aucun enseignant.</p>
              ) : (
                <ul className="divide-y divide-neutral-100 text-sm">
                  {adminStats.teachers.map((t, i) => (
                    <li key={i} className="py-2 flex justify-between">
                      <strong>{t.nom}</strong>
                      <span className="text-neutral-700">{t.hours} h · {t.seances} séance(s)</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}

      {!isStaff && myData && (
        <div className="space-y-4">
          {user!.role === "etudiant" && myData.has_group === false && (
            <div className="text-sm text-amber-900 bg-amber-50 border border-amber-200 px-4 py-3 rounded-md">
              Votre compte étudiant n'est rattaché à aucun groupe. Contactez l'administrateur pour vous assigner un groupe afin de consulter votre emploi du temps.
            </div>
          )}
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
                className="flex items-center gap-1.5 px-3 py-2 bg-[#1a237e] hover:bg-[#283593] text-white text-xs rounded-md"
              >
                <Calendar className="w-3.5 h-3.5" /> Emploi du temps
              </Link>
            </div>
          </div>

          <div className="bg-white p-4 rounded-lg border border-neutral-200 shadow-sm space-y-2">
            <div className="flex justify-between items-center">
              <h3 className="font-semibold text-[#1a237e] text-sm">Mes cours aujourd'hui ({today})</h3>
              {user!.role === "enseignant" && (
                <Link to="/resources" className="flex items-center gap-1 text-xs text-indigo-700 hover:underline">
                  <School className="w-3.5 h-3.5" /> Gérer mes disponibilités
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

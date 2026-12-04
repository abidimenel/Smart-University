import { useEffect, useState } from "react";
import api from "./api";

interface SeanceItem {
  id: number;
  jour: string;
  heure_debut: string;
  heure_fin: string;
  statut: string;
  matiere_nom: string;
  enseignant_nom: string;
  groupe_nom: string;
  salle_nom: string;
}

const JOURS = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"];
const DEFAULT_SLOTS = [
  { heure_debut: "08:00", heure_fin: "09:30" },
  { heure_debut: "09:45", heure_fin: "11:15" },
  { heure_debut: "11:30", heure_fin: "13:00" },
  { heure_debut: "14:00", heure_fin: "15:30" },
  { heure_debut: "15:45", heure_fin: "17:15" },
];

export default function CalendarPage() {
  const [seances, setSeances] = useState<SeanceItem[]>([]);
  const [slots, setSlots] = useState(DEFAULT_SLOTS);
  const [filterType, setFilterType] = useState<"" | "groupe" | "enseignant" | "salle">("");
  const [filterId, setFilterId] = useState("");
  const [options, setOptions] = useState<{
    groupes: any[];
    enseignants: any[];
    salles: any[];
    periodes: any[];
  }>({ groupes: [], enseignants: [], salles: [], periodes: [] });
  const [periodeId, setPeriodeId] = useState("");

  useEffect(() => {
    Promise.all([
      api.get("/academic/groupes"),
      api.get("/resources/enseignants"),
      api.get("/resources/salles"),
      api.get("/academic/periodes"),
      api.get("/academic/creneaux"),
    ]).then(([g, e, s, p, c]) => {
      setOptions({ groupes: g.data, enseignants: e.data, salles: s.data, periodes: p.data });
      if (c.data.length > 0) setSlots(c.data);
    });
  }, []);

  useEffect(() => {
    const params: Record<string, string> = {};
    if (filterType && filterId) params[`${filterType}_id`] = filterId;
    if (periodeId) params.periode_id = periodeId;
    api.get("/planning/calendar", { params }).then((r) => setSeances(r.data));
  }, [filterType, filterId, periodeId]);

  const entityList =
    filterType === "groupe"
      ? options.groupes
      : filterType === "enseignant"
      ? options.enseignants
      : filterType === "salle"
      ? options.salles
      : [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap justify-between items-center gap-3">
        <h2 className="text-xl font-semibold text-[#1a237e]">Emploi du temps hebdomadaire</h2>

        <div className="flex flex-wrap gap-2">
          <select
            value={periodeId}
            onChange={(e) => setPeriodeId(e.target.value)}
            className="px-3 py-2 bg-white border border-neutral-300 rounded-md text-sm"
          >
            <option value="">Toutes les périodes</option>
            {options.periodes.map((p) => (
              <option key={p.id} value={p.id}>{p.nom}</option>
            ))}
          </select>

          <select
            value={filterType}
            onChange={(e) => {
              setFilterType(e.target.value as any);
              setFilterId("");
            }}
            className="px-3 py-2 bg-white border border-neutral-300 rounded-md text-sm"
          >
            <option value="">Tous les cours</option>
            <option value="groupe">Par Groupe</option>
            <option value="enseignant">Par Enseignant</option>
            <option value="salle">Par Salle</option>
          </select>

          {filterType && (
            <select
              value={filterId}
              onChange={(e) => setFilterId(e.target.value)}
              className="px-3 py-2 bg-white border border-neutral-300 rounded-md text-sm"
            >
              <option value="">-- Choisir --</option>
              {entityList.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.prenom ? `${o.prenom} ${o.nom}` : o.nom}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      <div className="overflow-x-auto bg-white rounded-lg shadow-sm border border-neutral-200">
        <table className="w-full border-collapse text-sm table-fixed min-w-[780px]">
          <thead>
            <tr className="bg-[#1a237e] text-white text-center">
              <th className="w-28 px-3 py-3 font-medium border border-[#283593]">Horaire</th>
              {JOURS.map((j) => (
                <th key={j} className="px-3 py-3 font-medium border border-[#283593]">{j}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {slots.map((slot, idx) => (
              <tr key={idx} className="even:bg-[#f8f9ff]">
                <td className="px-3 py-4 font-medium text-center border border-neutral-200 text-xs text-neutral-700">
                  {slot.heure_debut} – {slot.heure_fin}
                </td>
                {JOURS.map((jour) => {
                  const cell = seances.filter(
                    (s) => s.jour === jour && s.heure_debut === slot.heure_debut
                  );
                  return (
                    <td key={jour} className="p-2 border border-neutral-200 align-top">
                      <div className="space-y-1.5">
                        {cell.map((s) => (
                          <div
                            key={s.id}
                            className="p-2 rounded bg-[#e8eaf6] border-l-4 border-[#1a237e] text-xs space-y-0.5"
                          >
                            <div className="font-semibold text-[#1a237e]">{s.matiere_nom}</div>
                            <div>{s.enseignant_nom}</div>
                            <div className="text-neutral-600">
                              {s.groupe_nom} • {s.salle_nom}
                            </div>
                          </div>
                        ))}
                      </div>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

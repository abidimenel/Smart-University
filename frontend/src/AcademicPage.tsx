import { useState } from "react";
import { School, Users, X } from "lucide-react";
import api from "./api";
import CrudTabsPage, { TabDef } from "./CrudTabsPage";

const TABS: TabDef[] = [
  {
    key: "departements",
    label: "Départements",
    fields: [
      { name: "code", label: "Code", required: true },
      { name: "nom", label: "Nom", required: true },
    ],
  },
  {
    key: "filieres",
    label: "Filières",
    fields: [
      { name: "code", label: "Code", required: true },
      { name: "nom", label: "Nom", required: true },
      { name: "departement_id", label: "Département", type: "select", optionsKey: "departements", required: true },
    ],
  },
  {
    key: "niveaux",
    label: "Niveaux",
    fields: [
      { name: "nom", label: "Nom (ex: L1, ING1)", required: true },
      { name: "filiere_id", label: "Filière", type: "select", optionsKey: "filieres", required: true },
    ],
  },
  {
    key: "semestres",
    label: "Semestres",
    fields: [
      { name: "nom", label: "Nom (ex: S1, S2)", required: true },
      { name: "niveau_id", label: "Niveau", type: "select", optionsKey: "niveaux", required: true },
    ],
  },
  {
    key: "groupes",
    label: "Groupes",
    fields: [
      { name: "nom", label: "Nom", required: true },
      { name: "effectif", label: "Effectif", type: "number", required: true, defaultVal: 30 },
      { name: "niveau_id", label: "Niveau", type: "select", optionsKey: "niveaux", required: true },
      { name: "parent_id", label: "Groupe parent (si sous-groupe)", type: "select", optionsKey: "groupes" },
    ],
  },
  {
    key: "matieres",
    label: "Matières",
    fields: [
      { name: "code", label: "Code", required: true },
      { name: "nom", label: "Nom", required: true },
      { name: "volume_horaire", label: "Volume (h)", type: "number", required: true, defaultVal: 21 },
      { name: "niveau_id", label: "Niveau", type: "select", optionsKey: "niveaux", required: true },
      { name: "semestre_id", label: "Semestre", type: "select", optionsKey: "semestres" },
      { name: "groupe_ids", label: "Groupes associés", type: "multiselect", optionsKey: "groupes", defaultVal: [] },
    ],
  },
  {
    key: "periodes",
    label: "Périodes",
    fields: [
      { name: "nom", label: "Nom (ex: 2026-2027)", required: true },
      { name: "date_debut", label: "Début", type: "date", required: true },
      { name: "date_fin", label: "Fin", type: "date", required: true },
      { name: "jours_ouvrables", label: "Jours ouvrables", required: true, defaultVal: "Lundi,Mardi,Mercredi,Jeudi,Vendredi,Samedi" },
      { name: "is_active", label: "Active", type: "checkbox", defaultVal: true },
    ],
  },
  {
    key: "creneaux",
    label: "Créneaux",
    fields: [
      { name: "libelle", label: "Libellé (ex: Séance 1)", required: true },
      { name: "heure_debut", label: "Début (HH:MM)", type: "time", required: true, defaultVal: "08:00" },
      { name: "heure_fin", label: "Fin (HH:MM)", type: "time", required: true, defaultVal: "09:30" },
      { name: "periode_id", label: "Période", type: "select", optionsKey: "periodes", required: true },
    ],
  },
];

export default function AcademicPage() {
  const [selectedGroup, setSelectedGroup] = useState<{
    nom: string;
    students: { id: number; full_name: string; email: string }[];
    teachers: { id: number; full_name: string; matiere: string }[];
  } | null>(null);

  const handleRowClick = async (tabKey: string, row: any) => {
    if (tabKey !== "groupes") return;
    const { data } = await api.get(`/academic/groupes/${row.id}/students`);
    setSelectedGroup({ nom: row.nom, students: data.students, teachers: data.teachers });
  };

  return (
    <>
      <CrudTabsPage title="Structure Académique" basePath="/academic" tabs={TABS} onRowClick={handleRowClick} />

      {selectedGroup && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50" onClick={() => setSelectedGroup(null)}>
          <div className="bg-white p-6 rounded-xl w-[460px] max-w-[90vw] shadow-2xl space-y-4 max-h-[85vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-between items-center border-b border-neutral-200 pb-2">
              <h3 className="flex items-center gap-2 text-lg font-semibold text-[#1a237e]">
                <Users className="w-5 h-5" /> Classe — {selectedGroup.nom}
              </h3>
              <button onClick={() => setSelectedGroup(null)} className="text-neutral-500 hover:text-neutral-800 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <h4 className="flex items-center gap-1.5 text-xs font-semibold uppercase text-neutral-500">
                <School className="w-3.5 h-3.5" /> Enseignants assignés ({selectedGroup.teachers.length})
              </h4>
              {selectedGroup.teachers.length === 0 ? (
                <p className="text-sm text-neutral-400 py-2">Aucun enseignant assigné à cette classe.</p>
              ) : (
                <ul className="divide-y divide-neutral-100 text-sm">
                  {selectedGroup.teachers.map((t, idx) => (
                    <li key={`${t.id}-${idx}`} className="py-1.5 flex justify-between items-center">
                      <span className="font-medium">{t.full_name}</span>
                      <span className="text-xs text-[#1a237e] bg-indigo-50 px-2 py-0.5 rounded">{t.matiere}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="space-y-1.5 border-t border-neutral-200 pt-3">
              <h4 className="flex items-center gap-1.5 text-xs font-semibold uppercase text-neutral-500">
                <Users className="w-3.5 h-3.5" /> Étudiants ({selectedGroup.students.length})
              </h4>
              {selectedGroup.students.length === 0 ? (
                <p className="text-sm text-neutral-400 py-2">Aucun étudiant assigné à ce groupe.</p>
              ) : (
                <ul className="divide-y divide-neutral-100 text-sm">
                  {selectedGroup.students.map((s) => (
                    <li key={s.id} className="py-1.5 flex justify-between items-center">
                      <span className="font-medium">{s.full_name}</span>
                      <span className="text-xs text-neutral-500">{s.email}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

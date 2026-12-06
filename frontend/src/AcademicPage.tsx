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
  return <CrudTabsPage title="Structure Académique" basePath="/academic" tabs={TABS} />;
}

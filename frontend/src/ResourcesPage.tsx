import { useAuth } from "./auth";
import CrudTabsPage, { TabDef } from "./CrudTabsPage";

const TABS: TabDef[] = [
  {
    key: "enseignants",
    label: "Enseignants",
    fields: [
      { name: "nom", label: "Nom", required: true },
      { name: "prenom", label: "Prénom", required: true },
      { name: "email", label: "Email", type: "email" },
      { name: "grade", label: "Grade", required: true, defaultVal: "Enseignant" },
      { name: "matiere_ids", label: "Matières", type: "multiselect", optionsKey: "matieres", defaultVal: [] },
    ],
  },
  {
    key: "batiments",
    label: "Bâtiments",
    fields: [
      { name: "code", label: "Code", required: true },
      { name: "nom", label: "Nom", required: true },
    ],
  },
  {
    key: "salles",
    label: "Salles",
    fields: [
      { name: "nom", label: "Nom", required: true },
      { name: "batiment_id", label: "Bâtiment", type: "select", optionsKey: "batiments", required: true },
      { name: "etage", label: "Étage", required: true, defaultVal: "RDC" },
      { name: "capacite", label: "Capacité", type: "number", required: true, defaultVal: 30 },
      { name: "type", label: "Type", type: "enum", enumValues: ["cours", "TD", "TP", "laboratoire"], required: true, defaultVal: "cours" },
    ],
  },
  {
    key: "indisponibilites",
    label: "Maintenance Salles",
    fields: [
      { name: "salle_id", label: "Salle", type: "select", optionsKey: "salles", required: true },
      { name: "date_debut", label: "Début", type: "date", required: true },
      { name: "date_fin", label: "Fin", type: "date", required: true },
      { name: "motif", label: "Motif", required: true, defaultVal: "Maintenance" },
    ],
  },
  {
    key: "disponibilites",
    label: "Dispos Enseignants",
    fields: [
      { name: "enseignant_id", label: "Enseignant", type: "select", optionsKey: "enseignants", required: true },
      { name: "jour", label: "Jour", type: "enum", enumValues: ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"], required: true, defaultVal: "Lundi" },
      { name: "heure_debut", label: "Début", type: "time", required: true, defaultVal: "08:00" },
      { name: "heure_fin", label: "Fin", type: "time", required: true, defaultVal: "12:00" },
      { name: "type", label: "Statut", type: "enum", enumValues: ["disponible", "indisponible", "preference"], required: true, defaultVal: "disponible" },
    ],
  },
];

export default function ResourcesPage() {
  const { user } = useAuth();
  return (
    <CrudTabsPage
      title="Ressources & Disponibilités"
      basePath="/resources"
      tabs={TABS}
      extraRefs={{ matieres: "/academic/matieres" }}
      initialTab={user?.role === "enseignant" ? "disponibilites" : "enseignants"}
      canEditTab={(k) => user?.role !== "enseignant" || k === "disponibilites"}
    />
  );
}

import CrudTabsPage, { TabDef } from "./CrudTabsPage";

const TABS: TabDef[] = [
  {
    key: "besoins",
    label: "Besoins de cours",
    fields: [
      { name: "matiere_id", label: "Matière", type: "select", optionsKey: "matieres", required: true },
      { name: "enseignant_id", label: "Enseignant", type: "select", optionsKey: "enseignants", required: true },
      { name: "groupe_id", label: "Groupe", type: "select", optionsKey: "groupes", required: true },
      { name: "periode_id", label: "Période", type: "select", optionsKey: "periodes", required: true },
      { name: "type_seance", label: "Type séance", type: "enum", enumValues: ["cours", "TD", "TP", "laboratoire"], required: true, defaultVal: "cours" },
      { name: "duree_minutes", label: "Durée (min)", type: "number", required: true, defaultVal: 90 },
      { name: "seances_par_semaine", label: "Séances / sem.", type: "number", required: true, defaultVal: 1 },
      { name: "type_salle_requis", label: "Salle requise", type: "enum", enumValues: ["cours", "TD", "TP", "laboratoire"], required: true, defaultVal: "cours" },
    ],
  },
  {
    key: "contraintes",
    label: "Contraintes & Préférences",
    banner:
      "ℹ️ Ces contraintes personnalisées sont enregistrées à titre informatif ; le solveur OR-Tools applique automatiquement les contraintes dures structurelles (chevauchements, capacité, type de salle, indisponibilités).",
    fields: [
      { name: "nom", label: "Nom", required: true },
      { name: "type", label: "Type", type: "enum", enumValues: ["dure", "souple"], required: true, defaultVal: "dure" },
      { name: "categorie", label: "Catégorie", type: "enum", enumValues: ["horaire", "enseignant", "salle", "groupe"], required: true, defaultVal: "horaire" },
      { name: "description", label: "Description" },
      { name: "periode_id", label: "Période", type: "select", optionsKey: "periodes" },
      { name: "actif", label: "Active", type: "checkbox", defaultVal: true },
    ],
  },
];

export default function NeedsPage() {
  return (
    <CrudTabsPage
      title="Besoins & Contraintes"
      basePath="/planning"
      tabs={TABS}
      extraRefs={{
        matieres: "/academic/matieres",
        enseignants: "/resources/enseignants",
        groupes: "/academic/groupes",
        periodes: "/academic/periodes",
      }}
    />
  );
}

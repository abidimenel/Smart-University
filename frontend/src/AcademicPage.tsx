import { useEffect, useState, FormEvent } from "react";
import api from "./api";

type TabKey =
  | "departements"
  | "filieres"
  | "niveaux"
  | "semestres"
  | "groupes"
  | "matieres"
  | "periodes"
  | "creneaux";

interface FieldDef {
  name: string;
  label: string;
  type?: "text" | "number" | "date" | "time" | "select" | "multiselect" | "checkbox";
  optionsKey?: TabKey;
  required?: boolean;
  defaultVal?: any;
}

interface TabDef {
  key: TabKey;
  label: string;
  fields: FieldDef[];
}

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
  const [activeTab, setActiveTab] = useState<TabKey>("departements");
  const [data, setData] = useState<Record<TabKey, any[]>>({
    departements: [], filieres: [], niveaux: [], semestres: [],
    groupes: [], matieres: [], periodes: [], creneaux: [],
  });
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [form, setForm] = useState<Record<string, any>>({});
  const [error, setError] = useState("");

  const tab = TABS.find((t) => t.key === activeTab)!;

  const loadAll = async () => {
    const entries = await Promise.all(
      TABS.map(async (t) => [t.key, (await api.get(`/academic/${t.key}`)).data] as const)
    );
    setData(Object.fromEntries(entries) as Record<TabKey, any[]>);
  };

  useEffect(() => {
    loadAll();
  }, []);

  const labelFor = (key: TabKey, id: number | null) => {
    if (id == null) return "—";
    const found = data[key]?.find((x) => x.id === id);
    return found ? found.nom || found.libelle : `#${id}`;
  };

  const openCreate = () => {
    const init: Record<string, any> = {};
    tab.fields.forEach((f) => {
      init[f.name] = f.defaultVal !== undefined ? f.defaultVal : "";
    });
    setEditing(null);
    setForm(init);
    setError("");
    setShowModal(true);
  };

  const openEdit = (row: any) => {
    const init: Record<string, any> = {};
    tab.fields.forEach((f) => {
      init[f.name] = row[f.name] ?? (f.type === "multiselect" ? [] : "");
    });
    setEditing(row);
    setForm(init);
    setError("");
    setShowModal(true);
  };

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    const payload: Record<string, any> = {};
    tab.fields.forEach((f) => {
      let val = form[f.name];
      if (f.type === "number" || f.type === "select") {
        val = val === "" || val === null ? null : Number(val);
      }
      payload[f.name] = val;
    });
    try {
      if (editing) {
        await api.put(`/academic/${activeTab}/${editing.id}`, payload);
      } else {
        await api.post(`/academic/${activeTab}`, payload);
      }
      setShowModal(false);
      await loadAll();
    } catch (err: any) {
      setError(err.response?.data?.detail || "Erreur lors de l'enregistrement");
    }
  };

  const remove = async (row: any) => {
    if (!confirm(`Supprimer "${row.nom || row.libelle}" ?`)) return;
    await api.delete(`/academic/${activeTab}/${row.id}`);
    await loadAll();
  };

  const toggleGroup = (id: number) => {
    const cur: number[] = form.groupe_ids || [];
    setForm({
      ...form,
      groupe_ids: cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id],
    });
  };

  const renderCell = (row: any, f: FieldDef) => {
    const val = row[f.name];
    if (f.type === "select" && f.optionsKey) return labelFor(f.optionsKey, val);
    if (f.type === "multiselect" && f.optionsKey) {
      return (val as number[]).map((id) => labelFor(f.optionsKey!, id)).join(", ") || "—";
    }
    if (f.type === "checkbox") return val ? "🟢 Oui" : "🔴 Non";
    return val ?? "—";
  };

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center">
        <h2 className="text-xl font-semibold text-[#1a237e]">Structure Académique</h2>
        <button
          onClick={openCreate}
          className="px-4 py-2 bg-[#1a237e] hover:bg-[#283593] text-white text-sm font-medium rounded-md cursor-pointer"
        >
          + Nouveau
        </button>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-1 border-b border-neutral-200 pb-2">
        {TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => setActiveTab(t.key)}
            className={`px-3 py-1.5 text-sm rounded-md cursor-pointer transition-colors ${
              activeTab === t.key
                ? "bg-[#1a237e] text-white font-medium"
                : "bg-white text-neutral-600 hover:bg-neutral-100 border border-neutral-200"
            }`}
          >
            {t.label} ({data[t.key].length})
          </button>
        ))}
      </div>

      {/* Table */}
      <div className="overflow-x-auto bg-white rounded-lg shadow-sm border border-neutral-200">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="bg-[#1a237e] text-white text-left">
              <th className="px-4 py-3 font-medium border border-[#283593]">ID</th>
              {tab.fields.map((f) => (
                <th key={f.name} className="px-4 py-3 font-medium border border-[#283593]">
                  {f.label}
                </th>
              ))}
              <th className="px-4 py-3 font-medium border border-[#283593]">Actions</th>
            </tr>
          </thead>
          <tbody>
            {data[activeTab].map((row) => (
              <tr key={row.id} className="even:bg-[#f8f9ff] hover:bg-[#e8eaf6]">
                <td className="px-4 py-2.5 border border-neutral-200">{row.id}</td>
                {tab.fields.map((f) => (
                  <td key={f.name} className="px-4 py-2.5 border border-neutral-200">
                    {renderCell(row, f)}
                  </td>
                ))}
                <td className="px-4 py-2.5 border border-neutral-200 space-x-1 whitespace-nowrap">
                  <button onClick={() => openEdit(row)} title="Modifier" className="p-1 rounded hover:bg-neutral-200 cursor-pointer">✏️</button>
                  <button onClick={() => remove(row)} title="Supprimer" className="p-1 rounded hover:bg-neutral-200 cursor-pointer">🗑️</button>
                </td>
              </tr>
            ))}
            {data[activeTab].length === 0 && (
              <tr>
                <td colSpan={tab.fields.length + 2} className="px-4 py-6 text-center text-neutral-400">
                  Aucun élément enregistré
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Modal */}
      {showModal && (
        <div
          className="fixed inset-0 bg-black/40 flex items-center justify-center z-50"
          onClick={() => setShowModal(false)}
        >
          <form
            className="bg-white p-7 rounded-xl w-[440px] max-w-[90vw] shadow-2xl space-y-3 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
            onSubmit={save}
          >
            <h3 className="text-lg font-semibold text-[#1a237e]">
              {editing ? `Modifier (${tab.label})` : `Nouveau (${tab.label})`}
            </h3>

            {tab.fields.map((f) => (
              <div key={f.name} className="space-y-1">
                <label className="block text-xs font-medium text-neutral-600">{f.label}</label>
                {f.type === "select" && f.optionsKey ? (
                  <select
                    value={form[f.name] ?? ""}
                    onChange={(e) => setForm({ ...form, [f.name]: e.target.value })}
                    required={f.required}
                    className="w-full px-3 py-2 border border-neutral-300 rounded-md text-sm bg-white focus:outline-none focus:border-[#1a237e]"
                  >
                    <option value="">-- Sélectionner --</option>
                    {data[f.optionsKey]
                      .filter((opt) => !(activeTab === "groupes" && editing && opt.id === editing.id))
                      .map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.nom || opt.libelle}
                        </option>
                      ))}
                  </select>
                ) : f.type === "multiselect" && f.optionsKey ? (
                  <div className="max-h-28 overflow-y-auto border border-neutral-300 rounded-md p-2 space-y-1">
                    {data[f.optionsKey].map((opt) => (
                      <label key={opt.id} className="flex items-center gap-2 text-sm cursor-pointer">
                        <input
                          type="checkbox"
                          checked={(form[f.name] || []).includes(opt.id)}
                          onChange={() => toggleGroup(opt.id)}
                        />
                        {opt.nom}
                      </label>
                    ))}
                  </div>
                ) : f.type === "checkbox" ? (
                  <input
                    type="checkbox"
                    checked={Boolean(form[f.name])}
                    onChange={(e) => setForm({ ...form, [f.name]: e.target.checked })}
                  />
                ) : (
                  <input
                    type={f.type || "text"}
                    value={form[f.name] ?? ""}
                    onChange={(e) => setForm({ ...form, [f.name]: e.target.value })}
                    required={f.required}
                    className="w-full px-3 py-2 border border-neutral-300 rounded-md text-sm focus:outline-none focus:border-[#1a237e]"
                  />
                )}
              </div>
            ))}

            {error && (
              <div className="text-sm text-red-700 bg-red-50 px-3 py-2 rounded-md">{error}</div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="px-4 py-2 text-sm border border-neutral-300 rounded-md hover:bg-neutral-100 cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-sm bg-[#1a237e] hover:bg-[#283593] text-white rounded-md cursor-pointer"
              >
                {editing ? "Modifier" : "Créer"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

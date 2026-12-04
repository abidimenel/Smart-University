import { useEffect, useState, FormEvent } from "react";
import api from "./api";

type TabKey = "besoins" | "contraintes";
type RefKey = "matieres" | "enseignants" | "groupes" | "periodes";

interface FieldDef {
  name: string;
  label: string;
  type?: "text" | "number" | "select" | "enum" | "checkbox";
  optionsKey?: RefKey;
  enumValues?: string[];
  required?: boolean;
  defaultVal?: any;
}

const TABS: { key: TabKey; label: string; fields: FieldDef[] }[] = [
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
  const [activeTab, setActiveTab] = useState<TabKey>("besoins");
  const [items, setItems] = useState<Record<TabKey, any[]>>({ besoins: [], contraintes: [] });
  const [refs, setRefs] = useState<Record<RefKey, any[]>>({ matieres: [], enseignants: [], groupes: [], periodes: [] });
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [form, setForm] = useState<Record<string, any>>({});
  const [error, setError] = useState("");

  const tab = TABS.find((t) => t.key === activeTab)!;

  const loadAll = async () => {
    const [bes, con, mat, ens, grp, per] = await Promise.all([
      api.get("/planning/besoins"),
      api.get("/planning/contraintes"),
      api.get("/academic/matieres"),
      api.get("/resources/enseignants"),
      api.get("/academic/groupes"),
      api.get("/academic/periodes"),
    ]);
    setItems({ besoins: bes.data, contraintes: con.data });
    setRefs({ matieres: mat.data, enseignants: ens.data, groupes: grp.data, periodes: per.data });
  };

  useEffect(() => {
    loadAll();
  }, []);

  const labelFor = (key: RefKey, id: number | null) => {
    if (id == null) return "—";
    const found = refs[key]?.find((x) => x.id === id);
    if (!found) return `#${id}`;
    return found.prenom ? `${found.prenom} ${found.nom}` : found.nom;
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
      init[f.name] = row[f.name] ?? "";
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
        await api.put(`/planning/${activeTab}/${editing.id}`, payload);
      } else {
        await api.post(`/planning/${activeTab}`, payload);
      }
      setShowModal(false);
      await loadAll();
    } catch (err: any) {
      setError(err.response?.data?.detail || "Erreur lors de l'enregistrement");
    }
  };

  const remove = async (row: any) => {
    if (!confirm("Supprimer cet élément ?")) return;
    await api.delete(`/planning/${activeTab}/${row.id}`);
    await loadAll();
  };

  const renderCell = (row: any, f: FieldDef) => {
    const val = row[f.name];
    if (f.type === "select" && f.optionsKey) return labelFor(f.optionsKey, val);
    if (f.type === "checkbox") return val ? "🟢 Oui" : "🔴 Non";
    return val ?? "—";
  };

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center">
        <h2 className="text-xl font-semibold text-[#1a237e]">Besoins & Contraintes</h2>
        <button
          onClick={openCreate}
          className="px-4 py-2 bg-[#1a237e] hover:bg-[#283593] text-white text-sm font-medium rounded-md cursor-pointer"
        >
          + Nouveau
        </button>
      </div>

      <div className="flex gap-1 border-b border-neutral-200 pb-2">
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
            {t.label} ({items[t.key].length})
          </button>
        ))}
      </div>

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
            {items[activeTab].map((row) => (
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
            {items[activeTab].length === 0 && (
              <tr>
                <td colSpan={tab.fields.length + 2} className="px-4 py-6 text-center text-neutral-400">
                  Aucun élément enregistré
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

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
                    {refs[f.optionsKey].map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.prenom ? `${opt.prenom} ${opt.nom}` : opt.nom}
                      </option>
                    ))}
                  </select>
                ) : f.type === "enum" && f.enumValues ? (
                  <select
                    value={form[f.name] ?? ""}
                    onChange={(e) => setForm({ ...form, [f.name]: e.target.value })}
                    required={f.required}
                    className="w-full px-3 py-2 border border-neutral-300 rounded-md text-sm bg-white focus:outline-none focus:border-[#1a237e]"
                  >
                    {f.enumValues.map((v) => (
                      <option key={v} value={v}>{v}</option>
                    ))}
                  </select>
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

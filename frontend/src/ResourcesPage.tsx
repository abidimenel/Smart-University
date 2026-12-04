import { useEffect, useState, FormEvent } from "react";
import api from "./api";
import { useAuth } from "./auth";

type TabKey = "enseignants" | "batiments" | "salles" | "indisponibilites" | "disponibilites";
type DataKey = TabKey | "matieres";

interface FieldDef {
  name: string;
  label: string;
  type?: "text" | "email" | "number" | "date" | "time" | "select" | "multiselect" | "enum";
  optionsKey?: DataKey;
  enumValues?: string[];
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
  const [activeTab, setActiveTab] = useState<TabKey>(
    user?.role === "enseignant" ? "disponibilites" : "enseignants"
  );
  const [data, setData] = useState<Record<DataKey, any[]>>({
    enseignants: [], batiments: [], salles: [], indisponibilites: [], disponibilites: [], matieres: [],
  });
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [form, setForm] = useState<Record<string, any>>({});
  const [error, setError] = useState("");

  const tab = TABS.find((t) => t.key === activeTab)!;
  const canEdit = user?.role !== "enseignant" || activeTab === "disponibilites";

  const loadAll = async () => {
    const [ens, bat, sal, ind, dis, mat] = await Promise.all([
      api.get("/resources/enseignants"),
      api.get("/resources/batiments"),
      api.get("/resources/salles"),
      api.get("/resources/indisponibilites"),
      api.get("/resources/disponibilites"),
      api.get("/academic/matieres"),
    ]);
    setData({
      enseignants: ens.data,
      batiments: bat.data,
      salles: sal.data,
      indisponibilites: ind.data,
      disponibilites: dis.data,
      matieres: mat.data,
    });
  };

  useEffect(() => {
    loadAll();
  }, []);

  const labelFor = (key: DataKey, id: number | null) => {
    if (id == null) return "—";
    const found = data[key]?.find((x) => x.id === id);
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
      } else if (f.type === "email" && val === "") {
        val = null;
      }
      payload[f.name] = val;
    });
    try {
      if (editing) {
        await api.put(`/resources/${activeTab}/${editing.id}`, payload);
      } else {
        await api.post(`/resources/${activeTab}`, payload);
      }
      setShowModal(false);
      await loadAll();
    } catch (err: any) {
      setError(err.response?.data?.detail || "Erreur lors de l'enregistrement");
    }
  };

  const remove = async (row: any) => {
    if (!confirm(`Supprimer cet élément ?`)) return;
    await api.delete(`/resources/${activeTab}/${row.id}`);
    await loadAll();
  };

  const toggleMatiere = (id: number) => {
    const cur: number[] = form.matiere_ids || [];
    setForm({
      ...form,
      matiere_ids: cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id],
    });
  };

  const renderCell = (row: any, f: FieldDef) => {
    const val = row[f.name];
    if (f.type === "select" && f.optionsKey) return labelFor(f.optionsKey, val);
    if (f.type === "multiselect" && f.optionsKey) {
      return (val as number[]).map((id) => labelFor(f.optionsKey!, id)).join(", ") || "—";
    }
    return val || "—";
  };

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center">
        <h2 className="text-xl font-semibold text-[#1a237e]">Ressources & Disponibilités</h2>
        {canEdit && (
          <button
            onClick={openCreate}
            className="px-4 py-2 bg-[#1a237e] hover:bg-[#283593] text-white text-sm font-medium rounded-md cursor-pointer"
          >
            + Nouveau
          </button>
        )}
      </div>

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
              {canEdit && <th className="px-4 py-3 font-medium border border-[#283593]">Actions</th>}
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
                {canEdit && (
                  <td className="px-4 py-2.5 border border-neutral-200 space-x-1 whitespace-nowrap">
                    <button onClick={() => openEdit(row)} title="Modifier" className="p-1 rounded hover:bg-neutral-200 cursor-pointer">✏️</button>
                    <button onClick={() => remove(row)} title="Supprimer" className="p-1 rounded hover:bg-neutral-200 cursor-pointer">🗑️</button>
                  </td>
                )}
              </tr>
            ))}
            {data[activeTab].length === 0 && (
              <tr>
                <td colSpan={tab.fields.length + (canEdit ? 2 : 1)} className="px-4 py-6 text-center text-neutral-400">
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
                    {data[f.optionsKey].map((opt) => (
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
                ) : f.type === "multiselect" && f.optionsKey ? (
                  <div className="max-h-28 overflow-y-auto border border-neutral-300 rounded-md p-2 space-y-1">
                    {data[f.optionsKey].map((opt) => (
                      <label key={opt.id} className="flex items-center gap-2 text-sm cursor-pointer">
                        <input
                          type="checkbox"
                          checked={(form[f.name] || []).includes(opt.id)}
                          onChange={() => toggleMatiere(opt.id)}
                        />
                        {opt.nom}
                      </label>
                    ))}
                  </div>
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

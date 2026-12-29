import { FormEvent, useEffect, useState } from "react";
import { Info, Pencil, Trash2 } from "lucide-react";
import api from "./api";

export interface FieldDef {
  name: string;
  label: string;
  type?: "text" | "email" | "number" | "date" | "time" | "select" | "multiselect" | "enum" | "checkbox";
  optionsKey?: string;
  enumValues?: string[];
  required?: boolean;
  defaultVal?: any;
}

export interface TabDef {
  key: string;
  label: string;
  fields: FieldDef[];
  banner?: string;
}

interface CrudTabsPageProps {
  title: string;
  basePath: string;
  tabs: TabDef[];
  extraRefs?: Record<string, string>; // key -> full API path (e.g. { matieres: "/academic/matieres" })
  initialTab?: string;
  canEditTab?: (tabKey: string) => boolean;
  onRowClick?: (tabKey: string, row: any) => void;
}

export default function CrudTabsPage({
  title,
  basePath,
  tabs,
  extraRefs = {},
  initialTab,
  canEditTab = () => true,
  onRowClick,
}: CrudTabsPageProps) {
  const [activeTab, setActiveTab] = useState(initialTab || tabs[0].key);
  const [data, setData] = useState<Record<string, any[]>>({});
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [form, setForm] = useState<Record<string, any>>({});
  const [error, setError] = useState("");

  const tab = tabs.find((t) => t.key === activeTab) || tabs[0];
  const canEdit = canEditTab(activeTab);
  const rows = data[activeTab] || [];

  // shortcut: loads all tabs on mount; switch to per-tab fetch if tables exceed ~1000 rows
  const loadAll = async () => {
    const requests = [
      ...tabs.map(async (t) => [t.key, (await api.get(`${basePath}/${t.key}`)).data] as const),
      ...Object.entries(extraRefs).map(async ([k, url]) => [k, (await api.get(url)).data] as const),
    ];
    setData(Object.fromEntries(await Promise.all(requests)));
  };

  useEffect(() => {
    loadAll();
  }, []);

  const labelFor = (key: string, id: number | null) => {
    if (id == null) return "—";
    const found = data[key]?.find((x) => x.id === id);
    if (!found) return `#${id}`;
    return found.prenom ? `${found.prenom} ${found.nom}` : found.nom || found.libelle;
  };

  const openCreate = () => {
    const init: Record<string, any> = {};
    tab.fields.forEach((f) => {
      init[f.name] = f.defaultVal !== undefined ? f.defaultVal : f.type === "multiselect" ? [] : "";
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
        await api.put(`${basePath}/${activeTab}/${editing.id}`, payload);
      } else {
        await api.post(`${basePath}/${activeTab}`, payload);
      }
      setShowModal(false);
      await loadAll();
    } catch (err: any) {
      setError(err.response?.data?.detail || "Erreur lors de l'enregistrement");
    }
  };

  const remove = async (row: any) => {
    if (!confirm(`Supprimer "${row.nom || row.libelle || `#${row.id}`}" ?`)) return;
    await api.delete(`${basePath}/${activeTab}/${row.id}`);
    await loadAll();
  };

  const toggleMulti = (fieldName: string, id: number) => {
    const cur: number[] = form[fieldName] || [];
    setForm({
      ...form,
      [fieldName]: cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id],
    });
  };

  const renderCell = (row: any, f: FieldDef) => {
    const val = row[f.name];
    if (f.type === "select" && f.optionsKey) return labelFor(f.optionsKey, val);
    if (f.type === "multiselect" && f.optionsKey) {
      return (val as number[])?.map((id) => labelFor(f.optionsKey!, id)).join(", ") || "—";
    }
    if (f.type === "checkbox") {
      return (
        <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-medium ${val ? "bg-emerald-100 text-emerald-800" : "bg-red-100 text-red-800"}`}>
          {val ? "Oui" : "Non"}
        </span>
      );
    }
    return val ?? "—";
  };

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center">
        <h2 className="text-xl font-semibold text-[#1a237e]">{title}</h2>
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
        {tabs.map((t) => (
          <button
            key={t.key}
            onClick={() => setActiveTab(t.key)}
            className={`px-3 py-1.5 text-sm rounded-md cursor-pointer transition-colors ${
              activeTab === t.key
                ? "bg-[#1a237e] text-white font-medium"
                : "bg-white text-neutral-600 hover:bg-neutral-100 border border-neutral-200"
            }`}
          >
            {t.label} ({(data[t.key] || []).length})
          </button>
        ))}
      </div>

      {tab.banner && (
        <div className="flex items-center gap-2 text-xs text-indigo-900 bg-indigo-50 border border-indigo-200 px-3 py-2 rounded-md">
          <Info className="w-4 h-4 shrink-0" />
          <span>{tab.banner}</span>
        </div>
      )}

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
            {rows.map((row) => (
              <tr
                key={row.id}
                onClick={() => onRowClick?.(activeTab, row)}
                className={`even:bg-[#f8f9ff] hover:bg-[#e8eaf6] ${onRowClick ? "cursor-pointer" : ""}`}
              >
                <td className="px-4 py-2.5 border border-neutral-200">{row.id}</td>
                {tab.fields.map((f) => (
                  <td key={f.name} className="px-4 py-2.5 border border-neutral-200">
                    {renderCell(row, f)}
                  </td>
                ))}
                {canEdit && (
                  <td className="px-4 py-2.5 border border-neutral-200 space-x-1 whitespace-nowrap">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        openEdit(row);
                      }}
                      title="Modifier"
                      className="p-1.5 rounded hover:bg-neutral-200 text-neutral-700 cursor-pointer"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        remove(row);
                      }}
                      title="Supprimer"
                      className="p-1.5 rounded hover:bg-red-100 text-red-600 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                )}
              </tr>
            ))}
            {rows.length === 0 && (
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
                    {(data[f.optionsKey] || [])
                      .filter((opt) => !(activeTab === "groupes" && editing && opt.id === editing.id))
                      .map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.prenom ? `${opt.prenom} ${opt.nom}` : opt.nom || opt.libelle}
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
                    {(data[f.optionsKey] || []).map((opt) => (
                      <label key={opt.id} className="flex items-center gap-2 text-sm cursor-pointer">
                        <input
                          type="checkbox"
                          checked={(form[f.name] || []).includes(opt.id)}
                          onChange={() => toggleMulti(f.name, opt.id)}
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

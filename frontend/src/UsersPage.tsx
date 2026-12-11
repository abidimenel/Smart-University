import { useEffect, useState, FormEvent } from "react";
import { Lock, Pencil, Trash2, Unlock } from "lucide-react";
import api from "./api";
import type { Groupe, User } from "./types";

const ROLES = ["admin", "responsable", "enseignant", "etudiant"] as const;

export default function UsersPage() {
  const [users, setUsers] = useState<User[]>([]);
  const [groupes, setGroupes] = useState<Groupe[]>([]);
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<User | null>(null);
  const [form, setForm] = useState({ email: "", password: "", full_name: "", role: "etudiant", groupe_id: "" });
  const [filter, setFilter] = useState({ role: "", is_active: "", q: "" });
  const [error, setError] = useState("");

  useEffect(() => {
    api.get("/academic/groupes").then((r) => setGroupes(r.data));
  }, []);

  const load = () => {
    const params: Record<string, string | boolean> = {};
    if (filter.role) params.role = filter.role;
    if (filter.is_active) params.is_active = filter.is_active === "true";
    if (filter.q) params.q = filter.q;
    api.get("/users", { params }).then((r) => setUsers(r.data));
  };

  useEffect(load, [filter.role, filter.is_active, filter.q]);

  const openCreate = () => {
    setEditing(null);
    setForm({ email: "", password: "", full_name: "", role: "etudiant", groupe_id: "" });
    setError("");
    setShowModal(true);
  };

  const openEdit = (u: User) => {
    setEditing(u);
    setForm({
      email: u.email,
      password: "",
      full_name: u.full_name,
      role: u.role,
      groupe_id: u.groupe_id ? String(u.groupe_id) : "",
    });
    setError("");
    setShowModal(true);
  };

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    const groupe_id = form.role === "etudiant" && form.groupe_id ? Number(form.groupe_id) : null;
    try {
      if (editing) {
        await api.put(`/users/${editing.id}`, {
          email: form.email,
          full_name: form.full_name,
          role: form.role,
          groupe_id,
        });
      } else {
        await api.post("/users", { ...form, groupe_id });
      }
      setShowModal(false);
      load();
    } catch (err: any) {
      setError(err.response?.data?.detail || "Erreur");
    }
  };

  const toggleActive = async (u: User) => {
    await api.patch(`/users/${u.id}/${u.is_active ? "deactivate" : "activate"}`);
    load();
  };

  const remove = async (u: User) => {
    if (!confirm(`Supprimer ${u.full_name} ?`)) return;
    await api.delete(`/users/${u.id}`);
    load();
  };

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center">
        <h2 className="text-xl font-semibold text-[#1a237e]">Gestion des Comptes</h2>
        <button
          onClick={openCreate}
          className="px-4 py-2 bg-[#1a237e] hover:bg-[#283593] text-white text-sm font-medium rounded-md cursor-pointer"
        >
          + Nouveau
        </button>
      </div>

      <div className="flex flex-wrap gap-3">
        <select
          value={filter.role}
          onChange={(e) => setFilter((f) => ({ ...f, role: e.target.value }))}
          className="px-3 py-2 bg-white border border-neutral-300 rounded-md text-sm"
        >
          <option value="">Tous les rôles</option>
          {ROLES.map((r) => (
            <option key={r} value={r}>{r}</option>
          ))}
        </select>
        <select
          value={filter.is_active}
          onChange={(e) => setFilter((f) => ({ ...f, is_active: e.target.value }))}
          className="px-3 py-2 bg-white border border-neutral-300 rounded-md text-sm"
        >
          <option value="">Tous les statuts</option>
          <option value="true">Actifs</option>
          <option value="false">Inactifs</option>
        </select>
        <input
          placeholder="Rechercher..."
          value={filter.q}
          onChange={(e) => setFilter((f) => ({ ...f, q: e.target.value }))}
          className="px-3 py-2 bg-white border border-neutral-300 rounded-md text-sm min-w-52"
        />
      </div>

      <div className="overflow-x-auto bg-white rounded-lg shadow-sm border border-neutral-200">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="bg-[#1a237e] text-white text-left">
              <th className="px-4 py-3 font-medium border border-[#283593]">ID</th>
              <th className="px-4 py-3 font-medium border border-[#283593]">Nom</th>
              <th className="px-4 py-3 font-medium border border-[#283593]">Email</th>
              <th className="px-4 py-3 font-medium border border-[#283593]">Rôle</th>
              <th className="px-4 py-3 font-medium border border-[#283593]">Statut</th>
              <th className="px-4 py-3 font-medium border border-[#283593]">Actions</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} className="even:bg-[#f8f9ff] hover:bg-[#e8eaf6]">
                <td className="px-4 py-2.5 border border-neutral-200">{u.id}</td>
                <td className="px-4 py-2.5 border border-neutral-200">{u.full_name}</td>
                <td className="px-4 py-2.5 border border-neutral-200">{u.email}</td>
                <td className="px-4 py-2.5 border border-neutral-200">{u.role}</td>
                <td className="px-4 py-2.5 border border-neutral-200">
                  <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-medium ${u.is_active ? "bg-emerald-100 text-emerald-800" : "bg-red-100 text-red-800"}`}>
                    {u.is_active ? "Actif" : "Inactif"}
                  </span>
                </td>
                <td className="px-4 py-2.5 border border-neutral-200 space-x-1">
                  <button onClick={() => openEdit(u)} title="Modifier" className="p-1.5 rounded hover:bg-neutral-200 text-neutral-700 cursor-pointer">
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => toggleActive(u)}
                    title={u.is_active ? "Désactiver" : "Activer"}
                    className="p-1.5 rounded hover:bg-neutral-200 text-neutral-700 cursor-pointer"
                  >
                    {u.is_active ? <Lock className="w-4 h-4" /> : <Unlock className="w-4 h-4" />}
                  </button>
                  <button onClick={() => remove(u)} title="Supprimer" className="p-1.5 rounded hover:bg-red-100 text-red-600 cursor-pointer">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </td>
              </tr>
            ))}
            {users.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-neutral-400">
                  Aucun utilisateur trouvé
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
            className="bg-white p-7 rounded-xl w-[420px] max-w-[90vw] shadow-2xl space-y-3"
            onClick={(e) => e.stopPropagation()}
            onSubmit={save}
          >
            <h3 className="text-lg font-semibold text-[#1a237e]">
              {editing ? "Modifier le compte" : "Nouveau compte"}
            </h3>
            <input
              placeholder="Nom complet"
              value={form.full_name}
              onChange={(e) => setForm((f) => ({ ...f, full_name: e.target.value }))}
              required
              className="w-full px-3 py-2 border border-neutral-300 rounded-md text-sm focus:outline-none focus:border-[#1a237e]"
            />
            <input
              placeholder="Email"
              type="email"
              value={form.email}
              onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
              required
              className="w-full px-3 py-2 border border-neutral-300 rounded-md text-sm focus:outline-none focus:border-[#1a237e]"
            />
            {!editing && (
              <input
                placeholder="Mot de passe (min 6 caractères)"
                type="password"
                value={form.password}
                onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
                required
                minLength={6}
                className="w-full px-3 py-2 border border-neutral-300 rounded-md text-sm focus:outline-none focus:border-[#1a237e]"
              />
            )}
            <select
              value={form.role}
              onChange={(e) => setForm((f) => ({ ...f, role: e.target.value }))}
              className="w-full px-3 py-2 border border-neutral-300 rounded-md text-sm bg-white focus:outline-none focus:border-[#1a237e]"
            >
              {ROLES.map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
            {form.role === "etudiant" && (
              <select
                value={form.groupe_id}
                onChange={(e) => setForm((f) => ({ ...f, groupe_id: e.target.value }))}
                className="w-full px-3 py-2 border border-neutral-300 rounded-md text-sm bg-white focus:outline-none focus:border-[#1a237e]"
              >
                <option value="">-- Groupe (optionnel) --</option>
                {groupes.map((g) => (
                  <option key={g.id} value={g.id}>{g.nom}</option>
                ))}
              </select>
            )}
            {error && (
              <div className="text-sm text-red-700 bg-red-50 px-3 py-2 rounded-md">
                {error}
              </div>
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

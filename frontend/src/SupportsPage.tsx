import { FormEvent, useEffect, useState } from "react";
import { Download, FileText, Trash2, Upload } from "lucide-react";
import api from "./api";
import { useAuth } from "./auth";

interface SupportItem {
  id: number;
  titre: string;
  filename: string;
  matiere_id: number | null;
  matiere_nom: string | null;
  groupe_ids: number[];
  groupe_noms: string[];
  created_at: string;
}

export default function SupportsPage() {
  const { user } = useAuth();
  const canUpload = user && ["admin", "responsable", "enseignant"].includes(user.role);

  const [supports, setSupports] = useState<SupportItem[]>([]);
  const [groupes, setGroupes] = useState<any[]>([]);
  const [matieres, setMatieres] = useState<any[]>([]);
  const [showModal, setShowModal] = useState(false);
  const [titre, setTitre] = useState("");
  const [matiereId, setMatiereId] = useState("");
  const [selectedGroupes, setSelectedGroupes] = useState<number[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [uploading, setUploading] = useState(false);

  const load = () => {
    api.get("/supports").then((r) => setSupports(r.data));
  };

  useEffect(() => {
    load();
    if (canUpload) {
      Promise.all([api.get("/academic/groupes"), api.get("/academic/matieres")]).then(([g, m]) => {
        setGroupes(g.data);
        setMatieres(m.data);
      });
    }
  }, [canUpload]);

  const toggleGroupe = (id: number) => {
    setSelectedGroupes((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  };

  const handleUpload = async (e: FormEvent) => {
    e.preventDefault();
    if (!file) return setError("Veuillez choisir un fichier.");
    if (selectedGroupes.length === 0) return setError("Sélectionnez au moins une classe.");
    setError("");
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("titre", titre);
      fd.append("groupe_ids", selectedGroupes.join(","));
      if (matiereId) fd.append("matiere_id", matiereId);
      fd.append("file", file);
      await api.post("/supports", fd);
      setShowModal(false);
      setTitre("");
      setMatiereId("");
      setSelectedGroupes([]);
      setFile(null);
      load();
    } catch (err: any) {
      setError(err.response?.data?.detail || "Erreur lors de l'envoi");
    } finally {
      setUploading(false);
    }
  };

  const downloadFile = async (s: SupportItem) => {
    const res = await api.get(`/supports/${s.id}/download`, { responseType: "blob" });
    const url = URL.createObjectURL(res.data);
    const a = document.createElement("a");
    a.href = url;
    a.download = s.filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const remove = async (s: SupportItem) => {
    if (!confirm(`Supprimer "${s.titre}" ?`)) return;
    await api.delete(`/supports/${s.id}`);
    load();
  };

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center">
        <h2 className="text-xl font-semibold text-[#1a237e]">Supports de cours</h2>
        {canUpload && (
          <button
            onClick={() => {
              setError("");
              setShowModal(true);
            }}
            className="flex items-center gap-1.5 px-4 py-2 bg-[#1a237e] hover:bg-[#283593] text-white text-sm font-medium rounded-md cursor-pointer"
          >
            <Upload className="w-4 h-4" /> Ajouter un support
          </button>
        )}
      </div>

      <div className="overflow-x-auto bg-white rounded-lg shadow-sm border border-neutral-200">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="bg-[#1a237e] text-white text-left">
              <th className="px-4 py-3 font-medium border border-[#283593]">Titre</th>
              <th className="px-4 py-3 font-medium border border-[#283593]">Fichier</th>
              <th className="px-4 py-3 font-medium border border-[#283593]">Matière</th>
              <th className="px-4 py-3 font-medium border border-[#283593]">Classes</th>
              <th className="px-4 py-3 font-medium border border-[#283593]">Date</th>
              <th className="px-4 py-3 font-medium border border-[#283593]">Actions</th>
            </tr>
          </thead>
          <tbody>
            {supports.map((s) => (
              <tr key={s.id} className="even:bg-[#f8f9ff] hover:bg-[#e8eaf6]">
                <td className="px-4 py-2.5 border border-neutral-200 font-medium">{s.titre}</td>
                <td className="px-4 py-2.5 border border-neutral-200">
                  <span className="inline-flex items-center gap-1.5 text-neutral-700">
                    <FileText className="w-3.5 h-3.5 text-[#1a237e]" /> {s.filename}
                  </span>
                </td>
                <td className="px-4 py-2.5 border border-neutral-200">{s.matiere_nom || "—"}</td>
                <td className="px-4 py-2.5 border border-neutral-200">{s.groupe_noms.join(", ") || "—"}</td>
                <td className="px-4 py-2.5 border border-neutral-200 text-xs whitespace-nowrap">
                  {new Date(s.created_at).toLocaleDateString("fr-FR")}
                </td>
                <td className="px-4 py-2.5 border border-neutral-200 space-x-1 whitespace-nowrap">
                  <button
                    onClick={() => downloadFile(s)}
                    title="Télécharger"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-indigo-50 hover:bg-indigo-100 text-[#1a237e] text-xs font-medium cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" /> Télécharger
                  </button>
                  {canUpload && (
                    <button
                      onClick={() => remove(s)}
                      title="Supprimer"
                      className="p-1.5 rounded hover:bg-red-100 text-red-600 cursor-pointer align-middle"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </td>
              </tr>
            ))}
            {supports.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-neutral-400">
                  Aucun support disponible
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
            onSubmit={handleUpload}
          >
            <h3 className="text-lg font-semibold text-[#1a237e]">Ajouter un support de cours</h3>

            <input
              placeholder="Titre du cours (ex: Chapitre 1 - Python)"
              value={titre}
              onChange={(e) => setTitre(e.target.value)}
              required
              minLength={2}
              className="w-full px-3 py-2 border border-neutral-300 rounded-md text-sm focus:outline-none focus:border-[#1a237e]"
            />

            <select
              value={matiereId}
              onChange={(e) => setMatiereId(e.target.value)}
              className="w-full px-3 py-2 border border-neutral-300 rounded-md text-sm bg-white"
            >
              <option value="">-- Matière (optionnel) --</option>
              {matieres.map((m) => (
                <option key={m.id} value={m.id}>{m.nom}</option>
              ))}
            </select>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-neutral-600">
                Fichier (PDF, Word ou PowerPoint, max 20 Mo)
              </label>
              <input
                type="file"
                accept=".pdf,.doc,.docx,.ppt,.pptx"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
                required
                className="w-full text-sm file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:bg-indigo-50 file:text-[#1a237e] file:font-medium cursor-pointer"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-neutral-600">Classes destinataires</label>
              <div className="max-h-32 overflow-y-auto border border-neutral-300 rounded-md p-2 space-y-1">
                {groupes.map((g) => (
                  <label key={g.id} className="flex items-center gap-2 text-sm cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selectedGroupes.includes(g.id)}
                      onChange={() => toggleGroupe(g.id)}
                    />
                    {g.nom}
                  </label>
                ))}
              </div>
            </div>

            {error && <div className="text-sm text-red-700 bg-red-50 px-3 py-2 rounded-md">{error}</div>}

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
                disabled={uploading}
                className="px-4 py-2 text-sm bg-[#1a237e] hover:bg-[#283593] disabled:opacity-50 text-white rounded-md cursor-pointer"
              >
                {uploading ? "Envoi..." : "Publier"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

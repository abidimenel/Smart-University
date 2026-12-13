import { FormEvent, useEffect, useState } from "react";
import {
  ChevronDown,
  Download,
  FileText,
  Folder,
  FolderPlus,
  Lock,
  Plus,
  Trash2,
  Upload,
} from "lucide-react";
import api from "./api";
import { useAuth } from "./auth";

interface FolderItem {
  id: number;
  nom: string;
}

interface SpaceItem {
  id: number;
  matiere_id: number;
  matiere_nom: string;
  groupe_id: number;
  groupe_nom: string;
  folders: FolderItem[];
}

interface SupportItem {
  id: number;
  titre: string;
  filename: string;
  created_at: string;
}

export default function SupportsPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const canEdit = user && ["admin", "responsable", "enseignant"].includes(user.role);

  const [spaces, setSpaces] = useState<SpaceItem[]>([]);
  const [activeSpace, setActiveSpace] = useState<SpaceItem | null>(null);
  const [activeFolder, setActiveFolder] = useState<FolderItem | null>(null);
  const [files, setFiles] = useState<SupportItem[]>([]);

  const [groupes, setGroupes] = useState<any[]>([]);
  const [matieres, setMatieres] = useState<any[]>([]);
  const [enseignants, setEnseignants] = useState<any[]>([]);
  const [showSpaceModal, setShowSpaceModal] = useState(false);
  const [showFolderModal, setShowFolderModal] = useState(false);
  const [showFileModal, setShowFileModal] = useState(false);

  const [spaceForm, setSpaceForm] = useState({ matiere_id: "", groupe_id: "", enseignant_id: "" });
  const [folderName, setFolderName] = useState("");
  const [fileForm, setFileForm] = useState({ titre: "", file: null as File | null });
  const [error, setError] = useState("");

  const loadSpaces = async (selectId?: number) => {
    const { data } = await api.get<SpaceItem[]>("/supports/spaces");
    setSpaces(data);
    const chosen = (selectId && data.find((s) => s.id === selectId)) || data[0] || null;
    setActiveSpace(chosen);
    setActiveFolder(chosen?.folders[0] || null);
  };

  useEffect(() => {
    loadSpaces();
    if (isAdmin) {
      Promise.all([
        api.get("/academic/groupes"),
        api.get("/academic/matieres"),
        api.get("/resources/enseignants"),
      ]).then(([g, m, e]) => {
        setGroupes(g.data);
        setMatieres(m.data);
        setEnseignants(e.data);
      });
    }
  }, [isAdmin]);

  useEffect(() => {
    if (!activeFolder) {
      setFiles([]);
      return;
    }
    api.get("/supports", { params: { folder_id: activeFolder.id } }).then((r) => setFiles(r.data));
  }, [activeFolder]);

  const createSpace = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    try {
      const { data } = await api.post("/supports/spaces", {
        matiere_id: Number(spaceForm.matiere_id),
        groupe_id: Number(spaceForm.groupe_id),
        enseignant_id: spaceForm.enseignant_id ? Number(spaceForm.enseignant_id) : null,
      });
      setShowSpaceModal(false);
      await loadSpaces(data.id);
    } catch (err: any) {
      setError(err.response?.data?.detail || "Erreur");
    }
  };

  const createFolder = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeSpace || !folderName.trim()) return;
    setError("");
    try {
      const { data } = await api.post(`/supports/spaces/${activeSpace.id}/folders`, {
        nom: folderName.trim(),
      });
      setFolderName("");
      setShowFolderModal(false);
      await loadSpaces(activeSpace.id);
      setActiveFolder(data);
    } catch (err: any) {
      setError(err.response?.data?.detail || "Erreur");
    }
  };

  const deleteFolder = async (f: FolderItem) => {
    if (!activeSpace || !confirm(`Supprimer le dossier "${f.nom}" et ses fichiers ?`)) return;
    await api.delete(`/supports/folders/${f.id}`);
    await loadSpaces(activeSpace.id);
  };

  const uploadFile = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeSpace || !activeFolder || !fileForm.file) return;
    setError("");
    const fd = new FormData();
    fd.append("titre", fileForm.titre);
    fd.append("groupe_ids", String(activeSpace.groupe_id));
    fd.append("matiere_id", String(activeSpace.matiere_id));
    fd.append("folder_id", String(activeFolder.id));
    fd.append("file", fileForm.file);
    try {
      await api.post("/supports", fd);
      setShowFileModal(false);
      setFileForm({ titre: "", file: null });
      const r = await api.get("/supports", { params: { folder_id: activeFolder.id } });
      setFiles(r.data);
    } catch (err: any) {
      setError(err.response?.data?.detail || "Erreur lors de l'envoi");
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

  const removeFile = async (s: SupportItem) => {
    if (!activeFolder || !confirm(`Supprimer "${s.titre}" ?`)) return;
    await api.delete(`/supports/${s.id}`);
    const r = await api.get("/supports", { params: { folder_id: activeFolder.id } });
    setFiles(r.data);
  };

  return (
    <div className="space-y-4">
      <h2 className="text-xl font-semibold text-[#1a237e]">Espaces de cours & Supports</h2>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 min-h-[70vh]">
        {/* Left: Channel list */}
        <div className="bg-white border border-neutral-200 shadow-sm text-neutral-800 rounded-xl p-3 flex flex-col space-y-2">
          <div className="flex items-center justify-between px-2 py-1 text-xs font-semibold text-neutral-500">
            <span className="flex items-center gap-1">
              <ChevronDown className="w-3.5 h-3.5" /> Canaux principaux
            </span>
            {isAdmin && (
              <button
                onClick={() => {
                  setError("");
                  setShowSpaceModal(true);
                }}
                title="Créer un espace matière"
                className="p-1 rounded hover:bg-neutral-100 text-[#1a237e] cursor-pointer"
              >
                <Plus className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="space-y-0.5 overflow-y-auto">
            {spaces.length === 0 && (
              <p className="text-xs text-neutral-400 px-2 py-3">Aucun espace créé.</p>
            )}
            {spaces.map((sp) => {
              const active = activeSpace?.id === sp.id;
              return (
                <button
                  key={sp.id}
                  onClick={() => {
                    setActiveSpace(sp);
                    setActiveFolder(sp.folders[0] || null);
                  }}
                  className={`w-full text-left px-3 py-2 rounded-md text-sm flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                    active ? "bg-[#1a237e] text-white font-medium" : "text-neutral-700 hover:bg-neutral-100"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="truncate">{sp.matiere_nom}</div>
                    <div className={`text-[11px] truncate ${active ? "text-indigo-200" : "text-neutral-500"}`}>{sp.groupe_nom}</div>
                  </div>
                  <Lock className={`w-3.5 h-3.5 shrink-0 ${active ? "text-indigo-200" : "text-neutral-400"}`} />
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: Folders & Files (no table) */}
        <div className="md:col-span-3 bg-white rounded-xl border border-neutral-200 shadow-sm p-5 space-y-5">
          {!activeSpace ? (
            <p className="text-sm text-neutral-400 text-center mt-12">
              Sélectionnez ou créez un espace matière pour voir ses dossiers.
            </p>
          ) : (
            <>
              <div className="flex flex-wrap justify-between items-center gap-3 border-b border-neutral-200 pb-3">
                <div>
                  <h3 className="text-lg font-semibold text-[#1a237e]">{activeSpace.matiere_nom}</h3>
                  <span className="text-xs text-neutral-500">Classe : {activeSpace.groupe_nom}</span>
                </div>
                {canEdit && (
                  <div className="flex gap-2">
                    <button
                      onClick={() => {
                        setError("");
                        setShowFolderModal(true);
                      }}
                      className="flex items-center gap-1.5 px-3 py-1.5 border border-neutral-300 hover:bg-neutral-100 text-sm rounded-md cursor-pointer"
                    >
                      <FolderPlus className="w-4 h-4" /> Nouveau dossier
                    </button>
                    {activeFolder && (
                      <button
                        onClick={() => {
                          setError("");
                          setShowFileModal(true);
                        }}
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-[#1a237e] hover:bg-[#283593] text-white text-sm rounded-md cursor-pointer"
                      >
                        <Upload className="w-4 h-4" /> Ajouter un fichier
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Folders strip */}
              <div className="flex flex-wrap gap-2">
                {activeSpace.folders.map((f) => {
                  const isSel = activeFolder?.id === f.id;
                  return (
                    <div
                      key={f.id}
                      onClick={() => setActiveFolder(f)}
                      className={`flex items-center gap-2 px-3.5 py-2 rounded-lg border text-sm cursor-pointer transition-colors ${
                        isSel
                          ? "bg-[#e8eaf6] border-[#1a237e] text-[#1a237e] font-medium"
                          : "bg-neutral-50 border-neutral-200 hover:bg-neutral-100"
                      }`}
                    >
                      <Folder className="w-4 h-4 shrink-0" />
                      <span>{f.nom}</span>
                      {canEdit && f.nom !== "Général" && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            deleteFolder(f);
                          }}
                          className="text-neutral-400 hover:text-red-600 cursor-pointer ml-1"
                          title="Supprimer dossier"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Files cards (no table) */}
              <div className="space-y-2">
                {files.length === 0 ? (
                  <p className="text-sm text-neutral-400 py-8 text-center">
                    Aucun fichier dans ce dossier.
                  </p>
                ) : (
                  files.map((s) => (
                    <div
                      key={s.id}
                      className="flex items-center justify-between gap-3 p-3 rounded-lg border border-neutral-200 hover:bg-[#f8f9ff]"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <FileText className="w-5 h-5 text-[#1a237e] shrink-0" />
                        <div className="min-w-0">
                          <div className="text-sm font-medium truncate">{s.titre}</div>
                          <div className="text-xs text-neutral-500 truncate">
                            {s.filename} · {new Date(s.created_at).toLocaleDateString("fr-FR")}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          onClick={() => downloadFile(s)}
                          className="flex items-center gap-1 px-2.5 py-1.5 rounded bg-indigo-50 hover:bg-indigo-100 text-[#1a237e] text-xs font-medium cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" /> Télécharger
                        </button>
                        {canEdit && (
                          <button
                            onClick={() => removeFile(s)}
                            className="p-1.5 rounded hover:bg-red-100 text-red-600 cursor-pointer"
                            title="Supprimer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Modal: Create Space */}
      {showSpaceModal && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50" onClick={() => setShowSpaceModal(false)}>
          <form className="bg-white p-6 rounded-xl w-96 shadow-2xl space-y-3" onClick={(e) => e.stopPropagation()} onSubmit={createSpace}>
            <h3 className="text-lg font-semibold text-[#1a237e]">Nouvel espace matière</h3>
            <select
              value={spaceForm.matiere_id}
              onChange={(e) => setSpaceForm({ ...spaceForm, matiere_id: e.target.value })}
              required
              className="w-full px-3 py-2 border border-neutral-300 rounded-md text-sm bg-white"
            >
              <option value="">-- Matière --</option>
              {matieres.map((m) => (
                <option key={m.id} value={m.id}>{m.nom}</option>
              ))}
            </select>
            <select
              value={spaceForm.groupe_id}
              onChange={(e) => setSpaceForm({ ...spaceForm, groupe_id: e.target.value })}
              required
              className="w-full px-3 py-2 border border-neutral-300 rounded-md text-sm bg-white"
            >
              <option value="">-- Classe --</option>
              {groupes.map((g) => (
                <option key={g.id} value={g.id}>{g.nom}</option>
              ))}
            </select>
            <select
              value={spaceForm.enseignant_id}
              onChange={(e) => setSpaceForm({ ...spaceForm, enseignant_id: e.target.value })}
              required
              className="w-full px-3 py-2 border border-neutral-300 rounded-md text-sm bg-white"
            >
              <option value="">-- Enseignant --</option>
              {enseignants.map((e) => (
                <option key={e.id} value={e.id}>{e.prenom} {e.nom}</option>
              ))}
            </select>
            {error && <div className="text-sm text-red-700 bg-red-50 px-3 py-2 rounded-md">{error}</div>}
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => setShowSpaceModal(false)} className="px-4 py-2 text-sm border border-neutral-300 rounded-md cursor-pointer">Annuler</button>
              <button type="submit" className="px-4 py-2 text-sm bg-[#1a237e] text-white rounded-md cursor-pointer">Créer</button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Create Folder */}
      {showFolderModal && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50" onClick={() => setShowFolderModal(false)}>
          <form className="bg-white p-6 rounded-xl w-96 shadow-2xl space-y-3" onClick={(e) => e.stopPropagation()} onSubmit={createFolder}>
            <h3 className="text-lg font-semibold text-[#1a237e]">Nouveau dossier</h3>
            <input
              placeholder="Nom du dossier (ex: Chapitres, TP, Examens)"
              value={folderName}
              onChange={(e) => setFolderName(e.target.value)}
              required
              className="w-full px-3 py-2 border border-neutral-300 rounded-md text-sm"
            />
            {error && <div className="text-sm text-red-700 bg-red-50 px-3 py-2 rounded-md">{error}</div>}
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => setShowFolderModal(false)} className="px-4 py-2 text-sm border border-neutral-300 rounded-md cursor-pointer">Annuler</button>
              <button type="submit" className="px-4 py-2 text-sm bg-[#1a237e] text-white rounded-md cursor-pointer">Créer</button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Upload File */}
      {showFileModal && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50" onClick={() => setShowFileModal(false)}>
          <form className="bg-white p-6 rounded-xl w-96 shadow-2xl space-y-3" onClick={(e) => e.stopPropagation()} onSubmit={uploadFile}>
            <h3 className="text-lg font-semibold text-[#1a237e]">Ajouter un fichier ({activeFolder?.nom})</h3>
            <input
              placeholder="Titre du document"
              value={fileForm.titre}
              onChange={(e) => setFileForm({ ...fileForm, titre: e.target.value })}
              required
              minLength={2}
              className="w-full px-3 py-2 border border-neutral-300 rounded-md text-sm"
            />
            <input
              type="file"
              accept=".pdf,.doc,.docx,.ppt,.pptx"
              onChange={(e) => setFileForm({ ...fileForm, file: e.target.files?.[0] || null })}
              required
              className="w-full text-sm file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:bg-indigo-50 file:text-[#1a237e] file:font-medium cursor-pointer"
            />
            {error && <div className="text-sm text-red-700 bg-red-50 px-3 py-2 rounded-md">{error}</div>}
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => setShowFileModal(false)} className="px-4 py-2 text-sm border border-neutral-300 rounded-md cursor-pointer">Annuler</button>
              <button type="submit" className="px-4 py-2 text-sm bg-[#1a237e] text-white rounded-md cursor-pointer">Envoyer</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

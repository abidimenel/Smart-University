import { FormEvent, useEffect, useState } from "react";
import {
  AlertTriangle,
  Check,
  Download,
  FileSpreadsheet,
  Megaphone,
  Trash2,
  Undo2,
  X,
  Zap,
} from "lucide-react";
import api from "./api";
import { useAuth } from "./auth";

interface SeanceItem {
  id: number;
  jour: string;
  heure_debut: string;
  heure_fin: string;
  statut: string;
  matiere_id: number;
  matiere_nom: string;
  enseignant_id: number;
  enseignant_nom: string;
  groupe_id: number;
  groupe_nom: string;
  salle_id: number;
  salle_nom: string;
  periode_id: number | null;
}

interface SlotSuggestion {
  jour: string;
  heure_debut: string;
  heure_fin: string;
}

interface ConflictFeedback {
  message: string;
  suggestions: SlotSuggestion[];
  retrySeance?: SeanceItem;
}

const JOURS = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"];
const TYPES = ["cours", "TD", "TP", "laboratoire"];
const DEFAULT_SLOTS = [
  { heure_debut: "08:00", heure_fin: "09:30" },
  { heure_debut: "09:45", heure_fin: "11:15" },
  { heure_debut: "11:30", heure_fin: "13:00" },
  { heure_debut: "14:00", heure_fin: "15:30" },
  { heure_debut: "15:45", heure_fin: "17:15" },
];

function parseError(err: any, fallback: string, retrySeance?: SeanceItem): ConflictFeedback {
  const detail = err.response?.data?.detail;
  if (detail && typeof detail === "object") {
    return { message: detail.message || fallback, suggestions: detail.suggestions || [], retrySeance };
  }
  return { message: typeof detail === "string" ? detail : fallback, suggestions: [], retrySeance };
}

export default function CalendarPage() {
  const { user } = useAuth();
  const canEdit = user && ["admin", "responsable"].includes(user.role);

  const [seances, setSeances] = useState<SeanceItem[]>([]);
  const [hasGroup, setHasGroup] = useState(true);
  const [slots, setSlots] = useState(DEFAULT_SLOTS);
  const [filterType, setFilterType] = useState<"" | "groupe" | "enseignant" | "salle" | "matiere" | "departement">("");
  const [filterId, setFilterId] = useState("");
  const [periodeId, setPeriodeId] = useState("");
  const [draftMode, setDraftMode] = useState(false);
  const [options, setOptions] = useState<{
    groupes: any[];
    enseignants: any[];
    salles: any[];
    matieres: any[];
    periodes: any[];
    departements: any[];
  }>({ groupes: [], enseignants: [], salles: [], matieres: [], periodes: [], departements: [] });

  const [showGenModal, setShowGenModal] = useState(false);
  const [genForm, setGenForm] = useState({
    scope: "institution" as "institution" | "departement" | "groupe",
    target_id: "",
    periode_id: "",
    clear_drafts: true,
  });
  const [genStatus, setGenStatus] = useState<{ status: string; progress: number; message: string } | null>(null);

  const [bannerError, setBannerError] = useState<ConflictFeedback | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<SeanceItem | null>(null);
  const [modalError, setModalError] = useState<ConflictFeedback | null>(null);
  const [form, setForm] = useState({
    matiere_id: "",
    enseignant_id: "",
    groupe_id: "",
    salle_id: "",
    periode_id: "",
    jour: "Lundi",
    heure_debut: "08:00",
    heure_fin: "09:30",
    type_seance: "",
  });

  useEffect(() => {
    Promise.all([
      api.get("/academic/groupes"),
      api.get("/resources/enseignants"),
      api.get("/resources/salles"),
      api.get("/academic/matieres"),
      api.get("/academic/periodes"),
      api.get("/academic/creneaux"),
      api.get("/academic/departements"),
    ]).then(([g, e, s, m, p, c, d]) => {
      setOptions({
        groupes: g.data,
        enseignants: e.data,
        salles: s.data,
        matieres: m.data,
        periodes: p.data,
        departements: d.data,
      });
      if (c.data.length > 0) {
        const unique = Array.from(
          new Map(c.data.map((x: any) => [`${x.heure_debut}-${x.heure_fin}`, x])).values()
        ).sort((a: any, b: any) => a.heure_debut.localeCompare(b.heure_debut));
        setSlots(unique as typeof DEFAULT_SLOTS);
      }
    });
  }, []);

  const loadCalendar = () => {
    if (!canEdit) {
      api.get("/planning/my-timetable").then((r) => {
        setSeances(r.data.sessions);
        setHasGroup(r.data.has_group ?? true);
      });
      return;
    }
    const params: Record<string, string> = {};
    if (filterType && filterId) params[`${filterType}_id`] = filterId;
    if (periodeId) params.periode_id = periodeId;
    api.get("/planning/calendar", { params }).then((r) => setSeances(r.data));
  };

  useEffect(loadCalendar, [filterType, filterId, periodeId, canEdit]);

  const draftCount = seances.filter((s) => s.statut === "brouillon").length;
  const valideCount = seances.filter((s) => s.statut === "valide").length;

  const openCreate = (jour = "Lundi", heure_debut = "08:00", heure_fin = "09:30") => {
    setEditing(null);
    setForm({
      matiere_id: "",
      enseignant_id: "",
      groupe_id: "",
      salle_id: "",
      periode_id: periodeId,
      jour,
      heure_debut,
      heure_fin,
      type_seance: "",
    });
    setModalError(null);
    setShowModal(true);
  };

  const openEdit = (s: SeanceItem) => {
    if (!canEdit) return;
    setEditing(s);
    setForm({
      matiere_id: String(s.matiere_id),
      enseignant_id: String(s.enseignant_id),
      groupe_id: String(s.groupe_id),
      salle_id: String(s.salle_id),
      periode_id: s.periode_id ? String(s.periode_id) : "",
      jour: s.jour,
      heure_debut: s.heure_debut,
      heure_fin: s.heure_fin,
      type_seance: "",
    });
    setModalError(null);
    setShowModal(true);
  };

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setModalError(null);
    const payload = {
      matiere_id: Number(form.matiere_id),
      enseignant_id: Number(form.enseignant_id),
      groupe_id: Number(form.groupe_id),
      salle_id: Number(form.salle_id),
      periode_id: form.periode_id ? Number(form.periode_id) : null,
      jour: form.jour,
      heure_debut: form.heure_debut,
      heure_fin: form.heure_fin,
      type_seance: form.type_seance || null,
      statut: draftMode ? "brouillon" : "valide",
    };
    try {
      if (editing) {
        await api.put(`/planning/seances/${editing.id}`, payload);
      } else {
        await api.post("/planning/seances", payload);
      }
      setShowModal(false);
      setBannerError(null);
      loadCalendar();
    } catch (err: any) {
      setModalError(parseError(err, "Erreur lors de la planification"));
    }
  };

  const remove = async (id: number) => {
    if (!confirm("Supprimer cette séance ?")) return;
    await api.delete(`/planning/seances/${id}`);
    setBannerError(null);
    loadCalendar();
  };

  const moveSeance = async (s: SeanceItem, jour: string, heure_debut: string, heure_fin: string) => {
    setBannerError(null);
    try {
      await api.put(`/planning/seances/${s.id}`, {
        matiere_id: s.matiere_id,
        enseignant_id: s.enseignant_id,
        groupe_id: s.groupe_id,
        salle_id: s.salle_id,
        periode_id: s.periode_id,
        jour,
        heure_debut,
        heure_fin,
        statut: draftMode ? "brouillon" : s.statut,
      });
      loadCalendar();
    } catch (err: any) {
      setBannerError(parseError(err, "Déplacement impossible", s));
    }
  };

  const handleDrop = (seanceId: number, jour: string, heure_debut: string, heure_fin: string) => {
    if (!canEdit) return;
    const s = seances.find((x) => x.id === seanceId);
    if (!s || (s.jour === jour && s.heure_debut === heure_debut)) return;
    moveSeance(s, jour, heure_debut, heure_fin);
  };

  const validateDrafts = async () => {
    await api.post("/planning/seances/validate-drafts", null, {
      params: periodeId ? { periode_id: periodeId } : {},
    });
    loadCalendar();
  };

  const cancelDrafts = async () => {
    if (!confirm("Annuler tous les brouillons non validés ?")) return;
    await api.delete("/planning/seances/drafts", {
      params: periodeId ? { periode_id: periodeId } : {},
    });
    loadCalendar();
  };

  const publishAll = async () => {
    await api.post("/planning/seances/publish", null, {
      params: periodeId ? { periode_id: periodeId } : {},
    });
    loadCalendar();
  };

  const downloadExport = async (kind: "excel" | "pdf") => {
    const params: Record<string, string> = {};
    if (canEdit && filterType && filterId) params[`${filterType}_id`] = filterId;
    if (canEdit && periodeId) params.periode_id = periodeId;
    const res = await api.get(`/planning/export/${kind}`, { params, responseType: "blob" });
    const url = URL.createObjectURL(res.data);
    const a = document.createElement("a");
    a.href = url;
    a.download = kind === "excel" ? "emploi_du_temps.xlsx" : "emploi_du_temps.pdf";
    a.click();
    URL.revokeObjectURL(url);
  };

  const runGeneration = async (e: FormEvent) => {
    e.preventDefault();
    setGenStatus({ status: "pending", progress: 10, message: "Démarrage..." });
    const { data } = await api.post("/planning/generate", {
      scope: genForm.scope,
      target_id: genForm.target_id ? Number(genForm.target_id) : null,
      periode_id: genForm.periode_id ? Number(genForm.periode_id) : null,
      clear_drafts: genForm.clear_drafts,
    });
    const timer = setInterval(async () => {
      const res = await api.get(`/planning/generate/${data.job_id}`);
      setGenStatus(res.data);
      if (res.data.status === "done" || res.data.status === "failed") {
        clearInterval(timer);
        if (res.data.status === "done") {
          loadCalendar();
        }
      }
    }, 400);
  };

  const entityList =
    filterType === "groupe"
      ? options.groupes
      : filterType === "enseignant"
        ? options.enseignants
        : filterType === "salle"
          ? options.salles
          : filterType === "matiere"
            ? options.matieres
            : filterType === "departement"
              ? options.departements
              : [];

  const displayedSlots = Array.from(
    new Map(
      [...slots, ...seances.map((s) => ({ heure_debut: s.heure_debut, heure_fin: s.heure_fin }))]
        .map((sl) => [sl.heure_debut, sl])
    ).values()
  ).sort((a, b) => a.heure_debut.localeCompare(b.heure_debut));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap justify-between items-center gap-3">
        <h2 className="text-xl font-semibold text-[#1a237e]">Emploi du temps hebdomadaire</h2>

        <div className="flex flex-wrap gap-2 items-center">
          {user?.role === "admin" && (
            <>
              <select
                value={periodeId}
                onChange={(e) => setPeriodeId(e.target.value)}
                className="px-3 py-2 bg-white border border-neutral-300 rounded-md text-sm"
              >
                <option value="">Toutes les périodes</option>
                {options.periodes.map((p) => (
                  <option key={p.id} value={p.id}>{p.nom}</option>
                ))}
              </select>

              <select
                value={filterType}
                onChange={(e) => {
                  setFilterType(e.target.value as any);
                  setFilterId("");
                }}
                className="px-3 py-2 bg-white border border-neutral-300 rounded-md text-sm"
              >
                <option value="">Tous les cours</option>
                <option value="groupe">Par Groupe</option>
                <option value="enseignant">Par Enseignant</option>
                <option value="salle">Par Salle</option>
                <option value="matiere">Par Matière</option>
                <option value="departement">Par Département</option>
              </select>

              {filterType && (
                <select
                  value={filterId}
                  onChange={(e) => setFilterId(e.target.value)}
                  className="px-3 py-2 bg-white border border-neutral-300 rounded-md text-sm"
                >
                  <option value="">-- Choisir --</option>
                  {entityList.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.prenom ? `${o.prenom} ${o.nom}` : o.nom}
                    </option>
                  ))}
                </select>
              )}
            </>
          )}

          {canEdit && (
            <>
              <label className="flex items-center gap-1.5 text-xs bg-white border border-neutral-300 px-2.5 py-2 rounded-md cursor-pointer">
                <input
                  type="checkbox"
                  checked={draftMode}
                  onChange={(e) => setDraftMode(e.target.checked)}
                />
                Mode brouillon
              </label>

              {draftCount > 0 && (
                <>
                  <button
                    onClick={validateDrafts}
                    className="flex items-center gap-1 px-3 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium rounded-md cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" /> Valider ({draftCount})
                  </button>
                  <button
                    onClick={cancelDrafts}
                    className="flex items-center gap-1 px-3 py-2 bg-amber-600 hover:bg-amber-700 text-white text-xs font-medium rounded-md cursor-pointer"
                  >
                    <Undo2 className="w-3.5 h-3.5" /> Annuler brouillons
                  </button>
                </>
              )}

              {valideCount > 0 && (
                <button
                  onClick={publishAll}
                  className="flex items-center gap-1 px-3 py-2 bg-teal-700 hover:bg-teal-800 text-white text-xs font-medium rounded-md cursor-pointer"
                >
                  <Megaphone className="w-3.5 h-3.5" /> Publier ({valideCount})
                </button>
              )}

              <button
                onClick={() => openCreate()}
                className="px-4 py-2 bg-[#1a237e] hover:bg-[#283593] text-white text-sm font-medium rounded-md cursor-pointer"
              >
                + Planifier séance
              </button>
              <button
                onClick={() => {
                  setGenStatus(null);
                  setGenForm((f) => ({ ...f, periode_id: periodeId }));
                  setShowGenModal(true);
                }}
                className="flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium rounded-md cursor-pointer"
              >
                <Zap className="w-4 h-4" /> Générer
              </button>
            </>
          )}

          <button
            onClick={() => downloadExport("excel")}
            className="flex items-center gap-1.5 px-3 py-2 bg-white border border-neutral-300 hover:bg-neutral-100 text-sm rounded-md cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4" /> Excel
          </button>
          <button
            onClick={() => downloadExport("pdf")}
            className="flex items-center gap-1.5 px-3 py-2 bg-white border border-neutral-300 hover:bg-neutral-100 text-sm rounded-md cursor-pointer"
          >
            <Download className="w-4 h-4" /> PDF
          </button>
        </div>
      </div>

      {user?.role === "etudiant" && !hasGroup && (
        <div className="flex items-center gap-2 text-sm text-amber-900 bg-amber-50 border border-amber-200 px-4 py-3 rounded-md">
          <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
          <span>
            Votre compte n'est rattaché à aucun groupe. Demandez à l'administrateur de vous assigner un groupe dans la gestion des comptes pour voir votre emploi du temps.
          </span>
        </div>
      )}

      {user?.role === "etudiant" && hasGroup && seances.length === 0 && (
        <div className="text-sm text-neutral-700 bg-indigo-50 border border-indigo-200 px-4 py-3 rounded-md">
          Aucune séance publiée pour votre groupe pour le moment. (Les séances en brouillon ou validées ne sont visibles qu'après publication par l'administration.)
        </div>
      )}

      {bannerError && (
        <div className="text-sm text-red-700 bg-red-50 border border-red-200 px-4 py-3 rounded-md space-y-2">
          <div className="flex justify-between items-center">
            <span className="flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 shrink-0" /> {bannerError.message}
            </span>
            <button onClick={() => setBannerError(null)} className="cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
          {bannerError.suggestions.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="text-neutral-600">Créneaux libres suggérés :</span>
              {bannerError.suggestions.map((sg, i) => (
                <button
                  key={i}
                  onClick={() =>
                    bannerError.retrySeance &&
                    moveSeance(bannerError.retrySeance, sg.jour, sg.heure_debut, sg.heure_fin)
                  }
                  className="px-2 py-1 bg-white border border-red-300 hover:bg-red-100 rounded cursor-pointer"
                >
                  {sg.jour} {sg.heure_debut}–{sg.heure_fin}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="overflow-x-auto bg-white rounded-lg shadow-sm border border-neutral-200">
        <table className="w-full border-collapse text-sm table-fixed min-w-[780px]">
          <thead>
            <tr className="bg-[#1a237e] text-white text-center">
              <th className="w-28 px-3 py-3 font-medium border border-[#283593]">Horaire</th>
              {JOURS.map((j) => (
                <th key={j} className="px-3 py-3 font-medium border border-[#283593]">{j}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {displayedSlots.map((slot, idx) => (
              <tr key={idx} className="even:bg-[#f8f9ff]">
                <td className="px-3 py-4 font-medium text-center border border-neutral-200 text-xs text-neutral-700">
                  {slot.heure_debut} – {slot.heure_fin}
                </td>
                {JOURS.map((jour) => {
                  const cell = seances.filter(
                    (s) => s.jour === jour && s.heure_debut === slot.heure_debut
                  );
                  return (
                    <td
                      key={jour}
                      onDragOver={(e) => canEdit && e.preventDefault()}
                      onDrop={(e) => {
                        const id = Number(e.dataTransfer.getData("seanceId"));
                        if (id) handleDrop(id, jour, slot.heure_debut, slot.heure_fin);
                      }}
                      onDoubleClick={() => canEdit && openCreate(jour, slot.heure_debut, slot.heure_fin)}
                      className="p-2 border border-neutral-200 align-top min-h-20"
                    >
                      <div className="space-y-1.5">
                        {cell.map((s) => (
                          <div
                            key={s.id}
                            draggable={Boolean(canEdit)}
                            onDragStart={(e) => e.dataTransfer.setData("seanceId", String(s.id))}
                            onClick={() => openEdit(s)}
                            className={`p-2 rounded text-xs space-y-0.5 ${s.statut === "brouillon"
                              ? "bg-amber-50 border-2 border-dashed border-amber-500"
                              : s.statut === "publie"
                                ? "bg-emerald-50 border-l-4 border-emerald-700"
                                : "bg-[#e8eaf6] border-l-4 border-[#1a237e]"
                              } ${canEdit ? "cursor-grab hover:opacity-90" : ""}`}
                          >
                            <div className="flex justify-between items-start gap-1">
                              <span className="font-semibold text-[#1a237e]">{s.matiere_nom}</span>
                              {canEdit && (
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    remove(s.id);
                                  }}
                                  title="Supprimer"
                                  className="text-neutral-500 hover:text-red-600 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                            <div>{s.enseignant_nom}</div>
                            <div className="text-neutral-600">
                              {s.groupe_nom} • {s.salle_nom}
                              {s.statut === "brouillon" && " • Brouillon"}
                            </div>
                          </div>
                        ))}
                      </div>
                    </td>
                  );
                })}
              </tr>
            ))}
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
              {editing ? "Modifier la séance" : "Planifier une séance"}
            </h3>

            <select
              value={form.matiere_id}
              onChange={(e) => setForm({ ...form, matiere_id: e.target.value })}
              required
              className="w-full px-3 py-2 border border-neutral-300 rounded-md text-sm bg-white"
            >
              <option value="">-- Matière --</option>
              {options.matieres.map((m) => (
                <option key={m.id} value={m.id}>{m.nom}</option>
              ))}
            </select>

            <select
              value={form.enseignant_id}
              onChange={(e) => setForm({ ...form, enseignant_id: e.target.value })}
              required
              className="w-full px-3 py-2 border border-neutral-300 rounded-md text-sm bg-white"
            >
              <option value="">-- Enseignant --</option>
              {options.enseignants.map((e) => (
                <option key={e.id} value={e.id}>{e.prenom} {e.nom}</option>
              ))}
            </select>

            <select
              value={form.groupe_id}
              onChange={(e) => setForm({ ...form, groupe_id: e.target.value })}
              required
              className="w-full px-3 py-2 border border-neutral-300 rounded-md text-sm bg-white"
            >
              <option value="">-- Groupe --</option>
              {options.groupes.map((g) => (
                <option key={g.id} value={g.id}>{g.nom} ({g.effectif})</option>
              ))}
            </select>

            <select
              value={form.salle_id}
              onChange={(e) => setForm({ ...form, salle_id: e.target.value })}
              required
              className="w-full px-3 py-2 border border-neutral-300 rounded-md text-sm bg-white"
            >
              <option value="">-- Salle --</option>
              {options.salles.map((s) => (
                <option key={s.id} value={s.id}>{s.nom} ({s.type}, {s.capacite} pl.)</option>
              ))}
            </select>

            <div className="grid grid-cols-2 gap-2">
              <select
                value={form.jour}
                onChange={(e) => setForm({ ...form, jour: e.target.value })}
                className="px-3 py-2 border border-neutral-300 rounded-md text-sm bg-white"
              >
                {JOURS.map((j) => (
                  <option key={j} value={j}>{j}</option>
                ))}
              </select>

              <select
                value={form.type_seance}
                onChange={(e) => setForm({ ...form, type_seance: e.target.value })}
                className="px-3 py-2 border border-neutral-300 rounded-md text-sm bg-white"
              >
                <option value="">Type salle (optionnel)</option>
                {TYPES.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <input
                type="time"
                value={form.heure_debut}
                onChange={(e) => setForm({ ...form, heure_debut: e.target.value })}
                required
                className="px-3 py-2 border border-neutral-300 rounded-md text-sm"
              />
              <input
                type="time"
                value={form.heure_fin}
                onChange={(e) => setForm({ ...form, heure_fin: e.target.value })}
                required
                className="px-3 py-2 border border-neutral-300 rounded-md text-sm"
              />
            </div>

            {modalError && (
              <div className="text-sm text-red-700 bg-red-50 px-3 py-2 rounded-md space-y-2">
                <div>{modalError.message}</div>
                {modalError.suggestions.length > 0 && (
                  <div className="flex flex-wrap gap-1 text-xs">
                    {modalError.suggestions.map((sg, i) => (
                      <button
                        type="button"
                        key={i}
                        onClick={() =>
                          setForm({ ...form, jour: sg.jour, heure_debut: sg.heure_debut, heure_fin: sg.heure_fin })
                        }
                        className="px-2 py-1 bg-white border border-red-300 hover:bg-red-100 rounded cursor-pointer"
                      >
                        {sg.jour} {sg.heure_debut}–{sg.heure_fin}
                      </button>
                    ))}
                  </div>
                )}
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
                {editing ? "Modifier" : "Planifier"}
              </button>
            </div>
          </form>
        </div>
      )}

      {showGenModal && (
        <div
          className="fixed inset-0 bg-black/40 flex items-center justify-center z-50"
          onClick={() => setShowGenModal(false)}
        >
          <form
            className="bg-white p-7 rounded-xl w-[440px] max-w-[90vw] shadow-2xl space-y-3"
            onClick={(e) => e.stopPropagation()}
            onSubmit={runGeneration}
          >
            <h3 className="flex items-center gap-1.5 text-lg font-semibold text-[#1a237e]">
              <Zap className="w-5 h-5" /> Génération automatique (OR-Tools)
            </h3>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-neutral-600">Périmètre</label>
              <select
                value={genForm.scope}
                onChange={(e) => setGenForm({ ...genForm, scope: e.target.value as any, target_id: "" })}
                className="w-full px-3 py-2 border border-neutral-300 rounded-md text-sm bg-white"
              >
                <option value="institution">Établissement complet</option>
                <option value="departement">Par Département</option>
                <option value="groupe">Par Groupe</option>
              </select>
            </div>

            {genForm.scope === "departement" && (
              <select
                value={genForm.target_id}
                onChange={(e) => setGenForm({ ...genForm, target_id: e.target.value })}
                required
                className="w-full px-3 py-2 border border-neutral-300 rounded-md text-sm bg-white"
              >
                <option value="">-- Département --</option>
                {options.departements.map((d) => (
                  <option key={d.id} value={d.id}>{d.nom}</option>
                ))}
              </select>
            )}

            {genForm.scope === "groupe" && (
              <select
                value={genForm.target_id}
                onChange={(e) => setGenForm({ ...genForm, target_id: e.target.value })}
                required
                className="w-full px-3 py-2 border border-neutral-300 rounded-md text-sm bg-white"
              >
                <option value="">-- Groupe --</option>
                {options.groupes.map((g) => (
                  <option key={g.id} value={g.id}>{g.nom}</option>
                ))}
              </select>
            )}

            <div className="space-y-1">
              <label className="block text-xs font-medium text-neutral-600">Période (optionnel)</label>
              <select
                value={genForm.periode_id}
                onChange={(e) => setGenForm({ ...genForm, periode_id: e.target.value })}
                className="w-full px-3 py-2 border border-neutral-300 rounded-md text-sm bg-white"
              >
                <option value="">Toutes les périodes</option>
                {options.periodes.map((p) => (
                  <option key={p.id} value={p.id}>{p.nom}</option>
                ))}
              </select>
            </div>

            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={genForm.clear_drafts}
                onChange={(e) => setGenForm({ ...genForm, clear_drafts: e.target.checked })}
              />
              Remplacer les brouillons existants
            </label>

            {genStatus && (
              <div className="space-y-1.5 text-sm">
                <div className="w-full bg-neutral-200 h-2 rounded overflow-hidden">
                  <div
                    className={`h-full transition-all ${genStatus.status === "failed" ? "bg-red-600" : "bg-[#1a237e]"
                      }`}
                    style={{ width: `${genStatus.progress}%` }}
                  />
                </div>
                <div className={genStatus.status === "failed" ? "text-red-700" : "text-neutral-700"}>
                  {genStatus.message}
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowGenModal(false)}
                className="px-4 py-2 text-sm border border-neutral-300 rounded-md hover:bg-neutral-100 cursor-pointer"
              >
                Fermer
              </button>
              <button
                type="submit"
                disabled={genStatus?.status === "running" || genStatus?.status === "pending"}
                className="px-4 py-2 text-sm bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-md cursor-pointer"
              >
                Lancer la génération
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

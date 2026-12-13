import { FormEvent, useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  Lock,
  MessageSquare,
  PenTool,
  PhoneOff,
  Plus,
  Send,
  User as UserIcon,
  Video,
} from "lucide-react";
import api from "./api";
import { useAuth } from "./auth";
import Whiteboard from "./Whiteboard";

interface ContactUser {
  id: number;
  full_name: string;
  role: string;
}

interface ContactSpace {
  id: number;
  matiere_nom: string;
  groupe_nom: string;
  groupe_id: number;
  active_call_room: string | null;
}

interface MsgItem {
  id: number;
  sender_id: number;
  sender_name: string;
  sender_role: string;
  recipient_id: number | null;
  space_id: number | null;
  content: string;
  created_at: string;
}

type Target =
  | { kind: "space"; id: number; label: string; sub?: string }
  | { kind: "user"; id: number; label: string };

export default function MessagesPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const canHostCall = user && ["admin", "responsable", "enseignant"].includes(user.role);

  const [users, setUsers] = useState<ContactUser[]>([]);
  const [spaces, setSpaces] = useState<ContactSpace[]>([]);
  const [target, setTarget] = useState<Target | null>(null);
  const [messages, setMessages] = useState<MsgItem[]>([]);
  const [joinedRoom, setJoinedRoom] = useState<string | null>(null);
  const [showBoard, setShowBoard] = useState(false);
  const [unreadKeys, setUnreadKeys] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem("unread_msg_keys") || "[]");
    } catch {
      return [];
    }
  });
  const [text, setText] = useState("");
  const endRef = useRef<HTMLDivElement>(null);

  const [showSpaceModal, setShowSpaceModal] = useState(false);
  const [matieres, setMatieres] = useState<any[]>([]);
  const [groupes, setGroupes] = useState<any[]>([]);
  const [enseignants, setEnseignants] = useState<any[]>([]);
  const [spaceForm, setSpaceForm] = useState({ matiere_id: "", groupe_id: "", enseignant_id: "" });
  const [error, setError] = useState("");

  const clearUnreadKey = (key: string) => {
    try {
      const cur: string[] = JSON.parse(localStorage.getItem("unread_msg_keys") || "[]");
      const next = cur.filter((k) => k !== key);
      localStorage.setItem("unread_msg_keys", JSON.stringify(next));
      setUnreadKeys(next);
      window.dispatchEvent(new Event("unread-updated"));
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    const sync = () => {
      try {
        setUnreadKeys(JSON.parse(localStorage.getItem("unread_msg_keys") || "[]"));
      } catch {
        setUnreadKeys([]);
      }
    };
    window.addEventListener("unread-updated", sync);
    return () => window.removeEventListener("unread-updated", sync);
  }, []);

  const loadContacts = async (selectSpaceId?: number) => {
    const { data } = await api.get("/messages/contacts");
    setUsers(data.users);
    setSpaces(data.spaces);
    if (selectSpaceId) {
      const sp = data.spaces.find((s: ContactSpace) => s.id === selectSpaceId);
      if (sp) setTarget({ kind: "space", id: sp.id, label: sp.matiere_nom, sub: sp.groupe_nom });
    } else if (!target) {
      if (data.spaces.length > 0) {
        const sp = data.spaces[0];
        setTarget({ kind: "space", id: sp.id, label: sp.matiere_nom, sub: sp.groupe_nom });
      } else if (data.users.length > 0) {
        setTarget({ kind: "user", id: data.users[0].id, label: data.users[0].full_name });
      }
    }
  };

  useEffect(() => {
    loadContacts();
    if (isAdmin) {
      Promise.all([
        api.get("/academic/matieres"),
        api.get("/academic/groupes"),
        api.get("/resources/enseignants"),
      ]).then(([m, g, e]) => {
        setMatieres(m.data);
        setGroupes(g.data);
        setEnseignants(e.data);
      });
    }
  }, [isAdmin]);

  useEffect(() => {
    if (!target) return;
    clearUnreadKey(target.kind === "space" ? `s-${target.id}` : `u-${target.id}`);
    const params = target.kind === "space" ? { space_id: target.id } : { user_id: target.id };
    api.get("/messages", { params }).then((r) => setMessages(r.data));
  }, [target]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  useEffect(() => {
    const onWs = (ev: Event) => {
      const msg = (ev as CustomEvent).detail as MsgItem;
      if (!target) return;
      const matchesSpace = target.kind === "space" && msg.space_id === target.id;
      const matchesPrivate =
        target.kind === "user" &&
        msg.space_id === null &&
        ((msg.sender_id === target.id && msg.recipient_id === user!.id) ||
          (msg.sender_id === user!.id && msg.recipient_id === target.id));
      if (matchesSpace || matchesPrivate) {
        setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
        clearUnreadKey(target.kind === "space" ? `s-${target.id}` : `u-${target.id}`);
      }
    };
    window.addEventListener("ws-message", onWs);
    return () => window.removeEventListener("ws-message", onWs);
  }, [target, user]);

  useEffect(() => {
    const onCall = (ev: Event) => {
      const { space_id, room } = (ev as CustomEvent).detail;
      setSpaces((prev) => prev.map((s) => (s.id === space_id ? { ...s, active_call_room: room } : s)));
      if (!room && target?.kind === "space" && target.id === space_id) setJoinedRoom(null);
    };
    window.addEventListener("ws-call", onCall);
    return () => window.removeEventListener("ws-call", onCall);
  }, [target]);

  const activeSpace = target?.kind === "space" ? spaces.find((s) => s.id === target.id) || null : null;

  const startCall = async () => {
    if (!activeSpace) return;
    const { data } = await api.post(`/messages/spaces/${activeSpace.id}/call/start`);
    setSpaces((prev) => prev.map((s) => (s.id === activeSpace.id ? { ...s, active_call_room: data.room } : s)));
    setJoinedRoom(data.room);
  };

  const endCall = async () => {
    if (!activeSpace) return;
    await api.post(`/messages/spaces/${activeSpace.id}/call/end`);
    setSpaces((prev) => prev.map((s) => (s.id === activeSpace.id ? { ...s, active_call_room: null } : s)));
    setJoinedRoom(null);
  };

  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (!target || !text.trim()) return;
    const payload =
      target.kind === "space"
        ? { space_id: target.id, content: text.trim() }
        : { recipient_id: target.id, content: text.trim() };
    setText("");
    const { data } = await api.post<MsgItem>("/messages", payload);
    setMessages((prev) => (prev.some((m) => m.id === data.id) ? prev : [...prev, data]));
  };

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
      await loadContacts(data.id);
    } catch (err: any) {
      setError(err.response?.data?.detail || "Erreur");
    }
  };

  return (
    <div className="space-y-4">
      <h2 className="text-xl font-semibold text-[#1a237e]">Messagerie</h2>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 h-[72vh]">
        {/* Left: Channels + private contacts */}
        <div className="bg-white border border-neutral-200 shadow-sm text-neutral-800 rounded-xl p-3 overflow-y-auto space-y-5">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between px-2 text-xs font-semibold text-neutral-500">
              <span className="flex items-center gap-1">
                <ChevronDown className="w-3.5 h-3.5" /> Canaux principaux
              </span>
              {isAdmin && (
                <button
                  onClick={() => {
                    setError("");
                    setShowSpaceModal(true);
                  }}
                  title="Créer un canal matière"
                  className="p-1 rounded hover:bg-neutral-100 text-[#1a237e] cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                </button>
              )}
            </div>

            {spaces.length === 0 ? (
              <p className="text-xs text-neutral-400 px-2 py-2">Aucun canal disponible</p>
            ) : (
              spaces.map((sp) => {
                const active = target?.kind === "space" && target.id === sp.id;
                return (
                  <button
                    key={`s-${sp.id}`}
                    onClick={() => setTarget({ kind: "space", id: sp.id, label: sp.matiere_nom, sub: sp.groupe_nom })}
                    className={`w-full text-left px-3 py-2 rounded-md text-sm flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                      active ? "bg-[#1a237e] text-white font-medium" : "text-neutral-700 hover:bg-neutral-100"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="truncate">{sp.matiere_nom}</div>
                      <div className={`text-[11px] truncate ${active ? "text-indigo-200" : "text-neutral-500"}`}>{sp.groupe_nom}</div>
                    </div>
                    <span className="flex items-center gap-1.5 shrink-0">
                      {unreadKeys.includes(`s-${sp.id}`) && (
                        <span className="w-2.5 h-2.5 rounded-full bg-red-500" />
                      )}
                      <Lock className={`w-3.5 h-3.5 ${active ? "text-indigo-200" : "text-neutral-400"}`} />
                    </span>
                  </button>
                );
              })
            )}
          </div>

          <div className="space-y-1">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-neutral-500 px-2 mb-1">
              <UserIcon className="w-3.5 h-3.5" /> Messages privés
            </div>
            {users.map((u) => {
              const active = target?.kind === "user" && target.id === u.id;
              return (
                <button
                  key={`u-${u.id}`}
                  onClick={() => setTarget({ kind: "user", id: u.id, label: u.full_name })}
                  className={`w-full text-left px-3 py-2 rounded-md text-sm flex justify-between items-center cursor-pointer transition-colors ${
                    active ? "bg-[#1a237e] text-white font-medium" : "text-neutral-700 hover:bg-neutral-100"
                  }`}
                >
                  <span className="truncate">{u.full_name}</span>
                  <span className="flex items-center gap-1.5 ml-2 shrink-0">
                    {unreadKeys.includes(`u-${u.id}`) && (
                      <span className="w-2.5 h-2.5 rounded-full bg-red-500" />
                    )}
                    <span className={`text-[11px] ${active ? "text-indigo-200" : "text-neutral-400"}`}>{u.role}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: Chat thread + Video call + Whiteboard */}
        <div className="md:col-span-3 bg-white rounded-xl border border-neutral-200 shadow-sm flex flex-col overflow-hidden">
          <div className="px-4 py-3 bg-[#1a237e] text-white text-sm font-medium flex flex-wrap justify-between items-center gap-2">
            <div className="flex items-center gap-2">
              <MessageSquare className="w-4 h-4" />
              <span>
                {target
                  ? target.kind === "space"
                    ? `${target.label} — ${target.sub}`
                    : target.label
                  : "Sélectionnez une conversation"}
              </span>
            </div>

            {activeSpace && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowBoard((b) => !b)}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded text-xs cursor-pointer ${
                    showBoard ? "bg-white text-[#1a237e]" : "bg-white/15 hover:bg-white/25 text-white"
                  }`}
                >
                  <PenTool className="w-3.5 h-3.5" /> Tableau blanc
                </button>

                {canHostCall ? (
                  activeSpace.active_call_room ? (
                    <>
                      {joinedRoom !== activeSpace.active_call_room && (
                        <button
                          type="button"
                          onClick={() => setJoinedRoom(activeSpace.active_call_room)}
                          className="flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-xs cursor-pointer"
                        >
                          <Video className="w-3.5 h-3.5" /> Rejoindre
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={endCall}
                        className="flex items-center gap-1 px-2.5 py-1 rounded bg-red-600 hover:bg-red-700 text-white text-xs cursor-pointer"
                      >
                        <PhoneOff className="w-3.5 h-3.5" /> Terminer
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={startCall}
                      className="flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-xs cursor-pointer"
                    >
                      <Video className="w-3.5 h-3.5" /> Démarrer appel
                    </button>
                  )
                ) : (
                  activeSpace.active_call_room && (
                    <button
                      type="button"
                      onClick={() =>
                        setJoinedRoom(
                          joinedRoom === activeSpace.active_call_room ? null : activeSpace.active_call_room
                        )
                      }
                      className="flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-xs cursor-pointer"
                    >
                      <Video className="w-3.5 h-3.5" />
                      {joinedRoom === activeSpace.active_call_room ? "Quitter l'appel" : "Rejoindre l'appel"}
                    </button>
                  )
                )}
              </div>
            )}
          </div>

          {activeSpace && joinedRoom && activeSpace.active_call_room === joinedRoom && (
            <iframe
              title="Visioconférence"
              src={`https://meet.jit.si/${joinedRoom}#userInfo.displayName="${encodeURIComponent(user!.full_name)}"`}
              allow="camera; microphone; display-capture; fullscreen; autoplay"
              className="w-full h-72 border-b border-neutral-200"
            />
          )}

          {activeSpace && showBoard && <Whiteboard spaceId={activeSpace.id} />}

          <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-neutral-50">
            {messages.length === 0 && (
              <p className="text-sm text-neutral-400 text-center mt-8">Aucun message pour le moment.</p>
            )}
            {messages.map((m) => {
              const mine = m.sender_id === user!.id;
              return (
                <div key={m.id} className={`flex flex-col ${mine ? "items-end" : "items-start"}`}>
                  <span className="text-[11px] text-neutral-500 mb-0.5">
                    {mine ? "Moi" : `${m.sender_name} (${m.sender_role})`} ·{" "}
                    {new Date(m.created_at).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}
                  </span>
                  <div
                    className={`max-w-[75%] px-3 py-2 rounded-lg text-sm ${
                      mine ? "bg-[#1a237e] text-white" : "bg-white border border-neutral-200 text-neutral-800"
                    }`}
                  >
                    {m.content}
                  </div>
                </div>
              );
            })}
            <div ref={endRef} />
          </div>

          <form onSubmit={send} className="p-3 border-t border-neutral-200 flex gap-2 bg-white">
            <input
              placeholder="Écrire un message..."
              value={text}
              onChange={(e) => setText(e.target.value)}
              disabled={!target}
              maxLength={1000}
              className="flex-1 px-3 py-2 border border-neutral-300 rounded-md text-sm focus:outline-none focus:border-[#1a237e]"
            />
            <button
              type="submit"
              disabled={!target || !text.trim()}
              className="flex items-center gap-1.5 px-4 py-2 bg-[#1a237e] hover:bg-[#283593] disabled:opacity-50 text-white text-sm rounded-md cursor-pointer"
            >
              <Send className="w-4 h-4" /> Envoyer
            </button>
          </form>
        </div>
      </div>

      {showSpaceModal && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50" onClick={() => setShowSpaceModal(false)}>
          <form className="bg-white p-6 rounded-xl w-96 shadow-2xl space-y-3" onClick={(e) => e.stopPropagation()} onSubmit={createSpace}>
            <h3 className="text-lg font-semibold text-[#1a237e]">Nouveau canal matière</h3>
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
    </div>
  );
}

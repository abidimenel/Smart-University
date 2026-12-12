import { FormEvent, useEffect, useRef, useState } from "react";
import { MessageSquare, Send, User as UserIcon, Users } from "lucide-react";
import api from "./api";
import { useAuth } from "./auth";

interface ContactUser {
  id: number;
  full_name: string;
  role: string;
}

interface ContactGroup {
  id: number;
  nom: string;
}

interface MsgItem {
  id: number;
  sender_id: number;
  sender_name: string;
  sender_role: string;
  recipient_id: number | null;
  groupe_id: number | null;
  content: string;
  created_at: string;
}

type Target = { kind: "groupe"; id: number; label: string } | { kind: "user"; id: number; label: string };

export default function MessagesPage() {
  const { user } = useAuth();
  const [users, setUsers] = useState<ContactUser[]>([]);
  const [groupes, setGroupes] = useState<ContactGroup[]>([]);
  const [target, setTarget] = useState<Target | null>(null);
  const [messages, setMessages] = useState<MsgItem[]>([]);
  const [unreadKeys, setUnreadKeys] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem("unread_msg_keys") || "[]");
    } catch {
      return [];
    }
  });
  const [text, setText] = useState("");
  const endRef = useRef<HTMLDivElement>(null);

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

  useEffect(() => {
    api.get("/messages/contacts").then((r) => {
      setUsers(r.data.users);
      setGroupes(r.data.groupes);
      if (r.data.groupes.length > 0) {
        setTarget({ kind: "groupe", id: r.data.groupes[0].id, label: r.data.groupes[0].nom });
      } else if (r.data.users.length > 0) {
        setTarget({ kind: "user", id: r.data.users[0].id, label: r.data.users[0].full_name });
      }
    });
  }, []);

  useEffect(() => {
    if (!target) return;
    clearUnreadKey(target.kind === "groupe" ? `g-${target.id}` : `u-${target.id}`);
    const params = target.kind === "groupe" ? { groupe_id: target.id } : { user_id: target.id };
    api.get("/messages", { params }).then((r) => setMessages(r.data));
  }, [target]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // Listen for live WebSocket messages dispatched by Layout
  useEffect(() => {
    const onWs = (ev: Event) => {
      const msg = (ev as CustomEvent).detail as MsgItem;
      if (!target) return;
      const matchesGroup = target.kind === "groupe" && msg.groupe_id === target.id;
      const matchesPrivate =
        target.kind === "user" &&
        msg.groupe_id === null &&
        ((msg.sender_id === target.id && msg.recipient_id === user!.id) ||
          (msg.sender_id === user!.id && msg.recipient_id === target.id));
      if (matchesGroup || matchesPrivate) {
        setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
        clearUnreadKey(target.kind === "groupe" ? `g-${target.id}` : `u-${target.id}`);
      }
    };
    window.addEventListener("ws-message", onWs);
    return () => window.removeEventListener("ws-message", onWs);
  }, [target, user]);

  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (!target || !text.trim()) return;
    const payload =
      target.kind === "groupe"
        ? { groupe_id: target.id, content: text.trim() }
        : { recipient_id: target.id, content: text.trim() };
    setText("");
    const { data } = await api.post<MsgItem>("/messages", payload);
    setMessages((prev) => (prev.some((m) => m.id === data.id) ? prev : [...prev, data]));
  };

  return (
    <div className="space-y-4">
      <h2 className="text-xl font-semibold text-[#1a237e]">Messagerie</h2>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 h-[70vh]">
        {/* Left: Channels & Private contacts */}
        <div className="bg-white rounded-lg border border-neutral-200 shadow-sm overflow-y-auto p-3 space-y-4">
          <div>
            <div className="flex items-center gap-1.5 text-xs font-semibold uppercase text-neutral-500 px-2 mb-1.5">
              <Users className="w-3.5 h-3.5" /> Canaux de classe
            </div>
            {groupes.length === 0 ? (
              <p className="text-xs text-neutral-400 px-2">Aucune classe assignée</p>
            ) : (
              groupes.map((g) => (
                <button
                <button
                  key={`g-${g.id}`}
                  onClick={() => setTarget({ kind: "groupe", id: g.id, label: g.nom })}
                  className={`w-full text-left px-3 py-2 rounded-md text-sm flex justify-between items-center cursor-pointer ${
                    target?.kind === "groupe" && target.id === g.id
                      ? "bg-[#1a237e] text-white font-medium"
                      : "hover:bg-neutral-100"
                  }`}
                >
                  <span># {g.nom}</span>
                  {unreadKeys.includes(`g-${g.id}`) && (
                    <span className="w-2.5 h-2.5 rounded-full bg-red-500 shrink-0" />
                  )}
                </button>
              ))
            )}
          </div>

          <div>
            <div className="flex items-center gap-1.5 text-xs font-semibold uppercase text-neutral-500 px-2 mb-1.5">
              <UserIcon className="w-3.5 h-3.5" /> Messages privés
            </div>
            {users.map((u) => (
              <button
                key={`u-${u.id}`}
                onClick={() => setTarget({ kind: "user", id: u.id, label: u.full_name })}
                className={`w-full text-left px-3 py-2 rounded-md text-sm flex justify-between items-center cursor-pointer ${
                  target?.kind === "user" && target.id === u.id
                    ? "bg-[#1a237e] text-white font-medium"
                    : "hover:bg-neutral-100"
                }`}
              >
                <span className="truncate">{u.full_name}</span>
                <span className="flex items-center gap-1.5 ml-2">
                  {unreadKeys.includes(`u-${u.id}`) && (
                    <span className="w-2.5 h-2.5 rounded-full bg-red-500 shrink-0" />
                  )}
                  <span className="text-[11px] opacity-75">{u.role}</span>
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* Right: Chat thread */}
        <div className="md:col-span-2 bg-white rounded-lg border border-neutral-200 shadow-sm flex flex-col overflow-hidden">
          <div className="px-4 py-3 bg-[#1a237e] text-white text-sm font-medium flex items-center gap-2">
            <MessageSquare className="w-4 h-4" />
            <span>{target ? (target.kind === "groupe" ? `# ${target.label}` : target.label) : "Sélectionnez une conversation"}</span>
          </div>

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
    </div>
  );
}

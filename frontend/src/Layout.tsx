import { useEffect, useState } from "react";
import { Outlet, Link, useLocation } from "react-router-dom";
import axios from "axios";
import {
  Bell,
  BookOpen,
  Building2,
  Calendar,
  ClipboardList,
  FileText,
  GraduationCap,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  School,
  Users,
  X,
} from "lucide-react";
import api from "./api";
import { useAuth } from "./auth";

interface Notif {
  id: number;
  titre: string;
  message: string;
  is_read: boolean;
  created_at: string;
}

const NAV_LINKS = [
  { to: "/", label: "Accueil", icon: LayoutDashboard, roles: ["admin", "responsable", "enseignant", "etudiant"] },
  { to: "/calendar", label: "Emploi du temps", icon: Calendar, roles: ["admin", "responsable", "enseignant", "etudiant"] },
  { to: "/supports", label: "Supports", icon: BookOpen, roles: ["admin", "responsable", "enseignant", "etudiant"] },
  { to: "/messages", label: "Messages", icon: MessageSquare, roles: ["admin", "responsable", "enseignant", "etudiant"] },
  { to: "/academic", label: "Structure", icon: Building2, roles: ["admin", "responsable"] },
  { to: "/resources", label: "Ressources", icon: School, roles: ["admin", "responsable", "enseignant"] },
  { to: "/needs", label: "Besoins", icon: ClipboardList, roles: ["admin", "responsable"] },
  { to: "/users", label: "Comptes", icon: Users, roles: ["admin"] },
  { to: "/audit", label: "Audit", icon: FileText, roles: ["admin"] },
];

export default function Layout() {
  const { user, logout } = useAuth();
  const { pathname } = useLocation();
  const [notifs, setNotifs] = useState<Notif[]>([]);
  const [openBell, setOpenBell] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [unreadKeys, setUnreadKeys] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem("unread_msg_keys") || "[]");
    } catch {
      return [];
    }
  });
  const [toast, setToast] = useState<{ title: string; body: string; to?: string } | null>(null);

  const syncUnreadFromStorage = () => {
    try {
      setUnreadKeys(JSON.parse(localStorage.getItem("unread_msg_keys") || "[]"));
    } catch {
      setUnreadKeys([]);
    }
  };

  const addUnreadKey = (key: string) => {
    try {
      const cur: string[] = JSON.parse(localStorage.getItem("unread_msg_keys") || "[]");
      if (!cur.includes(key)) {
        const next = [...cur, key];
        localStorage.setItem("unread_msg_keys", JSON.stringify(next));
        setUnreadKeys(next);
        window.dispatchEvent(new Event("unread-updated"));
      }
    } catch {
      // ignore
    }
  };

  const showToast = (title: string, body: string, to?: string) => {
    setToast({ title, body, to });
    setTimeout(() => setToast((t) => (t?.body === body ? null : t)), 4000);
  };

  useEffect(() => {
    window.addEventListener("unread-updated", syncUnreadFromStorage);
    return () => window.removeEventListener("unread-updated", syncUnreadFromStorage);
  }, []);

  useEffect(() => {
    if (!user) return;
    const syncLists = () => {
      api.get("/notifications").then((r) => setNotifs(r.data)).catch(() => {});
      api.get("/messages/unread").then((r) => {
        (r.data.sender_ids || []).forEach((id: number) => addUnreadKey(`u-${id}`));
      }).catch(() => {});
    };
    syncLists();

    let cancelled = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: number | undefined;
    let pingTimer: number | undefined;
    let attempt = 0;

    const refreshAccessToken = async (): Promise<string | null> => {
      const refresh = localStorage.getItem("refresh_token");
      if (!refresh) return null;
      try {
        const { data } = await axios.post("/api/auth/refresh", { refresh_token: refresh });
        localStorage.setItem("access_token", data.access_token);
        return data.access_token;
      } catch {
        return null;
      }
    };

    const connect = async (forceRefresh = false) => {
      if (cancelled) return;
      let token = forceRefresh ? await refreshAccessToken() : localStorage.getItem("access_token");
      if (!token) token = await refreshAccessToken();
      if (!token || cancelled) return;

      const proto = location.protocol === "https:" ? "wss:" : "ws:";
      const socket = new WebSocket(`${proto}//${location.host}/api/ws/notifications?token=${token}`);
      ws = socket;

      socket.onopen = () => {
        if (cancelled) {
          socket.close();
          return;
        }
        attempt = 0;
        pingTimer = window.setInterval(() => {
          if (socket.readyState === WebSocket.OPEN) {
            socket.send(JSON.stringify({ event: "ping" }));
          }
        }, 25000);
      };

      socket.onmessage = (ev) => {
        try {
          const item = JSON.parse(ev.data);
          if (item.event === "pong") return;
          if (item.event === "message") {
            if (item.sender_id !== user.id) {
              const key = item.space_id ? `s-${item.space_id}` : `u-${item.sender_id}`;
              addUnreadKey(key);
              showToast(`Message de ${item.sender_name}`, item.content, "/messages");
            }
            window.dispatchEvent(new CustomEvent("ws-message", { detail: item }));
          } else if (item.event === "call") {
            window.dispatchEvent(new CustomEvent("ws-call", { detail: item }));
          } else if (item.event === "draw" || item.event === "clear_board") {
            window.dispatchEvent(new CustomEvent("ws-board", { detail: item }));
          } else {
            setNotifs((prev) =>
              item.id && prev.some((n) => n.id === item.id) ? prev : [item, ...prev]
            );
            showToast(item.titre, item.message);
          }
        } catch {
          // ignore malformed frames
        }
      };

      socket.onclose = (ev) => {
        if (pingTimer !== undefined) {
          clearInterval(pingTimer);
          pingTimer = undefined;
        }
        if (cancelled) return;
        const delay = Math.min(1000 * 2 ** attempt, 15000);
        attempt += 1;
        const shouldRefresh = ev.code === 1008 || ev.code === 1006;
        reconnectTimer = window.setTimeout(() => {
          syncLists();
          void connect(shouldRefresh);
        }, delay);
      };
    };

    void connect();

    const onSend = (ev: Event) => {
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify((ev as CustomEvent).detail));
      }
    };
    window.addEventListener("ws-send", onSend);

    return () => {
      cancelled = true;
      window.removeEventListener("ws-send", onSend);
      if (reconnectTimer !== undefined) clearTimeout(reconnectTimer);
      if (pingTimer !== undefined) clearInterval(pingTimer);
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.close();
      }
    };
  }, [user?.id]);

  const unread = notifs.filter((n) => !n.is_read).length;

  const markRead = async (id: number) => {
    await api.patch(`/notifications/${id}/read`);
    setNotifs((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
  };

  const markAllRead = async () => {
    await api.patch("/notifications/read-all");
    setNotifs((prev) => prev.map((n) => ({ ...n, is_read: true })));
  };

  return (
    <div className="flex min-h-screen bg-neutral-100 text-neutral-800">
      <aside
        className={`${
          menuOpen ? "fixed inset-y-0 left-0 z-40 flex" : "hidden"
        } md:flex w-56 shrink-0 bg-[#1a237e] text-white flex-col`}
      >
        <div className="px-4 py-5 text-lg font-semibold border-b border-white/10 flex justify-between items-center">
          <span className="flex items-center gap-2">
            <GraduationCap className="w-5 h-5" /> iTeam University
          </span>
          <button onClick={() => setMenuOpen(false)} className="md:hidden cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
        <nav className="flex flex-col py-2">
          {NAV_LINKS.filter((l) => l.roles.includes(user!.role)).map((l) => {
            const Icon = l.icon;
            return (
              <Link
                key={l.to}
                to={l.to}
                onClick={() => setMenuOpen(false)}
                className={`flex items-center gap-2.5 px-4 py-3 text-sm transition-colors ${
                  pathname === l.to
                    ? "bg-white/15 text-white font-medium"
                    : "text-white/75 hover:bg-white/10 hover:text-white"
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="flex-1">{l.label}</span>
                {l.to === "/messages" && unreadKeys.length > 0 && (
                  <span className="w-2.5 h-2.5 rounded-full bg-red-500 shrink-0" />
                )}
              </Link>
            );
          })}
        </nav>
      </aside>

      <main className="flex-1 flex flex-col min-w-0">
        <header className="flex justify-between items-center px-4 md:px-6 py-3 bg-white border-b border-neutral-200">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMenuOpen((m) => !m)}
              className="md:hidden p-1.5 border border-neutral-300 rounded cursor-pointer"
              aria-label="Menu"
            >
              <Menu className="w-4 h-4" />
            </button>
            <span className="text-sm font-medium">Bonjour, {user!.full_name}</span>
          </div>
          <div className="flex items-center gap-3 relative">
            <button
              onClick={() => setOpenBell((o) => !o)}
              className="relative flex items-center gap-1 px-2.5 py-1.5 text-sm border border-neutral-300 rounded-md hover:bg-neutral-100 cursor-pointer"
              title="Notifications"
            >
              <Bell className="w-4 h-4" />
              {unread > 0 && (
                <span className="px-1.5 py-0.5 text-xs bg-red-600 text-white rounded-full">
                  {unread}
                </span>
              )}
            </button>

            {openBell && (
              <div className="absolute right-0 top-11 w-80 bg-white border border-neutral-200 rounded-lg shadow-xl z-50 overflow-hidden">
                <div className="flex justify-between items-center px-3 py-2 bg-[#1a237e] text-white text-xs">
                  <span>Notifications ({unread} non lues)</span>
                  {unread > 0 && (
                    <button onClick={markAllRead} className="underline cursor-pointer">
                      Tout lire
                    </button>
                  )}
                </div>
                <div className="max-h-72 overflow-y-auto divide-y divide-neutral-100">
                  {notifs.length === 0 ? (
                    <div className="p-4 text-xs text-neutral-400 text-center">Aucune notification</div>
                  ) : (
                    notifs.map((n) => (
                      <div
                        key={n.id}
                        onClick={() => !n.is_read && markRead(n.id)}
                        className={`p-3 text-xs cursor-pointer ${
                          n.is_read ? "bg-white text-neutral-500" : "bg-indigo-50 font-medium"
                        }`}
                      >
                        <div className="text-[#1a237e]">{n.titre}</div>
                        <div className="mt-0.5">{n.message}</div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            <Link
              to="/change-password"
              className="flex items-center gap-1.5 px-3 py-1.5 text-sm border border-neutral-300 rounded-md hover:bg-neutral-100"
              title="Changer mon mot de passe"
            >
              <KeyRound className="w-4 h-4" />
              <span className="hidden sm:inline">Mot de passe</span>
            </Link>

            <button
              onClick={logout}
              className="flex items-center gap-1.5 px-3 py-1.5 text-sm border border-neutral-300 rounded-md hover:bg-neutral-100 cursor-pointer"
            >
              <LogOut className="w-4 h-4" /> Déconnexion
            </button>
          </div>
        </header>
        <div className="p-6 flex-1">
          <Outlet />
        </div>
      </main>

      {toast && (
        <div className="fixed bottom-4 right-4 z-50 w-80 bg-[#1a237e] text-white p-3.5 rounded-lg shadow-xl text-xs space-y-1">
          <div className="flex justify-between items-start gap-2">
            <strong className="text-sm">{toast.title}</strong>
            <button onClick={() => setToast(null)} className="opacity-75 hover:opacity-100 cursor-pointer">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <p className="opacity-90 truncate">{toast.body}</p>
          {toast.to && (
            <Link
              to={toast.to}
              onClick={() => setToast(null)}
              className="inline-block underline text-indigo-200 mt-1"
            >
              Ouvrir →
            </Link>
          )}
        </div>
      )}
    </div>
  );
}

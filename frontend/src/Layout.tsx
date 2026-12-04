import { Outlet, Link, useLocation } from "react-router-dom";
import { useAuth } from "./auth";

const NAV_LINKS = [
  { to: "/", label: "📊 Accueil", roles: ["admin", "responsable", "enseignant", "etudiant"] },
  { to: "/calendar", label: "📅 Emploi du temps", roles: ["admin", "responsable", "enseignant", "etudiant"] },
  { to: "/academic", label: "🏛️ Structure", roles: ["admin", "responsable"] },
  { to: "/resources", label: "🏫 Ressources", roles: ["admin", "responsable", "enseignant"] },
  { to: "/needs", label: "📋 Besoins", roles: ["admin", "responsable"] },
  { to: "/users", label: "👥 Comptes", roles: ["admin"] },
];

export default function Layout() {
  const { user, logout } = useAuth();
  const { pathname } = useLocation();

  return (
    <div className="flex min-h-screen bg-neutral-100 text-neutral-800">
      <aside className="w-56 shrink-0 bg-[#1a237e] text-white flex flex-col">
        <div className="px-4 py-5 text-lg font-semibold border-b border-white/10">
          🎓 iTeam University
        </div>
        <nav className="flex flex-col py-2">
          {NAV_LINKS.filter((l) => l.roles.includes(user!.role)).map((l) => (
            <Link
              key={l.to}
              to={l.to}
              className={`px-4 py-3 text-sm transition-colors ${
                pathname === l.to
                  ? "bg-white/15 text-white font-medium"
                  : "text-white/75 hover:bg-white/10 hover:text-white"
              }`}
            >
              {l.label}
            </Link>
          ))}
        </nav>
      </aside>

      <main className="flex-1 flex flex-col min-w-0">
        <header className="flex justify-between items-center px-6 py-3 bg-white border-b border-neutral-200">
          <span className="text-sm font-medium">Bonjour, {user!.full_name}</span>
          <button
            onClick={logout}
            className="px-3 py-1.5 text-sm border border-neutral-300 rounded-md hover:bg-neutral-100 cursor-pointer"
          >
            ⏻ Déconnexion
          </button>
        </header>
        <div className="p-6 flex-1">
          <Outlet />
        </div>
      </main>
    </div>
  );
}

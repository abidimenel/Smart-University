import { useAuth } from "./auth";

export default function DashboardPage() {
  const { user } = useAuth();
  return (
    <div className="space-y-3">
      <h2 className="text-xl font-semibold text-[#1a237e]">Tableau de bord</h2>
      <p>
        Bienvenue, <strong>{user!.full_name}</strong> — rôle :{" "}
        <span className="italic text-neutral-600">{user!.role}</span>
      </p>
      <p className="text-sm text-neutral-500">
        Les modules de gestion (enseignants, salles, groupes, cours) seront
        disponibles dans les prochains sprints.
      </p>
    </div>
  );
}

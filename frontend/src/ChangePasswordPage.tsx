import { FormEvent, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AlertTriangle, CheckCircle2, KeyRound, LogOut } from "lucide-react";
import api from "./api";
import { useAuth } from "./auth";

export default function ChangePasswordPage({ forced = false }: { forced?: boolean }) {
  const { user, logout, updateUser } = useAuth();
  const navigate = useNavigate();

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setSuccess("");
    if (newPassword !== confirmPassword) {
      setError("Les deux mots de passe ne correspondent pas");
      return;
    }
    setLoading(true);
    try {
      const { data } = await api.post("/auth/change-password", {
        current_password: currentPassword,
        new_password: newPassword,
      });
      updateUser(data);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      if (forced) {
        navigate("/");
      } else {
        setSuccess("Mot de passe mis à jour avec succès.");
      }
    } catch (err: any) {
      setError(err?.response?.data?.detail || "Erreur lors de la modification du mot de passe");
    } finally {
      setLoading(false);
    }
  };

  const card = (
    <div className="bg-white p-8 rounded-xl w-full max-w-md shadow-xl border border-neutral-200 space-y-4">
      <div className="flex items-center gap-2 text-lg font-bold text-[#1a237e]">
        <KeyRound className="w-5 h-5" />
        <span>{forced ? "Changement de mot de passe requis" : "Changer mon mot de passe"}</span>
      </div>

      {forced && (
        <div className="flex items-start gap-2 text-xs text-amber-900 bg-amber-50 border border-amber-200 px-3 py-2.5 rounded-md">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
          <span>
            Bonjour <strong>{user?.full_name}</strong>, votre compte a été créé avec un mot de passe temporaire. Veuillez le modifier pour accéder à la plateforme.
          </span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-3">
        <input
          type="password"
          placeholder={forced ? "Mot de passe temporaire actuel" : "Mot de passe actuel"}
          value={currentPassword}
          onChange={(e) => setCurrentPassword(e.target.value)}
          required
          minLength={6}
          autoFocus
          className="w-full px-3 py-2.5 border border-neutral-300 rounded-md text-sm focus:outline-none focus:border-[#1a237e]"
        />
        <input
          type="password"
          placeholder="Nouveau mot de passe (min 6 caractères)"
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
          required
          minLength={6}
          className="w-full px-3 py-2.5 border border-neutral-300 rounded-md text-sm focus:outline-none focus:border-[#1a237e]"
        />
        <input
          type="password"
          placeholder="Confirmer le nouveau mot de passe"
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          required
          minLength={6}
          className="w-full px-3 py-2.5 border border-neutral-300 rounded-md text-sm focus:outline-none focus:border-[#1a237e]"
        />
        <button
          type="submit"
          disabled={loading}
          className="w-full py-2.5 bg-[#1a237e] hover:bg-[#283593] disabled:opacity-60 text-white rounded-md font-medium cursor-pointer transition-colors text-sm"
        >
          {loading ? "Enregistrement..." : "Mettre à jour le mot de passe"}
        </button>
      </form>

      {error && (
        <div className="text-sm text-red-700 bg-red-50 px-3 py-2 rounded-md">
          {error}
        </div>
      )}
      {success && (
        <div className="flex items-center gap-2 text-sm text-emerald-800 bg-emerald-50 px-3 py-2 rounded-md">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{success}</span>
        </div>
      )}

      {forced && (
        <button
          type="button"
          onClick={logout}
          className="w-full flex items-center justify-center gap-1.5 py-2 text-xs text-neutral-600 hover:text-neutral-900 border border-neutral-300 rounded-md hover:bg-neutral-50 cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" /> Se déconnecter
        </button>
      )}
    </div>
  );

  if (forced) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-gradient-to-br from-[#1a237e] to-[#0d47a1] p-4">
        {card}
      </div>
    );
  }

  return <div className="flex justify-center py-6">{card}</div>;
}

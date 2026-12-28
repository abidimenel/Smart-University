import { FormEvent, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowLeft, CheckCircle2, GraduationCap, Mail } from "lucide-react";
import api from "./api";

export default function ForgotPasswordPage() {
  const [searchParams] = useSearchParams();
  const tokenFromUrl = searchParams.get("token") || "";

  const [step, setStep] = useState<"request" | "reset">(tokenFromUrl ? "reset" : "request");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [info, setInfo] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);

  const requestReset = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setInfo("");
    setLoading(true);
    try {
      const { data } = await api.post("/auth/forgot-password", { email });
      setInfo(data.message);
      setStep("reset");
    } catch (err: any) {
      setError(err?.response?.data?.detail || "Impossible d'envoyer l'email de réinitialisation");
    } finally {
      setLoading(false);
    }
  };

  const submitReset = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    if (newPassword !== confirmPassword) {
      setError("Les deux mots de passe ne correspondent pas");
      return;
    }
    setLoading(true);
    try {
      const payload = tokenFromUrl
        ? { token: tokenFromUrl, new_password: newPassword }
        : { email, code, new_password: newPassword };
      const { data } = await api.post("/auth/reset-password", payload);
      setInfo(data.message);
      setDone(true);
    } catch (err: any) {
      setError(err?.response?.data?.detail || "Lien ou code invalide");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex items-center justify-center min-h-screen bg-gradient-to-br from-[#1a237e] to-[#0d47a1] p-4">
      <div className="bg-white p-8 rounded-xl w-full max-w-md shadow-2xl space-y-4">
        <div className="text-center">
          <h1 className="flex items-center justify-center gap-2 text-2xl font-bold text-[#1a237e]">
            <GraduationCap className="w-7 h-7" /> iTeam University
          </h1>
          <p className="text-sm text-neutral-500 mt-1">
            {done
              ? "Mot de passe réinitialisé"
              : step === "request"
              ? "Mot de passe oublié"
              : "Réinitialiser le mot de passe"}
          </p>
        </div>

        {done ? (
          <div className="space-y-4 text-center">
            <div className="flex items-center justify-center gap-2 text-sm text-emerald-800 bg-emerald-50 px-4 py-3 rounded-md">
              <CheckCircle2 className="w-5 h-5 shrink-0" />
              <span>{info || "Mot de passe réinitialisé avec succès."}</span>
            </div>
            <Link
              to="/login"
              className="block w-full py-2.5 bg-[#1a237e] hover:bg-[#283593] text-white rounded-md font-medium text-sm text-center"
            >
              Retour à la connexion
            </Link>
          </div>
        ) : step === "request" ? (
          <form onSubmit={requestReset} className="space-y-4">
            <p className="text-xs text-neutral-600">
              Saisissez votre adresse email. Un code de vérification et un lien de réinitialisation vous seront envoyés par email.
            </p>
            <input
              type="email"
              placeholder="Votre email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoFocus
              className="w-full px-3 py-2.5 border border-neutral-300 rounded-md text-sm focus:outline-none focus:border-[#1a237e]"
            />
            <button
              type="submit"
              disabled={loading}
              className="w-full flex items-center justify-center gap-2 py-2.5 bg-[#1a237e] hover:bg-[#283593] disabled:opacity-60 text-white rounded-md font-medium cursor-pointer transition-colors text-sm"
            >
              <Mail className="w-4 h-4" />
              {loading ? "Envoi en cours..." : "Envoyer le code par email"}
            </button>
            <div className="flex justify-between items-center text-xs pt-1">
              <Link to="/login" className="inline-flex items-center gap-1 text-neutral-600 hover:text-[#1a237e]">
                <ArrowLeft className="w-3.5 h-3.5" /> Retour
              </Link>
              <button
                type="button"
                onClick={() => {
                  setError("");
                  setStep("reset");
                }}
                className="text-[#1a237e] hover:underline cursor-pointer"
              >
                J'ai déjà un code
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={submitReset} className="space-y-3">
            {info && (
              <div className="text-xs text-emerald-800 bg-emerald-50 px-3 py-2 rounded-md">
                {info}
              </div>
            )}
            {!tokenFromUrl && (
              <>
                <input
                  type="email"
                  placeholder="Votre email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  className="w-full px-3 py-2.5 border border-neutral-300 rounded-md text-sm focus:outline-none focus:border-[#1a237e]"
                />
                <input
                  type="text"
                  placeholder="Code à 6 chiffres reçu par email"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  required
                  maxLength={6}
                  className="w-full px-3 py-2.5 border border-neutral-300 rounded-md text-sm tracking-widest focus:outline-none focus:border-[#1a237e]"
                />
              </>
            )}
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
              {loading ? "Validation..." : "Réinitialiser le mot de passe"}
            </button>
            <div className="flex justify-between items-center text-xs pt-1">
              <Link to="/login" className="inline-flex items-center gap-1 text-neutral-600 hover:text-[#1a237e]">
                <ArrowLeft className="w-3.5 h-3.5" /> Retour à la connexion
              </Link>
              {!tokenFromUrl && (
                <button
                  type="button"
                  onClick={() => {
                    setError("");
                    setStep("request");
                  }}
                  className="text-[#1a237e] hover:underline cursor-pointer"
                >
                  Renvoyer un code
                </button>
              )}
            </div>
          </form>
        )}

        {error && (
          <div className="text-sm text-red-700 bg-red-50 px-3 py-2 rounded-md">
            {error}
          </div>
        )}
      </div>
    </div>
  );
}

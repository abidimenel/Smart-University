import { FormEvent, useState } from "react";
import { Link } from "react-router-dom";
import { GraduationCap } from "lucide-react";
import { useAuth } from "./auth";

export default function LoginPage() {
  const { login } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await login(email, password);
    } catch (err: any) {
      setError(err?.response?.data?.detail || "Email ou mot de passe incorrect");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex items-center justify-center min-h-screen bg-gradient-to-br from-[#1a237e] to-[#0d47a1]">
      <form
        onSubmit={handleSubmit}
        className="bg-white p-10 rounded-xl w-96 shadow-2xl space-y-4"
      >
        <div className="text-center">
          <h1 className="flex items-center justify-center gap-2 text-2xl font-bold text-[#1a237e]">
            <GraduationCap className="w-7 h-7" /> iTeam University
          </h1>
          <p className="text-sm text-neutral-500 mt-1">Gestion d'Emploi du Temps</p>
        </div>

        <input
          type="email"
          placeholder="Email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
          autoFocus
          className="w-full px-3 py-2.5 border border-neutral-300 rounded-md text-sm focus:outline-none focus:border-[#1a237e]"
        />
        <input
          type="password"
          placeholder="Mot de passe"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          className="w-full px-3 py-2.5 border border-neutral-300 rounded-md text-sm focus:outline-none focus:border-[#1a237e]"
        />
        <div className="flex justify-end">
          <Link
            to="/forgot-password"
            className="text-xs text-[#1a237e] hover:underline"
          >
            Mot de passe oublié ?
          </Link>
        </div>
        <button
          type="submit"
          disabled={loading}
          className="w-full py-2.5 bg-[#1a237e] hover:bg-[#283593] disabled:opacity-60 text-white rounded-md font-medium cursor-pointer transition-colors"
        >
          {loading ? "Connexion..." : "Se connecter"}
        </button>
        {error && (
          <div className="text-sm text-red-700 bg-red-50 px-3 py-2 rounded-md">
            {error}
          </div>
        )}
      </form>
    </div>
  );
}

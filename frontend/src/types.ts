export interface User {
  id: number;
  email: string;
  full_name: string;
  role: "admin" | "responsable" | "enseignant" | "etudiant";
  is_active: boolean;
  must_change_password?: boolean;
  groupe_id: number | null;
  created_at: string;
}

export interface TokenResponse {
  access_token: string;
  refresh_token: string;
  token_type: string;
  user: User;
}

export interface Departement { id: number; nom: string; code: string; }
export interface Filiere { id: number; nom: string; code: string; departement_id: number; }
export interface Niveau { id: number; nom: string; filiere_id: number; }
export interface Semestre { id: number; nom: string; niveau_id: number; }
export interface Groupe { id: number; nom: string; effectif: number; niveau_id: number; parent_id: number | null; }
export interface Matiere { id: number; nom: string; code: string; volume_horaire: number; niveau_id: number; semestre_id: number | null; groupe_ids: number[]; }
export interface Periode { id: number; nom: string; date_debut: string; date_fin: string; jours_ouvrables: string; is_active: boolean; }
export interface Creneau { id: number; libelle: string; heure_debut: string; heure_fin: string; periode_id: number; }

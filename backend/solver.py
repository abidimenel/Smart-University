"""US-21 & US-23: Google OR-Tools CP-SAT timetable solver with hard constraints."""

from collections import defaultdict
from ortools.sat.python import cp_model
from sqlalchemy.orm import Session

from models import Filiere, Groupe, Niveau
from solver_adapter import build_solver_input


def get_department_group_ids(db: Session, dept_id: int) -> set[int]:
    return {
        g.id
        for g in db.query(Groupe)
        .join(Niveau, Groupe.niveau_id == Niveau.id)
        .join(Filiere, Niveau.filiere_id == Filiere.id)
        .filter(Filiere.departement_id == dept_id)
        .all()
    }


def _filter_needs_by_scope(
    db: Session, needs: list[dict], scope: str, target_id: int | None
) -> list[dict]:
    if scope == "groupe" and target_id is not None:
        return [n for n in needs if n["groupe_id"] == target_id]
    if scope == "departement" and target_id is not None:
        grp_ids = get_department_group_ids(db, target_id)
        return [n for n in needs if n["groupe_id"] in grp_ids]
    return needs


def solve_timetable(
    db: Session,
    periode_id: int | None = None,
    scope: str = "institution",
    target_id: int | None = None,
) -> tuple[list[dict], str]:
    """Generate conflict-free sessions respecting capacity, room type, and teacher unavailabilities."""
    data = build_solver_input(db, periode_id)
    needs = _filter_needs_by_scope(db, data["needs"], scope, target_id)
    if not needs:
        return [], "Aucun besoin de cours à planifier pour ce périmètre."

    days = data["days"]
    slots = data["slots"]
    rooms = data["rooms"]
    groups = {g["id"]: g for g in data["groups"]}
    unavails = data["teacher_unavailabilities"]
    existing = data["existing_sessions"]

    # Expand each need into individual weekly session tasks
    tasks = []
    for need in needs:
        for _ in range(need["seances_par_semaine"]):
            tasks.append(need)

    model = cp_model.CpModel()
    x: dict[tuple[int, int, int, int], cp_model.IntVar] = {}

    teacher_slot = defaultdict(list)
    group_slot = defaultdict(list)
    room_slot = defaultdict(list)

    for k, need in enumerate(tasks):
        grp = groups[need["groupe_id"]]
        valid_vars = []

        for d_idx, day in enumerate(days):
            for s_idx, slot in enumerate(slots):
                h_deb, h_fin = slot["heure_debut"], slot["heure_fin"]

                # Hard check: teacher unavailability
                if any(
                    u["enseignant_id"] == need["enseignant_id"]
                    and u["jour"] == day
                    and u["heure_debut"] < h_fin
                    and u["heure_fin"] > h_deb
                    for u in unavails
                ):
                    continue

                # Hard check: existing sessions for teacher or group
                if any(
                    ex["jour"] == day
                    and ex["heure_debut"] < h_fin
                    and ex["heure_fin"] > h_deb
                    and (
                        ex["enseignant_id"] == need["enseignant_id"]
                        or ex["groupe_id"] == need["groupe_id"]
                    )
                    for ex in existing
                ):
                    continue

                for r_idx, room in enumerate(rooms):
                    # Hard check: room capacity & type
                    if room["capacite"] < grp["effectif"]:
                        continue
                    if room["type"] != need["type_salle_requis"]:
                        continue

                    # Hard check: room already occupied by existing session
                    if any(
                        ex["jour"] == day
                        and ex["heure_debut"] < h_fin
                        and ex["heure_fin"] > h_deb
                        and ex["salle_id"] == room["id"]
                        for ex in existing
                    ):
                        continue

                    var = model.NewBoolVar(f"x_{k}_{d_idx}_{s_idx}_{r_idx}")
                    x[(k, d_idx, s_idx, r_idx)] = var
                    valid_vars.append(var)
                    teacher_slot[(need["enseignant_id"], d_idx, s_idx)].append(var)
                    group_slot[(need["groupe_id"], d_idx, s_idx)].append(var)
                    room_slot[(room["id"], d_idx, s_idx)].append(var)

        if not valid_vars:
            return (
                [],
                f"Impossible de placer le besoin #{need['id']} : aucune salle '{need['type_salle_requis']}' (>= {grp['effectif']} places) ou aucun créneau libre.",
            )
        model.AddExactlyOne(valid_vars)

    # Hard no-overlap constraints
    for vars_list in teacher_slot.values():
        if len(vars_list) > 1:
            model.AddAtMostOne(vars_list)
    for vars_list in group_slot.values():
        if len(vars_list) > 1:
            model.AddAtMostOne(vars_list)
    for vars_list in room_slot.values():
        if len(vars_list) > 1:
            model.AddAtMostOne(vars_list)

    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = 10.0
    status = solver.Solve(model)

    if status not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        return [], "Aucune solution sans conflit trouvée pour ces contraintes."

    generated = []
    for (k, d_idx, s_idx, r_idx), var in x.items():
        if solver.Value(var):
            need = tasks[k]
            generated.append(
                {
                    "besoin_id": need["id"],
                    "matiere_id": need["matiere_id"],
                    "enseignant_id": need["enseignant_id"],
                    "groupe_id": need["groupe_id"],
                    "salle_id": rooms[r_idx]["id"],
                    "periode_id": periode_id,
                    "jour": days[d_idx],
                    "heure_debut": slots[s_idx]["heure_debut"],
                    "heure_fin": slots[s_idx]["heure_fin"],
                    "statut": "brouillon",
                }
            )
    return generated, f"{len(generated)} séance(s) générée(s) en brouillon."

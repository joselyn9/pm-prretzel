"""Seed static lookup data into PostgreSQL (Railway).

This script is **idempotent**: you can run it multiple times safely.

It reads the CSV table exports in ./seed_data (or the paths you pass via env vars)
and upserts:
- permissions
- role_permissions
- activities (activity catalog)
- budget_templates

Usage (example):
    python -m app.seed

Or:
    python seed.py

Env vars (optional):
    SEED_PERMISSIONS_CSV=app/seed_data/permissions.csv
    SEED_ROLE_PERMISSIONS_CSV=app/seed_data/role_permissions.csv
    SEED_ACTIVITIES_CSV=app/seed_data/activities.csv
    SEED_BUDGET_TEMPLATES_CSV=app/seed_data/budget_templates.csv

Notes:
- role_permissions in the export references role_id numerically. This assumes your project roles
  are created by migrations and use consistent IDs. If your role IDs differ in Railway, update
  your export or extend this script to map roles by key.
"""

from __future__ import annotations

import csv
import json
import os
from dataclasses import dataclass
from datetime import datetime
from typing import Any, Dict, Iterable, List, Optional, Tuple

from sqlalchemy.orm import Session

# ---- Try common import locations (adjust if your project uses different paths) ----
try:
    from app.database import SessionLocal, engine, Base  # type: ignore
except Exception:
    # Fallback: local relative import style
    from .database import SessionLocal, engine, Base  # type: ignore

try:
    from app import models  # type: ignore
except Exception:
    from . import models  # type: ignore


# Ensure tables exist (safe for dev; in prod you should run Alembic migrations first)
Base.metadata.create_all(bind=engine)


# -----------------------------
# Helpers
# -----------------------------
def _here() -> str:
    return os.path.dirname(os.path.abspath(__file__))


def _default_seed_path(filename: str) -> str:
    # Look for a sibling folder "seed_data" by default, else fall back to current dir
    candidate = os.path.join(_here(), "seed_data", filename)
    if os.path.exists(candidate):
        return candidate
    return os.path.join(_here(), filename)


def _resolve_csv_path(path: str) -> str:
    """
    Accepts either:
    - a direct file path
    - a directory containing exactly one CSV/MD file
    """
    if os.path.isfile(path):
        return path

    if os.path.isdir(path):
        files = [
            f for f in os.listdir(path)
            if f.lower().endswith((".csv", ".md"))
        ]
        if not files:
            raise FileNotFoundError(f"No CSV/MD files found in directory: {path}")
        if len(files) > 1:
            raise RuntimeError(
                f"Multiple CSV/MD files found in {path}. Please specify one explicitly."
            )
        return os.path.join(path, files[0])

    raise FileNotFoundError(f"Path does not exist: {path}")


def _read_csv_rows(path: str) -> List[Dict[str, Any]]:
    csv_path = _resolve_csv_path(path)
    with open(csv_path, "r", encoding="utf-8", newline="") as f:
        reader = csv.DictReader(f)
        return list(reader)


def _as_bool(v: Any) -> Optional[bool]:
    if v is None:
        return None
    if isinstance(v, bool):
        return v
    s = str(v).strip().lower()
    if s in ("true", "t", "1", "yes", "y"):
        return True
    if s in ("false", "f", "0", "no", "n"):
        return False
    return None


def _as_int(v: Any) -> Optional[int]:
    if v is None:
        return None
    s = str(v).strip()
    if s == "" or s.upper() == "NULL":
        return None
    return int(s)


def _as_str_or_none(v: Any) -> Optional[str]:
    if v is None:
        return None
    s = str(v)
    if s.strip() == "" or s.strip().upper() == "NULL":
        return None
    return s


def _as_uuid_str(v: Any) -> Optional[str]:
    # Keep UUID as string (SQLAlchemy UUID columns accept str in most setups)
    return _as_str_or_none(v)


def _as_dt_or_none(v: Any) -> Optional[datetime]:
    s = _as_str_or_none(v)
    if not s:
        return None
    # Support "2025-11-30 19:13:04.090112-05" and ISO strings
    try:
        return datetime.fromisoformat(s)
    except Exception:
        # last resort: let DB parse, but keep as string if you prefer
        return datetime.fromisoformat(s.replace("Z", "+00:00"))


def _model(name_options: List[str]):
    """Return the first models.<Name> that exists."""
    for n in name_options:
        cls = getattr(models, n, None)
        if cls is not None:
            return cls
    raise AttributeError(f"None of these model classes exist: {name_options}")


# -----------------------------
# Seeders
# -----------------------------
def seed_permissions(db: Session, permissions_csv: str) -> Dict[int, Any]:
    Permission = _model(["Permission"])  # expected
    rows = _read_csv_rows(permissions_csv)

    file_id_to_perm = {}

    for r in rows:
        file_id = _as_int(r.get("id"))
        key = _as_str_or_none(r.get("key"))
        label = _as_str_or_none(r.get("label"))
        category = _as_str_or_none(r.get("category"))
        description = _as_str_or_none(r.get("description"))

        if not key:
            continue

        perm = db.query(Permission).filter(Permission.key == key).first()
        if not perm:
            perm = Permission(
                key=key,
                label=label,
                category=category,
                description=description,
            )
            db.add(perm)
            db.flush()  # get id
        else:
            # update existing fields
            if label is not None:
                perm.label = label
            if category is not None:
                perm.category = category
            perm.description = description

        if file_id is not None:
            file_id_to_perm[file_id] = perm

    db.flush()
    return file_id_to_perm


def seed_role_permissions(
    db: Session,
    role_permissions_csv: str,
    file_id_to_perm: Dict[int, Any],
):
    RolePermission = _model(["RolePermission"])  # expected

    # Detect FK field names on the model
    role_fk = None
    perm_fk = None

    for cand in ("role_id", "project_role_id", "projectrole_id"):
        if hasattr(RolePermission, cand):
            role_fk = cand
            break

    for cand in ("permission_id", "perm_id", "project_permission_id"):
        if hasattr(RolePermission, cand):
            perm_fk = cand
            break

    if not role_fk or not perm_fk:
        raise AttributeError(
            f"RolePermission model missing expected FK fields. "
            f"Found role_fk={role_fk}, perm_fk={perm_fk}. "
            f"RolePermission has: {[c for c in dir(RolePermission) if not c.startswith('_')]}"
        )

    allowed_field = "allowed" if hasattr(RolePermission, "allowed") else None

    rows = _read_csv_rows(role_permissions_csv)

    for r in rows:
        role_id = _as_int(r.get("role_id"))
        perm_file_id = _as_int(r.get("permission_id"))
        allowed = _as_bool(r.get("allowed"))

        if role_id is None or perm_file_id is None:
            continue

        perm_obj = file_id_to_perm.get(perm_file_id)
        if perm_obj is None:
            continue

        filters = {
            role_fk: role_id,
            perm_fk: perm_obj.id,
        }

        existing = db.query(RolePermission).filter_by(**filters).first()

        if not existing:
            kwargs = dict(filters)
            if allowed_field and allowed is not None:
                kwargs[allowed_field] = allowed
            db.add(RolePermission(**kwargs))
        else:
            if allowed_field and allowed is not None:
                setattr(existing, allowed_field, allowed)

    db.flush()


def seed_activities(db: Session, activities_csv: str):
    # Your codebase might name this differently (ActivityCatalogItem / ActivityTemplate / Activity)
    ActivityModel = _model(["ActivityCatalogItem", "ActivityCatalog", "ActivityTemplate", "Activity"])

    rows = _read_csv_rows(activities_csv)

    for r in rows:
        act_id = _as_uuid_str(r.get("id"))
        name = _as_str_or_none(r.get("name"))
        description = _as_str_or_none(r.get("description"))
        is_custom = _as_bool(r.get("is_custom"))
        date_added = _as_dt_or_none(r.get("date_added"))

        if not act_id or not name:
            continue

        obj = db.query(ActivityModel).filter(ActivityModel.id == act_id).first()
        if not obj:
            kwargs = dict(
                id=act_id,
                name=name,
                description=description,
            )

            # Optional fields (only set if model supports them)
            for field, value in [
                ("is_custom", is_custom),
                ("date_added", date_added),
            ]:
                if hasattr(ActivityModel, field) and value is not None:
                    kwargs[field] = value


            obj = ActivityModel(**kwargs)
            db.add(obj)
        else:
            obj.name = name
            if hasattr(obj, "description"):
                obj.description = description
            if hasattr(obj, "is_custom") and is_custom is not None:
                obj.is_custom = is_custom
            if hasattr(obj, "date_added") and date_added is not None:
                obj.date_added = date_added


    db.flush()


def seed_budget_templates(db: Session, budget_templates_csv: str):
    BudgetTemplate = _model(["BudgetTemplate"])

    rows = _read_csv_rows(budget_templates_csv)

    for r in rows:
        bt_id = _as_uuid_str(r.get("id"))
        name = _as_str_or_none(r.get("name"))
        description = _as_str_or_none(r.get("description"))
        template_type = _as_str_or_none(r.get("template_type"))
        fields_config_raw = _as_str_or_none(r.get("fields_config"))
        created_at = _as_dt_or_none(r.get("created_at"))
        updated_at = _as_dt_or_none(r.get("updated_at"))

        if not bt_id or not name:
            continue

        fields_config = None
        if fields_config_raw:
            try:
                fields_config = json.loads(fields_config_raw)
            except Exception:
                # If it's already a dict-like string but not valid JSON, store raw
                fields_config = fields_config_raw

        obj = db.query(BudgetTemplate).filter(BudgetTemplate.id == bt_id).first()
        if not obj:
            kwargs = dict(
                id=bt_id,
                name=name,
                description=description,
                template_type=template_type,
                fields_config=fields_config,
            )

            for field, value in [
                ("created_at", created_at),
                ("updated_at", updated_at),
            ]:
                if hasattr(BudgetTemplate, field) and value is not None:
                    kwargs[field] = value

            db.add(BudgetTemplate(**kwargs))
        else:
            obj.name = name
            if hasattr(obj, "description"):
                obj.description = description
            if hasattr(obj, "template_type"):
                obj.template_type = template_type
            if hasattr(obj, "fields_config"):
                obj.fields_config = fields_config
            if hasattr(obj, "created_at") and created_at is not None:
                obj.created_at = created_at
            if hasattr(obj, "updated_at") and updated_at is not None:
                obj.updated_at = updated_at

    db.flush()


def run_seed(db: Session):
    permissions_csv = os.getenv("SEED_PERMISSIONS_CSV", _default_seed_path("permissions.csv"))
    role_permissions_csv = os.getenv("SEED_ROLE_PERMISSIONS_CSV", _default_seed_path("role_permissions.csv"))
    activities_csv = os.getenv("SEED_ACTIVITIES_CSV", _default_seed_path("activities.csv"))
    budget_templates_csv = os.getenv("SEED_BUDGET_TEMPLATES_CSV", _default_seed_path("budget_templates.csv"))

    print("Seeding from:")
    print(" - permissions:", permissions_csv)
    print(" - role_permissions:", role_permissions_csv)
    print(" - activities:", activities_csv)
    print(" - budget_templates:", budget_templates_csv)

    file_id_to_perm = seed_permissions(db, permissions_csv)
    seed_role_permissions(db, role_permissions_csv, file_id_to_perm)
    seed_activities(db, activities_csv)
    seed_budget_templates(db, budget_templates_csv)

    db.commit()
    print("✅ Seed completed.")


if __name__ == "__main__":
    db = SessionLocal()
    try:
        run_seed(db)
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()

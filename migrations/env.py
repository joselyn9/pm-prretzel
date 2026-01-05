# migrations/env.py
from __future__ import annotations

import os
from logging.config import fileConfig
from typing import cast

from alembic import context
from alembic.config import Config
from sqlalchemy import engine_from_config, pool

from app.database import Base, engine  # your SQLAlchemy Base + Engine
from app import models  # noqa: F401  (ensures models are imported/registered)

# ---- Alembic config ----
config = cast(Config, context.config)

# Logging
if config.config_file_name is not None:
    fileConfig(config.config_file_name)

# Target metadata from your models
target_metadata = Base.metadata


def _normalize_db_url(url: str) -> str:
    """
    Railway (and some providers) sometimes provide postgres:// URLs.
    SQLAlchemy expects postgresql:// (or postgresql+psycopg2://).
    """
    if url.startswith("postgres://"):
        return "postgresql://" + url[len("postgres://") :]
    return url


def get_url() -> str:
    """
    Prefer DATABASE_URL from the environment (Railway-friendly),
    otherwise fall back to alembic.ini, otherwise fall back to app engine url.
    """
    env_url = os.getenv("DATABASE_URL")
    if env_url:
        return _normalize_db_url(env_url)

    ini_url = config.get_main_option("sqlalchemy.url")
    if ini_url:
        return _normalize_db_url(ini_url)

    return _normalize_db_url(str(engine.url))


def run_migrations_offline() -> None:
    url = get_url()

    context.configure(  # type: ignore[attr-defined]
        url=url,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
        compare_type=True,
    )

    with context.begin_transaction():  # type: ignore[attr-defined]
        context.run_migrations()  # type: ignore[attr-defined]


def run_migrations_online() -> None:
    """
    Online migrations: build an Engine from the resolved URL so we can
    target Railway by setting DATABASE_URL.
    """
    url = get_url()

    configuration = config.get_section(config.config_ini_section) or {}
    configuration = dict(configuration)
    configuration["sqlalchemy.url"] = url

    connectable = engine_from_config(
        configuration,
        prefix="sqlalchemy.",
        poolclass=pool.NullPool,
        future=True,
    )

    with connectable.connect() as connection:  # type: ignore[call-arg]
        context.configure(  # type: ignore[attr-defined]
            connection=connection,
            target_metadata=target_metadata,
            compare_type=True,
        )

        with context.begin_transaction():  # type: ignore[attr-defined]
            context.run_migrations()  # type: ignore[attr-defined]


if context.is_offline_mode():  # type: ignore[attr-defined]
    run_migrations_offline()
else:
    run_migrations_online()

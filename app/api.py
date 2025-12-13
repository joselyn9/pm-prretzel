# app/api.py
# Compatibility entrypoint.
# This makes `uvicorn app.api:app` run the SAME app as `uvicorn app.main:app`.

from main import app  # noqa: F401

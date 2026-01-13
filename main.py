# app/main.py
import os
from pathlib import Path
from fastapi import FastAPI, Depends, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from dotenv import load_dotenv
from fastapi.routing import APIRoute


from app.activity_schedules_routes import router as activity_schedules_router
from app.auth_routes import router as auth_router
from app.assistant_routes import router as assistant_router
from app.global_assistant_routes import router as global_assistant_router
from app.budgeting_routes import router as budgeting_router
from app.calendar_routes import router as calendar_router
from app.activity_routes import router as activity_router
from app.projects_routes import router as projects_router
from app.project_documents_routes import router as project_documents_router
from app.project_files_routes import router as project_files_router
from app.project_messaging_routes import router as project_messaging_router


from app.weather_routes import router as weather_router
from app.zoning_routes import router as zoning_router
from app.project_intake_routes import router as project_intake_router
from app.dashboard_routes import router as dashboard_router
from app.notifications_routes import router as notifications_router

# ---- NEW routers (pulled out of main) ----
from app.iam_routes import router as iam_router
from app.chat_routes import router as chat_router

load_dotenv()

app = FastAPI(title="Project Pretzel API")

GOOGLE_CLIENT_ID = os.getenv("GOOGLE_CLIENT_ID")
print("Pretzel GOOGLE_CLIENT_ID:", GOOGLE_CLIENT_ID)

# -------------------------------------------------------------------
# CORS (Allow frontend in development, not needed in production monolith)
# -------------------------------------------------------------------
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        # Local development
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        
        # Railway Dev environment (when you create it)
        "https://project-pretzel-dev.up.railway.app",
        
        # Railway Production environment
        "https://project-pretzel-production.up.railway.app",
        
        # Vercel deployments (if using)
        "https://*.vercel.app", 
        "https://project-pretzel.vercel.app",  
        "https://project-pretzel-*.vercel.app",
        "https://project-pretzel-git-3ui-chris-harleys-projects.vercel.app", 
        "https://project-pretzel-1re99bs14-chris-harleys-projects.vercel.app",
    ],
    allow_origin_regex=r"^https://project-pretzel-.*\.vercel\.app$",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
# -------------------------------------------------------------------
# ROUTER WIRING
# -------------------------------------------------------------------

# Auth router (/api/auth/...)
app.include_router(auth_router, prefix="/api", tags=["auth"])

# IAM (/api/users/me, /api/permissions, /api/roles)
app.include_router(iam_router)

# Chat (/api/chat, /api/chat/stream)
app.include_router(chat_router)

# Project Intake API
app.include_router(project_intake_router, prefix="/api", tags=["project-intake"])

# Weather + Zoning
app.include_router(weather_router, prefix="/api", tags=["weather"])
app.include_router(zoning_router, prefix="/api", tags=["zoning"])

# Projects + docs/files
app.include_router(projects_router, prefix="/api", tags=["projects"])
app.include_router(project_documents_router, prefix="/api", tags=["project-documents"])
app.include_router(project_files_router, prefix="/api", tags=["project-files"])

# Activities
app.include_router(activity_router, prefix="/api", tags=["activities"])
app.include_router(activity_schedules_router, prefix="/api", tags=["activity-schedules"])
app.include_router(project_messaging_router, prefix="/api", tags=["project-messages"])

# Dashboard
app.include_router(dashboard_router, prefix="/api/dashboard", tags=["dashboard"])

# Budgeting
app.include_router(budgeting_router, prefix="/api/budgeting", tags=["budgeting"])

# Calendar
app.include_router(calendar_router, prefix="/api/calendar", tags=["calendar"])

# Notifications
app.include_router(notifications_router, prefix="/api", tags=["notifications"])

# Agents
app.include_router(assistant_router)  # keep as-is if it defines its own prefix
app.include_router(global_assistant_router, prefix="/assistant")

# -------------------------------------------------------------------
# BASIC HEALTHCHECK
# -------------------------------------------------------------------
@app.get("/api/health")
def health():
    return {"status": "ok", "message": "Project Pretzel API running"}

@app.get("/__routes")
def list_routes():
    out = []
    for r in app.routes:
        if isinstance(r, APIRoute):
            out.append({
                "path": r.path,
                "methods": sorted(list(r.methods or [])),
                "name": r.name,
            })
    return sorted(out, key=lambda x: x["path"])

# -------------------------------------------------------------------
# SERVE FRONTEND (NEXT.JS STATIC BUILD)
# -------------------------------------------------------------------

# Path to frontend build
frontend_build = Path(__file__).parent.parent / "frontend" / "out"

if frontend_build.exists():
    print(f"✓ Serving frontend from {frontend_build}")
    
    # Mount static assets (CSS, JS, images)
    app.mount("/_next", StaticFiles(directory=str(frontend_build / "_next")), name="nextjs-static")
    
    # Catch-all route for Next.js pages (must be last)
    @app.get("/{full_path:path}")
    async def serve_frontend(full_path: str):
        """
        Serve Next.js static pages.
        Falls back to index.html for client-side routing.
        """
        # Try to serve the exact file
        file_path = frontend_build / full_path
        
        # If it's a file, serve it
        if file_path.is_file():
            return FileResponse(file_path)
        
        # Try with .html extension (Next.js static export)
        html_path = frontend_build / f"{full_path}.html"
        if html_path.is_file():
            return FileResponse(html_path)
        
        # Try index.html in that directory
        index_path = frontend_build / full_path / "index.html"
        if index_path.is_file():
            return FileResponse(index_path)
        
        # Fallback to root index.html for client-side routing
        root_index = frontend_build / "index.html"
        if root_index.exists():
            return FileResponse(root_index)
        
        raise HTTPException(status_code=404, detail="Page not found")
else:
    print(f"⚠ Frontend build not found at {frontend_build}")
    print("  Run 'cd frontend && npm run build' to create the build")
    
    # Serve a simple message at root
    @app.get("/")
    def root_no_frontend():
        return {
            "status": "ok",
            "message": "Project Pretzel API running (frontend not built)",
            "api_docs": "/docs"
        }
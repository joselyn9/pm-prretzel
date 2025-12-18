# app/dev_seed.py
from uuid import uuid4

from app.database import SessionLocal
from app import models


def run():
    db = SessionLocal()

    try:
        # 1) Grab any existing user (your dev login)
        user = db.query(models.User).first()
        if not user:
            print("No users found. Create a user first (via your auth/registration flow).")
            return

        print(f"Using user: {user.id} / {getattr(user, 'email', '')}")

        # 2) (Optional) Find a PROJECT_MANAGER role if it exists
        pm_role = (
            db.query(models.ProjectRole)
            .filter(models.ProjectRole.key == "PROJECT_MANAGER")
            .first()
        )

        if pm_role:
            print(f"Found role PROJECT_MANAGER with id={pm_role.id}")
        else:
            print("No PROJECT_MANAGER role found. Membership will have no project_role_id.")

        # 3) Create a dev project (projects.id is UUID in your schema)
        project = models.Project(
            id=uuid4(),
            name="Dev Sandbox Project",
            description="Temporary project for testing Pretzel Assistant.",
            status="ACTIVE",   # adjust if your status field uses enum/different values
        )
        db.add(project)
        db.flush()  # get created_at + ensure project.id is persisted
        print(f"Created project: {project.id} / {project.name}")

        # 4) Create membership for the user
        #    NOTE: we DO NOT set `id` here, since project_members.id is INTEGER autoincrement
        membership = models.ProjectMember(
            project_id=project.id,
            user_id=user.id,
            role_id=pm_role.id if pm_role else None,
        )
        db.add(membership)

        db.commit()
        print("Dev project + membership created successfully.")
        print(f"Use this project_id in your API calls: {project.id}")

    except Exception as e:
        db.rollback()
        print("Error seeding dev data:", e)
    finally:
        db.close()


if __name__ == "__main__":
    run()

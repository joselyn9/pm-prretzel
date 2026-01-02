from app.database import Base, engine

print("Creating tables...")
Base.metadata.create_all(bind=engine)
print("Done!")

# Verify
from sqlalchemy import inspect
inspector = inspect(engine)
tables = inspector.get_table_names()
print(f"\nTables in database: {len(tables)}")
for table in tables:
    print(f"  - {table}")

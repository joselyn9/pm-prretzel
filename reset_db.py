from app.database import Base, engine

print("Dropping all tables...")
Base.metadata.drop_all(bind=engine)
print("Dropped!")

print("Creating all tables...")
Base.metadata.create_all(bind=engine)
print("Created!")

# Verify
from sqlalchemy import inspect
inspector = inspect(engine)
tables = inspector.get_table_names()
print(f'\nTables in database: {len(tables)}')
for table in tables:
    print(f'  - {table}')

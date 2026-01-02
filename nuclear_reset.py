from sqlalchemy import create_engine, text
import os

DATABASE_URL = os.getenv('DATABASE_URL')
engine = create_engine(DATABASE_URL)

print('Dropping all tables and constraints...')

with engine.connect() as conn:
    # Drop everything in public schema
    conn.execute(text('DROP SCHEMA public CASCADE'))
    conn.execute(text('CREATE SCHEMA public'))
    conn.execute(text('GRANT ALL ON SCHEMA public TO postgres'))
    conn.execute(text('GRANT ALL ON SCHEMA public TO public'))
    conn.commit()
    print('Dropped all!')

print('Creating fresh tables...')
from app.database import Base, engine
Base.metadata.create_all(bind=engine)

# Verify
from sqlalchemy import inspect
inspector = inspect(engine)
tables = inspector.get_table_names()
print(f'\nTables created: {len(tables)}')
for table in sorted(tables):
    print(f'  - {table}')

"""Serialize startup schema changes within this service's own database."""
from contextlib import contextmanager
import os
from time import monotonic, sleep

from django.core.management import call_command
from django.db import connection, OperationalError


@contextmanager
def migration_lock():
    locked = False
    if connection.vendor == "microsoft":
        with connection.cursor() as cursor:
            cursor.execute("""
                DECLARE @result int;
                EXEC @result = sys.sp_getapplock @Resource = %s,
                    @LockMode = 'Exclusive', @LockOwner = 'Session', @LockTimeout = 25000;
                SELECT @result;
            """, ["bassline-schema-migrations"])
            if cursor.fetchone()[0] < 0:
                raise OperationalError("Another instance is migrating this database; retry startup.")
            locked = True
    try:
        yield
    finally:
        if locked:
            with connection.cursor() as cursor:
                cursor.execute("EXEC sys.sp_releaseapplock @Resource = %s, @LockOwner = 'Session';",
                               ["bassline-schema-migrations"])


def wait_for_database(seconds=150, pause=2):
    """Wait here while a paused database resumes.

    The driver wrapper does not retry a login timeout, and exiting leaves the platform to restart the
    container after a growing delay. A last attempt can still run about a minute past the limit, so the
    limit leaves room inside the startup probe's five minutes for that, the migration lock and migrations.
    """
    deadline = monotonic() + seconds
    while True:
        try:
            connection.ensure_connection()
            return
        except OperationalError:
            if monotonic() >= deadline:
                raise
            print("Database not ready yet; trying again.", flush=True)
            sleep(pause)


def initialize():
    wait_for_database()
    with migration_lock():
        call_command("migrate", interactive=False)
        if os.environ.get("IMPORT_SPLIT_DATA"):
            call_command("import_split_data", os.environ["IMPORT_SPLIT_DATA"])

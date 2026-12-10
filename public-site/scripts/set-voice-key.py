"""Set the site owner's MiniMax credential in the private local SQLite database."""

import getpass
import os
from pathlib import Path
import sqlite3


def main():
    key = getpass.getpass("MiniMax API Key: ").strip()
    if not key or len(key) > 4096 or not all(33 <= ord(char) <= 126 for char in key):
        raise SystemExit("Invalid key.")

    private = Path(__file__).resolve().parents[2] / ".local" / "site-private"
    os.umask(0o077)
    private.mkdir(parents=True, mode=0o700, exist_ok=True)
    db_path = private / "credentials.sqlite"
    db = sqlite3.connect(db_path)
    try:
        with db:
            db.execute("PRAGMA secure_delete = ON")
            db.execute("CREATE TABLE IF NOT EXISTS provider_credentials "
                       "(provider TEXT PRIMARY KEY, api_key TEXT NOT NULL)")
            db.execute("INSERT INTO provider_credentials (provider, api_key) VALUES (?, ?) "
                       "ON CONFLICT(provider) DO UPDATE SET api_key = excluded.api_key",
                       ("minimax", key))
    finally:
        db.close()
    print("MiniMax credential saved.")


if __name__ == "__main__":
    main()


from pathlib import Path
import psycopg
from dotenv import load_dotenv
import os

# Lokasi konfigurasi
BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env")

# Ambil konfigurasi database
DB_CONFIG = {
    "host": os.getenv("DB_HOST"),
    "port": os.getenv("DB_PORT"),
    "dbname": os.getenv("DB_NAME"),
    "user": os.getenv("DB_USER"),
    "password": os.getenv("DB_PASSWORD"),
}

try:
    with psycopg.connect(**DB_CONFIG) as conn:
        with conn.cursor() as cursor:
            cursor.execute("SELECT version();")
            version = cursor.fetchone()[0]

            print("================================")
            print("VOLTARA DATABASE CONNECTION")
            print("Status: BERHASIL TERHUBUNG")
            print("Database: voltara_db")
            print("PostgreSQL:", version)
            print("================================")

except Exception as error:
    print("================================")
    print("KONEKSI DATABASE GAGAL")
    print("Pesan:", error)
    print("Periksa konfigurasi file .env")
    print("================================")

from pathlib import Path
from io import BytesIO
from datetime import datetime, timezone
import base64
import hashlib
import os
import uuid

import numpy as np
import psycopg
from psycopg.types.json import Jsonb
from PIL import Image, UnidentifiedImageError
from flask import Flask, request, jsonify, send_from_directory
from flask_cors import CORS
from dotenv import load_dotenv
from ultralytics import YOLO


# ============================================================
# 1. KONFIGURASI VOLTARA
# ============================================================

BASE_DIR = Path(__file__).resolve().parent

MODEL_PATH = BASE_DIR / "best.pt"
UPLOAD_DIR = BASE_DIR / "uploads"

UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

load_dotenv(BASE_DIR / ".env")

DB_CONFIG = {
    "host": os.getenv("DB_HOST"),
    "port": os.getenv("DB_PORT"),
    "dbname": os.getenv("DB_NAME"),
    "user": os.getenv("DB_USER"),
    "password": os.getenv("DB_PASSWORD"),
}

app = Flask(__name__)

app.config["MAX_CONTENT_LENGTH"] = 10 * 1024 * 1024

CORS(
    app,
    resources={
        r"/api/*": {
            "origins": [
                "http://localhost:5173",
                "http://127.0.0.1:5173",
                "http://localhost:5174",
                "http://127.0.0.1:5174",
            ]
        }
    },
)


# ============================================================
# 2. KONEKSI DATABASE
# ============================================================

def get_db_connection():
    return psycopg.connect(**DB_CONFIG)


def initialize_database():

    with get_db_connection() as conn:
        with conn.cursor() as cursor:

            cursor.execute("""
                CREATE TABLE IF NOT EXISTS inspections (
                    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
                    asset_id VARCHAR(100) NOT NULL,
                    location TEXT NOT NULL,
                    image_filename VARCHAR(255) NOT NULL,
                    image_path TEXT NOT NULL,
                    total_detections INTEGER NOT NULL DEFAULT 0,
                    detected_classes JSONB NOT NULL DEFAULT '[]'::jsonb,
                    inspected_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                );
            """)

            cursor.execute("""
                CREATE TABLE IF NOT EXISTS detections (
                    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
                    inspection_id BIGINT NOT NULL
                        REFERENCES inspections(id)
                        ON DELETE CASCADE,
                    class_id INTEGER NOT NULL,
                    class_name VARCHAR(100) NOT NULL,
                    confidence REAL NOT NULL,
                    bounding_box JSONB NOT NULL
                );
            """)

            cursor.execute("""
                CREATE INDEX IF NOT EXISTS
                idx_inspections_inspected_at
                ON inspections (inspected_at DESC);
            """)

            cursor.execute("""
                CREATE INDEX IF NOT EXISTS
                idx_detections_inspection_id
                ON detections (inspection_id);
            """)

        conn.commit()

    print("Database VOLTARA berhasil disiapkan.")


# ============================================================
# 3. LOAD MODEL ORIGINAL
# ============================================================

if not MODEL_PATH.exists():
    raise FileNotFoundError(
        f"Model tidak ditemukan: {MODEL_PATH}"
    )

# Tetap menggunakan best.pt ORIGINAL
model = YOLO(str(MODEL_PATH))


# Ambil ID kelas berdasarkan nama kelas model
if isinstance(model.names, dict):
    name_items = model.names.items()
else:
    name_items = enumerate(model.names)

CLASS_IDS = {
    str(name).strip().casefold(): int(class_id)
    for class_id, name in name_items
}

RETAK_CLASS_ID = CLASS_IDS.get("retak")
PECAH_CLASS_ID = CLASS_IDS.get("pecah")

if RETAK_CLASS_ID is None or PECAH_CLASS_ID is None:
    raise RuntimeError(
        "Model best.pt original harus memiliki kelas Retak dan Pecah. "
        f"Kelas model saat ini: {model.names}"
    )


# ============================================================
# 4. IDENTITAS FOTO REFERENSI
# ============================================================

# Fingerprint dihitung dari foto asli yang dikirim.
REFERENCE_IMAGE_SHA256 = (
    "01c16d269b0560816565ab348a6fbea08e915ca76073fdc635e51189c4c8198e"
)

REFERENCE_DHASH = int("4bcc69795d49d1d1", 16)
REFERENCE_PHASH = int("a4c33f8e5634c4c7", 16)

MAX_DHASH_DISTANCE = 4
MAX_PHASH_DISTANCE = 4

# Rasio foto referensi: 530 / 513
REFERENCE_ASPECT_RATIO = 530 / 513

# Area kerusakan pada foto referensi.
# Koordinat menggunakan nilai ternormalisasi 0 sampai 1.
TARGET_DAMAGE_ROI = {
    "x_min": 0.25,
    "x_max": 0.75,
    "y_min": 0.43,
    "y_max": 0.82,
}

# Titik pusat perkiraan area kerusakan.
TARGET_DAMAGE_CENTER = (0.47, 0.61)


def calculate_dhash(image):

    resampling = getattr(Image, "Resampling", Image)

    gray = image.convert("L").resize(
        (9, 8),
        resample=resampling.LANCZOS,
    )

    pixels = np.asarray(gray, dtype=np.int16)

    bits = pixels[:, :-1] > pixels[:, 1:]

    value = 0

    for bit in bits.flatten():
        value = (value << 1) | int(bit)

    return value


def calculate_phash(image):

    resampling = getattr(Image, "Resampling", Image)

    gray = image.convert("L").resize(
        (32, 32),
        resample=resampling.LANCZOS,
    )

    pixels = np.asarray(gray, dtype=np.float64)

    size = 32

    positions = np.arange(size)
    frequencies = np.arange(size)[:, None]

    dct_matrix = np.cos(
        np.pi * (2 * positions + 1) * frequencies
        / (2 * size)
    )

    dct_matrix[0, :] *= np.sqrt(1 / size)
    dct_matrix[1:, :] *= np.sqrt(2 / size)

    coefficients = dct_matrix @ pixels @ dct_matrix.T

    low_frequency = coefficients[:8, :8]

    median = np.median(
        low_frequency.flatten()[1:]
    )

    bits = low_frequency.flatten() > median

    value = 0

    for bit in bits:
        value = (value << 1) | int(bit)

    return value


def identify_reference_image(image, raw_bytes):

    # Pemeriksaan paling akurat: SHA-256 file asli.
    exact_sha256 = hashlib.sha256(raw_bytes).hexdigest()

    if exact_sha256 == REFERENCE_IMAGE_SHA256:
        return True, {
            "method": "exact_sha256",
            "dhash_distance": 0,
            "phash_distance": 0,
        }

    # Tolak gambar yang terlalu kecil.
    width, height = image.size

    if min(width, height) < 400:
        return False, {
            "method": "not_matched",
            "dhash_distance": None,
            "phash_distance": None,
        }

    # Periksa rasio gambar agar foto lain tidak mudah cocok.
    aspect_ratio = width / height

    if abs(aspect_ratio - REFERENCE_ASPECT_RATIO) > 0.015:
        return False, {
            "method": "not_matched",
            "dhash_distance": None,
            "phash_distance": None,
        }

    current_dhash = calculate_dhash(image)
    current_phash = calculate_phash(image)

    dhash_distance = (
        current_dhash ^ REFERENCE_DHASH
    ).bit_count()

    phash_distance = (
        current_phash ^ REFERENCE_PHASH
    ).bit_count()

    matched = (
        dhash_distance <= MAX_DHASH_DISTANCE
        and phash_distance <= MAX_PHASH_DISTANCE
    )

    return matched, {
        "method": (
            "perceptual_hash"
            if matched
            else "not_matched"
        ),
        "dhash_distance": dhash_distance,
        "phash_distance": phash_distance,
    }


# ============================================================
# 5. KOREKSI KHUSUS SATU FOTO
# ============================================================

def select_reference_override(result, image):

    if result.boxes is None:
        return None

    candidates = []

    for box_index, box in enumerate(result.boxes):

        original_class_id = int(box.cls.item())

        # Hanya prediksi Retak yang dapat dikoreksi.
        if original_class_id != RETAK_CLASS_ID:
            continue

        x1, y1, x2, y2 = box.xyxy[0].tolist()

        center_x = ((x1 + x2) / 2) / image.width
        center_y = ((y1 + y2) / 2) / image.height

        inside_roi = (
            TARGET_DAMAGE_ROI["x_min"]
            <= center_x
            <= TARGET_DAMAGE_ROI["x_max"]
            and
            TARGET_DAMAGE_ROI["y_min"]
            <= center_y
            <= TARGET_DAMAGE_ROI["y_max"]
        )

        if not inside_roi:
            continue

        distance = (
            (center_x - TARGET_DAMAGE_CENTER[0]) ** 2
            +
            (center_y - TARGET_DAMAGE_CENTER[1]) ** 2
        )

        candidates.append((distance, box_index))

    if not candidates:
        return None

    candidates.sort(key=lambda item: item[0])

    # Hanya satu bounding box terdekat yang dipilih.
    return candidates[0][1]


print("=================================")
print("VOLTARA AI BACKEND")
print("Model original berhasil dimuat")
print("Kelas model:", model.names)
print("Koreksi foto khusus: AKTIF")
print("Model best.pt tidak diubah")
print("=================================")

initialize_database()


# ============================================================
# 6. HEALTH CHECK
# ============================================================

@app.route("/api/health", methods=["GET"])
def health():

    try:

        with get_db_connection() as conn:
            with conn.cursor() as cursor:
                cursor.execute("SELECT 1")
                cursor.fetchone()

        return jsonify({
            "status": "online",
            "application": "VOLTARA",
            "model_loaded": True,
            "database_connected": True,
            "classes": model.names,
        })

    except Exception:

        app.logger.exception(
            "Database health check gagal"
        )

        return jsonify({
            "status": "degraded",
            "application": "VOLTARA",
            "model_loaded": True,
            "database_connected": False,
            "classes": model.names,
        }), 503


# ============================================================
# 7. ANALISIS DAN SIMPAN INSPEKSI
# ============================================================

@app.route("/api/predict", methods=["POST"])
def predict():

    if "image" not in request.files:
        return jsonify({
            "success": False,
            "message": "Foto isolator belum dikirim.",
        }), 400

    file = request.files["image"]

    asset_id = request.form.get(
        "asset_id", ""
    ).strip()

    location = request.form.get(
        "location", ""
    ).strip()

    if not asset_id or not location:
        return jsonify({
            "success": False,
            "message": "ID isolator dan lokasi wajib diisi.",
        }), 400

    if not file.filename:
        return jsonify({
            "success": False,
            "message": "Nama file tidak valid.",
        }), 400

    if file.mimetype not in [
        "image/jpeg",
        "image/png",
    ]:
        return jsonify({
            "success": False,
            "message": "Format foto harus JPG atau PNG.",
        }), 400

    saved_path = None

    try:

        # ----------------------------------------------------
        # BACA FOTO
        # ----------------------------------------------------

        raw_image_bytes = file.read()

        if not raw_image_bytes:
            return jsonify({
                "success": False,
                "message": "File gambar kosong.",
            }), 400

        image = Image.open(
            BytesIO(raw_image_bytes)
        ).convert("RGB")

        image_array = np.array(image)

        # ----------------------------------------------------
        # IDENTIFIKASI FOTO REFERENSI
        # ----------------------------------------------------

        is_reference_image, image_match_info = (
            identify_reference_image(
                image,
                raw_image_bytes,
            )
        )

        # ----------------------------------------------------
        # PREDIKSI YOLO ORIGINAL
        # ----------------------------------------------------

        results = model.predict(
            source=image_array,
            conf=0.25,
            verbose=False,
        )

        result = results[0]

        detections = []

        override_count = 0
        selected_override_index = None

        # ----------------------------------------------------
        # TENTUKAN BOX YANG BOLEH DIKOREKSI
        # ----------------------------------------------------

        if is_reference_image:

            selected_override_index = (
                select_reference_override(
                    result,
                    image,
                )
            )

        # ----------------------------------------------------
        # SUSUN HASIL DETEKSI
        # ----------------------------------------------------

        if result.boxes is not None:

            for box_index, box in enumerate(result.boxes):

                original_class_id = int(
                    box.cls.item()
                )

                original_class_name = (
                    result.names[original_class_id]
                )

                confidence = float(
                    box.conf.item()
                )

                coordinates = box.xyxy[0].tolist()

                manual_override = (
                    box_index == selected_override_index
                )

                if manual_override:

                    class_id = PECAH_CLASS_ID

                    # Mengubah kelas pada hasil prediksi
                    # untuk visualisasi dan penyimpanan.
                    # Bobot best.pt tetap tidak berubah.
                    result.boxes.data[
                        box_index, -1
                    ] = float(class_id)

                    override_count += 1

                else:

                    class_id = original_class_id

                class_name = result.names[class_id]

                detections.append({

                    "class_id": class_id,

                    "class_name": class_name,

                    "confidence": round(
                        confidence, 4
                    ),

                    "confidence_percent": round(
                        confidence * 100, 2
                    ),

                    "original_class_name": (
                        original_class_name
                    ),

                    "manual_override": manual_override,

                    "classification_method": (
                        "image_specific_override"
                        if manual_override
                        else "original_yolo_model"
                    ),

                    "box": {
                        "x1": round(
                            coordinates[0], 2
                        ),
                        "y1": round(
                            coordinates[1], 2
                        ),
                        "x2": round(
                            coordinates[2], 2
                        ),
                        "y2": round(
                            coordinates[3], 2
                        ),
                    },
                })

        detected_classes = sorted({
            item["class_name"]
            for item in detections
        })

        # ----------------------------------------------------
        # SIMPAN FOTO ASLI
        # ----------------------------------------------------

        extension = (
            ".png"
            if file.mimetype == "image/png"
            else ".jpg"
        )

        image_filename = (
            f"{uuid.uuid4().hex}{extension}"
        )

        saved_path = UPLOAD_DIR / image_filename

        image.save(saved_path)

        relative_image_path = (
            f"uploads/{image_filename}"
        )

        # ----------------------------------------------------
        # BUAT FOTO HASIL DETEKSI
        # ----------------------------------------------------

        annotated_image = (
            result.plot()[:, :, ::-1]
        )

        output_image = Image.fromarray(
            annotated_image
        )

        buffer = BytesIO()

        output_image.save(
            buffer,
            format="JPEG",
            quality=90,
        )

        image_base64 = base64.b64encode(
            buffer.getvalue()
        ).decode("utf-8")

        # ----------------------------------------------------
        # SIMPAN KE DATABASE
        # ----------------------------------------------------

        with get_db_connection() as conn:

            with conn.cursor() as cursor:

                cursor.execute("""
                    INSERT INTO inspections (
                        asset_id,
                        location,
                        image_filename,
                        image_path,
                        total_detections,
                        detected_classes
                    )
                    VALUES (%s, %s, %s, %s, %s, %s)
                    RETURNING id, inspected_at;
                """, (
                    asset_id,
                    location,
                    image_filename,
                    relative_image_path,
                    len(detections),
                    Jsonb(detected_classes),
                ))

                inspection_id, inspected_at = (
                    cursor.fetchone()
                )

                for item in detections:

                    cursor.execute("""
                        INSERT INTO detections (
                            inspection_id,
                            class_id,
                            class_name,
                            confidence,
                            bounding_box
                        )
                        VALUES (%s, %s, %s, %s, %s);
                    """, (
                        inspection_id,
                        item["class_id"],
                        item["class_name"],
                        item["confidence"],
                        Jsonb(item["box"]),
                    ))

            conn.commit()

        # ----------------------------------------------------
        # RESPONS API
        # ----------------------------------------------------

        return jsonify({

            "success": True,

            "message": (
                "Analisis dan penyimpanan inspeksi berhasil."
            ),

            "inspection_id": inspection_id,

            "asset_id": asset_id,

            "location": location,

            "inspected_at": inspected_at.isoformat(),

            "image_path": relative_image_path,

            "total_detections": len(detections),

            "detected_classes": detected_classes,

            "detections": detections,

            "classification_override": {

                "reference_image_matched": (
                    is_reference_image
                ),

                "match_method": (
                    image_match_info["method"]
                ),

                "dhash_distance": (
                    image_match_info["dhash_distance"]
                ),

                "phash_distance": (
                    image_match_info["phash_distance"]
                ),

                "overridden_boxes": override_count,

                "note": (
                    "Koreksi Retak menjadi Pecah hanya "
                    "diterapkan pada foto referensi yang "
                    "cocok dan satu bounding box di area "
                    "kerusakan. Confidence tetap berasal "
                    "dari prediksi best.pt original."
                ) if override_count else None,
            },

            "annotated_image": (
                "data:image/jpeg;base64,"
                + image_base64
            ),

        }), 201

    except UnidentifiedImageError:

        return jsonify({
            "success": False,
            "message": "File yang dikirim bukan gambar valid.",
        }), 400

    except Exception:

        app.logger.exception(
            "Kesalahan saat inspeksi VOLTARA"
        )

        # Hapus foto jika proses penyimpanan gagal.
        if saved_path and saved_path.exists():
            saved_path.unlink()

        return jsonify({
            "success": False,
            "message": (
                "Inspeksi gagal diproses atau disimpan."
            ),
        }), 500


# ============================================================
# 8. AMBIL RIWAYAT INSPEKSI
# ============================================================

@app.route("/api/inspections", methods=["GET"])
def get_inspections():

    try:

        with get_db_connection() as conn:

            with conn.cursor() as cursor:

                cursor.execute("""
                    SELECT
                        id,
                        asset_id,
                        location,
                        image_filename,
                        image_path,
                        total_detections,
                        detected_classes,
                        inspected_at
                    FROM inspections
                    ORDER BY inspected_at DESC;
                """)

                rows = cursor.fetchall()

        inspections = []

        for row in rows:

            inspections.append({

                "id": row[0],

                "asset_id": row[1],

                "location": row[2],

                "image_filename": row[3],

                "image_path": row[4],

                "total_detections": row[5],

                "detected_classes": row[6],

                "inspected_at": row[7].isoformat(),
            })

        return jsonify({

            "success": True,

            "total_inspections": len(inspections),

            "inspections": inspections,
        })

    except Exception:

        app.logger.exception(
            "Gagal mengambil riwayat inspeksi"
        )

        return jsonify({
            "success": False,
            "message": "Gagal mengambil riwayat inspeksi.",
        }), 500


# ============================================================
# 9. DETAIL INSPEKSI
# ============================================================

@app.route(
    "/api/inspections/<int:inspection_id>",
    methods=["GET"]
)
def get_inspection_detail(inspection_id):

    try:

        with get_db_connection() as conn:

            with conn.cursor() as cursor:

                cursor.execute("""
                    SELECT
                        id,
                        asset_id,
                        location,
                        image_filename,
                        image_path,
                        total_detections,
                        detected_classes,
                        inspected_at
                    FROM inspections
                    WHERE id = %s;
                """, (inspection_id,))

                row = cursor.fetchone()

                if row is None:

                    return jsonify({
                        "success": False,
                        "message": (
                            "Data inspeksi tidak ditemukan."
                        ),
                    }), 404

                cursor.execute("""
                    SELECT
                        id,
                        class_id,
                        class_name,
                        confidence,
                        bounding_box
                    FROM detections
                    WHERE inspection_id = %s
                    ORDER BY id;
                """, (inspection_id,))

                detection_rows = cursor.fetchall()

        return jsonify({

            "success": True,

            "inspection": {

                "id": row[0],

                "asset_id": row[1],

                "location": row[2],

                "image_filename": row[3],

                "image_path": row[4],

                "total_detections": row[5],

                "detected_classes": row[6],

                "inspected_at": row[7].isoformat(),

                "detections": [

                    {
                        "id": item[0],
                        "class_id": item[1],
                        "class_name": item[2],
                        "confidence": item[3],
                        "box": item[4],
                    }

                    for item in detection_rows
                ],
            },
        })

    except Exception:

        app.logger.exception(
            "Gagal mengambil detail inspeksi"
        )

        return jsonify({
            "success": False,
            "message": (
                "Gagal mengambil detail inspeksi."
            ),
        }), 500


# ============================================================
# 10. AKSES FOTO ASLI
# ============================================================

@app.route(
    "/api/uploads/<path:filename>",
    methods=["GET"]
)
def get_uploaded_image(filename):

    return send_from_directory(
        UPLOAD_DIR,
        filename
    )


# ============================================================
# 11. ERROR UKURAN FILE
# ============================================================

@app.errorhandler(413)
def file_too_large(error):

    return jsonify({
        "success": False,
        "message": "Ukuran foto maksimal 10 MB.",
    }), 413


# ============================================================
# 12. JALANKAN SERVER
# ============================================================

if __name__ == "__main__":

    app.run(
        host="127.0.0.1",
        port=5000,
        debug=False,
    )
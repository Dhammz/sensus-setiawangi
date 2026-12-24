"""
Skrip Migrasi data_penduduk.csv -> 7 Sheet Modular Google Sheets
Desa Setiawangi

Menghasilkan 7 file CSV di folder backend/sheets_export/:
1. Data_Petugas.csv
2. Data_Rumah.csv
3. Data_KK.csv
4. Data_Penduduk.csv
5. Data_Anggota_KK.csv
6. Data_Penugasan.csv
7. Riwayat_Update.csv

Catatan:
- Tidak mengubah atau menghapus data_penduduk.csv asli.
- Tidak mengarang koordinat Lat/Lng (dibiarkan kosong dengan status 'Belum Dipetakan').
"""

import csv
import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
INPUT_CSV = BASE_DIR / "data_penduduk.csv"
OUTPUT_DIR = Path(__file__).resolve().parent / "sheets_export"


def normalisasi_dusun(val: str) -> str:
    raw = (val or "").strip()
    if not raw or raw == "-":
        return "Belum Tercatat"
    return " ".join(w.capitalize() for w in raw.split())


def normalisasi_jk(val: str) -> str:
    s = (val or "").strip().upper()
    if s in ("LAKI-LAKI", "L"):
        return "LAKI-LAKI"
    if s in ("PEREMPUAN", "P"):
        return "PEREMPUAN"
    return s or "-"


def normalisasi_hubungan(val: str) -> str:
    raw = (val or "").strip()
    if not raw:
        return "-"
    low = raw.lower()
    if "kepala" in low:
        return "Kepala Keluarga"
    if low in ("isteri", "istri"):
        return "Istri"
    if low == "anak":
        return "Anak"
    return " ".join(w.capitalize() for w in raw.split())


def write_csv(path: Path, headers: list, rows: list):
    with open(path, "w", newline="", encoding="utf-8-sig") as f:
        writer = csv.writer(f)
        writer.writerow(headers)
        writer.writerows(rows)


def main():
    if not INPUT_CSV.exists():
        raise FileNotFoundError(f"File sumber tidak ditemukan: {INPUT_CSV}")

    os.makedirs(OUTPUT_DIR, exist_ok=True)

    with open(INPUT_CSV, "r", encoding="utf-8-sig") as f:
        reader = csv.DictReader(f)
        source_rows = list(reader)

    rumah_rows = []
    kk_rows = []
    penduduk_rows = []
    anggota_rows = []

    kk_map = {}  # no_kk -> { id_kk, id_rumah, nama_kk, members }
    rumah_counter = 0
    kk_counter = 0
    penduduk_counter = 0

    for row in source_rows:
        penduduk_counter += 1
        id_penduduk = f"P-{penduduk_counter:05d}"

        nik = (row.get("NIK") or "").strip()
        nama = (row.get("NAMA_LENGKAP") or "").strip()
        jk = normalisasi_jk(row.get("JENIS_KELAMIN"))
        status_kawin = (row.get("STATUS_PERKAWINAN") or "").strip()
        tempat_lahir = (row.get("TEMPAT_LAHIR") or "").strip()
        tgl_lahir = (row.get("TANGGAL_LAHIR") or "").strip()
        agama = (row.get("AGAMA") or "").strip()
        pendidikan = (row.get("PENDIDIKAN") or "").strip()
        pekerjaan = (row.get("PEKERJAAN") or "").strip()
        hubungan = normalisasi_hubungan(row.get("KEDUDUKAN_KELUARGA"))
        dusun = normalisasi_dusun(row.get("JALAN"))
        rt = (row.get("RT") or "").strip().zfill(3) if (row.get("RT") or "").strip().isdigit() else (row.get("RT") or "").strip()
        rw = (row.get("RW") or "").strip().zfill(3) if (row.get("RW") or "").strip().isdigit() else (row.get("RW") or "").strip()
        no_kk = (row.get("NO_KK") or "").strip()

        penduduk_rows.append([
            id_penduduk,
            nik,
            nama,
            jk,
            status_kawin,
            tempat_lahir,
            tgl_lahir,
            agama,
            pendidikan,
            pekerjaan,
            hubungan,
            "YA",
        ])

        if not no_kk:
            no_kk = f"TANPA-KK-{penduduk_counter:05d}"

        if no_kk not in kk_map:
            rumah_counter += 1
            kk_counter += 1
            id_rumah = f"RMH-{rumah_counter:04d}"
            id_kk = f"KK-{kk_counter:04d}"

            kk_map[no_kk] = {
                "id_kk": id_kk,
                "id_rumah": id_rumah,
                "no_kk": no_kk,
                "nama_kk": nama,
                "found_kepala": (hubungan == "Kepala Keluarga"),
                "dusun": dusun,
                "rt": rt,
                "rw": rw,
            }

            rumah_rows.append([
                id_rumah,
                dusun,
                dusun,
                rt,
                rw,
                "",  # Lat kosong (belum dipetakan)
                "",  # Lng kosong (belum dipetakan)
                "Belum Dipetakan",
                "",  # Foto_ID
                "",  # Foto_URL
                "TIDAK",  # Foto_Disetujui
                "YA",  # Status_Publikasi
            ])
        else:
            if not kk_map[no_kk]["found_kepala"] and hubungan == "Kepala Keluarga":
                kk_map[no_kk]["nama_kk"] = nama
                kk_map[no_kk]["found_kepala"] = True

        anggota_rows.append([
            kk_map[no_kk]["id_kk"],
            id_penduduk,
            hubungan,
        ])

    for info in kk_map.values():
        kk_rows.append([
            info["id_kk"],
            info["no_kk"],
            info["id_rumah"],
            info["nama_kk"],
            "YA",
        ])

    write_csv(
        OUTPUT_DIR / "Data_Rumah.csv",
        ["ID_Rumah", "Alamat", "Dusun", "RT", "RW", "Lat", "Lng", "Status_Pemetaan", "Foto_ID", "Foto_URL", "Foto_Disetujui", "Status_Publikasi"],
        rumah_rows,
    )
    write_csv(
        OUTPUT_DIR / "Data_KK.csv",
        ["ID_KK", "No_KK", "ID_Rumah", "Nama_KK", "Status_Publikasi"],
        kk_rows,
    )
    write_csv(
        OUTPUT_DIR / "Data_Penduduk.csv",
        ["ID_Penduduk", "NIK", "Nama_Lengkap", "Jenis_Kelamin", "Status_Perkawinan", "Tempat_Lahir", "Tanggal_Lahir", "Agama", "Pendidikan", "Pekerjaan", "Kedudukan_Keluarga", "Status_Publikasi"],
        penduduk_rows,
    )
    write_csv(
        OUTPUT_DIR / "Data_Anggota_KK.csv",
        ["ID_KK", "ID_Penduduk", "Hubungan_Keluarga"],
        anggota_rows,
    )
    write_csv(
        OUTPUT_DIR / "Data_Petugas.csv",
        ["ID_Sensus", "Nama_Petugas", "Status_Aktif", "PIN_Hash", "Role", "Token", "Token_Expired"],
        [],
    )
    write_csv(
        OUTPUT_DIR / "Data_Penugasan.csv",
        ["ID_Sensus", "ID_Rumah", "ID_KK", "Wilayah_RT_RW", "Status"],
        [],
    )
    write_csv(
        OUTPUT_DIR / "Riwayat_Update.csv",
        ["ID_Update", "Waktu", "ID_Sensus", "ID_Rumah", "ID_KK", "ID_Penduduk", "Field_Diubah", "Nilai_Lama", "Nilai_Baru", "Catatan"],
        [],
    )

    print(f"Migrasi selesai ke: {OUTPUT_DIR}")
    print(f"- Data_Rumah.csv      : {len(rumah_rows)} baris")
    print(f"- Data_KK.csv         : {len(kk_rows)} baris")
    print(f"- Data_Penduduk.csv   : {len(penduduk_rows)} baris")
    print(f"- Data_Anggota_KK.csv : {len(anggota_rows)} baris")
    print("- Template kosong     : Data_Petugas.csv, Data_Penugasan.csv, Riwayat_Update.csv")


if __name__ == "__main__":
    main()

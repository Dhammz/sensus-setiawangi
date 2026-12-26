/**
 * Backend Google Apps Script — Sistem Informasi Sensus Desa Setiawangi
 *
 * Struktur 7 Sheet Modular:
 * 1. Data_Petugas    : ID_Sensus, Nama_Petugas, Status_Aktif, PIN_Hash, Role, Token, Token_Expired
 * 2. Data_Rumah      : ID_Rumah, Alamat, Dusun, RT, RW, Lat, Lng, Status_Pemetaan, Foto_ID, Foto_URL, Foto_Disetujui, Status_Publikasi
 * 3. Data_KK         : ID_KK, No_KK, ID_Rumah, Nama_KK, Status_Publikasi
 * 4. Data_Penduduk   : ID_Penduduk, NIK, Nama_Lengkap, Jenis_Kelamin, Status_Perkawinan, Tempat_Lahir, Tanggal_Lahir, Agama, Pendidikan, Pekerjaan, Kedudukan_Keluarga, Status_Publikasi
 * 5. Data_Anggota_KK : ID_KK, ID_Penduduk, Hubungan_Keluarga
 * 6. Data_Penugasan  : ID_Sensus, ID_Rumah, ID_KK, Wilayah_RT_RW, Status
 * 7. Riwayat_Update  : ID_Update, Waktu, ID_Sensus, ID_Rumah, ID_KK, ID_Penduduk, Field_Diubah, Nilai_Lama, Nilai_Baru, Catatan
 */

const SHEETS = {
  PETUGAS: 'Data_Petugas',
  RUMAH: 'Data_Rumah',
  KK: 'Data_KK',
  PENDUDUK: 'Data_Penduduk',
  ANGGOTA_KK: 'Data_Anggota_KK',
  PENUGASAN: 'Data_Penugasan',
  RIWAYAT: 'Riwayat_Update'
};

function doGet(e) {
  const params = (e && e.parameter) ? e.parameter : {};
  const action = (params.action || 'public_bundle').toLowerCase();

  try {
    if (action === 'public_bundle') {
      return jsonResponse(getPublicBundle_());
    }
    if (action === 'search_public') {
      const q = (params.q || '').trim();
      return jsonResponse(searchPublic_(q));
    }
    if (action === 'detail_rumah') {
      const idRumah = (params.id_rumah || '').trim();
      return jsonResponse(getDetailRumahPublic_(idRumah));
    }
    if (action === 'foto_rumah') {
      const idRumah = (params.id_rumah || '').trim();
      return jsonResponse(getFotoRumahPublic_(idRumah));
    }
    return jsonResponse({ ok: false, error: 'Action GET tidak dikenali' });
  } catch (err) {
    return jsonResponse({ ok: false, error: err.message });
  }
}

function doPost(e) {
  try {
    const raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    const body = JSON.parse(raw);
    const action = (body.action || '').toLowerCase();

    if (action === 'login_petugas') {
      return jsonResponse(loginPetugas_(body.id_sensus, body.pin));
    }
    if (action === 'register_petugas') {
      return jsonResponse(registerPetugas_(body));
    }
    if (action === 'petugas_bundle') {
      return jsonResponse(getPetugasBundle_(body.token));
    }
    if (action === 'update_rumah_kk' || action === 'update') {
      return jsonResponse(updateDataPetugas_(body));
    }
    if (action === 'admin_bundle') {
      return jsonResponse(getAdminBundle_(body.token));
    }
    if (action === 'admin_upsert_petugas') {
      return jsonResponse(adminUpsertPetugas_(body));
    }
    if (action === 'admin_upsert_penugasan') {
      return jsonResponse(adminUpsertPenugasan_(body));
    }
    if (action === 'admin_update_status_rumah') {
      return jsonResponse(adminUpdateStatusRumah_(body));
    }
    return jsonResponse({ ok: false, error: 'Action POST tidak dikenali' });
  } catch (err) {
    return jsonResponse({ ok: false, error: err.message });
  }
}

function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function getSheetRows_(sheetName) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(sheetName);
  if (!sheet) return [];
  const values = sheet.getDataRange().getValues();
  if (values.length < 2) return [];
  const headers = values[0].map(h => String(h).trim());
  const rows = [];
  for (let i = 1; i < values.length; i++) {
    const row = {};
    let hasValue = false;
    for (let j = 0; j < headers.length; j++) {
      row[headers[j]] = values[i][j];
      if (values[i][j] !== '' && values[i][j] !== null) hasValue = true;
    }
    row._rowIndex = i + 1;
    if (hasValue) rows.push(row);
  }
  return rows;
}

function isPublikDisetujui_(val) {
  const s = String(val === undefined || val === null ? 'YA' : val).trim().toUpperCase();
  return s !== 'TIDAK' && s !== 'NO' && s !== 'FALSE' && s !== '0';
}

function maskId_(val) {
  const s = String(val || '').trim();
  if (!s) return '-';
  if (s.length <= 6) return '***';
  return s.slice(0, 4) + '********' + s.slice(-4);
}

/**
 * Generalisasi koordinat publik (~100m) bila belum ada persetujuan presisi
 */
function generalisasiKoordinat_(lat, lng, presisiDisetujui) {
  const nLat = parseFloat(lat);
  const nLng = parseFloat(lng);
  if (isNaN(nLat) || isNaN(nLng)) return { lat: '', lng: '' };
  if (presisiDisetujui) return { lat: nLat, lng: nLng };
  return {
    lat: Math.round(nLat * 1000) / 1000,
    lng: Math.round(nLng * 1000) / 1000
  };
}

/**
 * Endpoint Publik: Menggabungkan Data_Rumah + Data_KK + Data_Penduduk + Data_Anggota_KK
 * tanpa membocorkan NIK/No_KK lengkap atau data non-publik.
 */
function getPublicBundle_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  // Fallback kompatibilitas jika masih memakai 1 sheet datar
  if (!ss.getSheetByName(SHEETS.RUMAH) || !ss.getSheetByName(SHEETS.KK)) {
    const firstSheet = ss.getSheets()[0];
    if (!firstSheet) return { ok: true, mode: 'empty', rumah: [], kk: [], penduduk: [] };
    const flat = getSheetRows_(firstSheet.getName());
    return flat.map(r => Object.assign({}, r, {
      NIK: maskId_(r.NIK),
      NO_KK: maskId_(r.NO_KK || r['NO KK']),
      NIK_KK: maskId_(r.NIK_KK)
    }));
  }

  const rumahRows = getSheetRows_(SHEETS.RUMAH);
  const kkRows = getSheetRows_(SHEETS.KK);
  const pendudukRows = getSheetRows_(SHEETS.PENDUDUK);
  const anggotaRows = getSheetRows_(SHEETS.ANGGOTA_KK);

  const pendudukMap = {};
  pendudukRows.forEach(p => {
    pendudukMap[String(p.ID_Penduduk)] = p;
  });

  const rumahList = rumahRows.map(r => {
    const pub = isPublikDisetujui_(r.Status_Publikasi);
    const fotoOk = isPublikDisetujui_(r.Foto_Disetujui) && pub;
    const coords = generalisasiKoordinat_(r.Lat, r.Lng, pub);
    return {
      ID_Rumah: String(r.ID_Rumah),
      Alamat: r.Alamat || '-',
      Dusun: r.Dusun || '-',
      RT: String(r.RT || ''),
      RW: String(r.RW || ''),
      Lat: coords.lat,
      Lng: coords.lng,
      Status_Pemetaan: (coords.lat !== '' && coords.lng !== '') ? 'Terpetakan' : 'Belum Dipetakan',
      Foto: fotoOk ? (r.Foto_URL || '') : '',
      Foto_Disetujui: fotoOk,
      Status_Publikasi: pub
    };
  });

  const kkList = kkRows
    .filter(k => isPublikDisetujui_(k.Status_Publikasi))
    .map(k => ({
      ID_KK: String(k.ID_KK),
      No_KK_Masked: maskId_(k.No_KK),
      ID_Rumah: String(k.ID_Rumah || ''),
      Nama_KK: k.Nama_KK || '-'
    }));

  const pendudukPublik = [];
  anggotaRows.forEach(a => {
    const p = pendudukMap[String(a.ID_Penduduk)];
    if (!p || !isPublikDisetujui_(p.Status_Publikasi)) return;
    pendudukPublik.push({
      ID_Penduduk: String(p.ID_Penduduk),
      ID_KK: String(a.ID_KK),
      Nama_Lengkap: p.Nama_Lengkap || '-',
      NIK_Masked: maskId_(p.NIK),
      Jenis_Kelamin: p.Jenis_Kelamin || '-',
      Hubungan_Keluarga: a.Hubungan_Keluarga || p.Kedudukan_Keluarga || '-'
    });
  });

  return {
    ok: true,
    mode: 'modular',
    rumah: rumahList,
    kk: kkList,
    penduduk: pendudukPublik
  };
}

/**
 * Pencarian Publik Berbasis Relasi:
 * Mendukung Nama, NIK (pencocokan di server, tidak dikembalikan utuh), ID_Penduduk, Nama_KK, ID_Rumah, Alamat/Wilayah
 */
function searchPublic_(query) {
  const q = String(query || '').toLowerCase().trim();
  const bundle = getPublicBundle_();
  if (Array.isArray(bundle)) return { ok: true, mode: 'legacy', results: bundle };

  if (!q) return { ok: true, mode: 'modular', results: bundle.kk.slice(0, 50) };

  const pendudukRaw = getSheetRows_(SHEETS.PENDUDUK);
  const anggotaRaw = getSheetRows_(SHEETS.ANGGOTA_KK);

  const matchedPendudukIds = new Set();
  pendudukRaw.forEach(p => {
    if (!isPublikDisetujui_(p.Status_Publikasi)) return;
    const matchNama = String(p.Nama_Lengkap || '').toLowerCase().includes(q);
    const matchId = String(p.ID_Penduduk || '').toLowerCase().includes(q);
    const matchNik = String(p.NIK || '').trim() === q || (q.length >= 6 && String(p.NIK || '').includes(q));
    if (matchNama || matchId || matchNik) {
      matchedPendudukIds.add(String(p.ID_Penduduk));
    }
  });

  const matchedKKIds = new Set();
  anggotaRaw.forEach(a => {
    if (matchedPendudukIds.has(String(a.ID_Penduduk))) {
      matchedKKIds.add(String(a.ID_KK));
    }
  });

  const rumahById = {};
  bundle.rumah.forEach(r => { rumahById[r.ID_Rumah] = r; });

  const results = bundle.kk.filter(k => {
    const r = rumahById[k.ID_Rumah] || {};
    return matchedKKIds.has(k.ID_KK)
      || k.ID_KK.toLowerCase().includes(q)
      || k.ID_Rumah.toLowerCase().includes(q)
      || k.Nama_KK.toLowerCase().includes(q)
      || String(r.Dusun || '').toLowerCase().includes(q)
      || String(r.Alamat || '').toLowerCase().includes(q);
  });

  return { ok: true, mode: 'modular', results: results.slice(0, 100) };
}

function getDetailRumahPublic_(idRumah) {
  const bundle = getPublicBundle_();
  if (Array.isArray(bundle)) return { ok: false, error: 'Mode legacy tidak mendukung detail modular' };
  const rumah = bundle.rumah.find(r => r.ID_Rumah === idRumah);
  if (!rumah) return { ok: false, error: 'Rumah tidak ditemukan' };
  const kkList = bundle.kk.filter(k => k.ID_Rumah === idRumah);
  const kkIds = new Set(kkList.map(k => k.ID_KK));
  const anggota = bundle.penduduk.filter(p => kkIds.has(p.ID_KK));
  return { ok: true, rumah, kk: kkList, anggota };
}

function getFotoRumahPublic_(idRumah) {
  const rumahRows = getSheetRows_(SHEETS.RUMAH);
  const r = rumahRows.find(x => String(x.ID_Rumah) === idRumah);
  if (!r) return { ok: false, error: 'Rumah tidak ditemukan.' };
  if (!isPublikDisetujui_(r.Status_Publikasi) || !isPublikDisetujui_(r.Foto_Disetujui)) {
    return { ok: false, error: 'Foto belum disetujui untuk publikasi.' };
  }
  if (!r.Foto_ID) {
    return { ok: true, id_rumah: idRumah, foto_url: r.Foto_URL || '' };
  }
  const file = DriveApp.getFileById(String(r.Foto_ID));
  const blob = file.getBlob();
  const base64 = Utilities.base64Encode(blob.getBytes());
  return {
    ok: true,
    id_rumah: idRumah,
    data_url: 'data:' + blob.getContentType() + ';base64,' + base64
  };
}

/**
 * Menyimpan foto rumah ke folder privat Google Drive (bukan folder publik)
 * dan mengembalikan File ID untuk disimpan di Data_Rumah.
 */
function simpanFotoDrive_(idRumah, base64DataUrl) {
  if (!base64DataUrl || String(base64DataUrl).indexOf('base64,') === -1) return '';
  const parts = String(base64DataUrl).split(',');
  const mimeMatch = parts[0].match(/data:(.*?);base64/);
  const mimeType = mimeMatch ? mimeMatch[1] : 'image/jpeg';
  const bytes = Utilities.base64Decode(parts[1]);
  const blob = Utilities.newBlob(bytes, mimeType, 'rumah_' + idRumah + '_' + Date.now() + '.jpg');

  const folderName = 'Sensus_Setiawangi_Foto_Rumah';
  const folders = DriveApp.getFoldersByName(folderName);
  const folder = folders.hasNext() ? folders.next() : DriveApp.createFolder(folderName);
  const file = folder.createFile(blob);
  return file.getId();
}

function hashPin_(pin) {
  const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(pin || ''));
  return digest.map(b => ('0' + (b & 0xFF).toString(16)).slice(-2)).join('');
}

function ensureSheetWithHeaders_(sheetName, headers) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(sheetName);
  if (!sh) {
    sh = ss.insertSheet(sheetName);
  }
  if (sh.getLastRow() === 0) {
    sh.appendRow(headers);
  }
  return sh;
}

function registerPetugas_(body) {
  const idSensus = String(body.id_sensus || '').trim();
  const nama = String(body.nama_petugas || '').trim();
  const pin = String(body.pin || '').trim();
  const wilayah = String(body.wilayah || '').trim();

  if (!idSensus || !nama || pin.length < 4) {
    return { ok: false, error: 'ID Sensus, Nama Petugas, dan PIN (minimal 4 karakter) wajib diisi.' };
  }

  const sheet = ensureSheetWithHeaders_(SHEETS.PETUGAS, [
    'ID_Sensus', 'Nama_Petugas', 'Status_Aktif', 'PIN_Hash', 'Role', 'Token', 'Token_Expired'
  ]);
  const rows = getSheetRows_(SHEETS.PETUGAS);
  const exists = rows.some(p => String(p.ID_Sensus).trim().toLowerCase() === idSensus.toLowerCase());
  if (exists) {
    return { ok: false, error: 'ID Sensus "' + idSensus + '" sudah terdaftar. Gunakan ID lain atau silakan masuk.' };
  }

  const token = Utilities.getUuid();
  const expired = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString();
  sheet.appendRow([
    idSensus,
    nama,
    'AKTIF',
    hashPin_(pin),
    'Petugas',
    token,
    expired
  ]);

  if (wilayah) {
    const tgsSheet = ensureSheetWithHeaders_(SHEETS.PENUGASAN, [
      'ID_Sensus', 'ID_Rumah', 'ID_KK', 'Wilayah_RT_RW', 'Status'
    ]);
    tgsSheet.appendRow([idSensus, '', '', wilayah, 'AKTIF']);
  }

  return {
    ok: true,
    token,
    expired,
    petugas: {
      ID_Sensus: idSensus,
      Nama_Petugas: nama,
      Role: 'Petugas'
    }
  };
}

function loginPetugas_(idSensus, pin) {
  const idKey = String(idSensus || '').trim();
  if (!idKey || !pin) return { ok: false, error: 'ID Sensus dan PIN wajib diisi.' };

  // Pembatasan percobaan login (maksimal 5x gagal / 15 menit)
  const cache = CacheService.getScriptCache();
  const failKey = 'login_fail_' + idKey;
  const failCount = parseInt(cache.get(failKey) || '0', 10);
  if (failCount >= 5) {
    return { ok: false, error: 'Terlalu banyak percobaan login gagal. Coba lagi dalam 15 menit.' };
  }

  const rows = getSheetRows_(SHEETS.PETUGAS);
  const petugas = rows.find(p => String(p.ID_Sensus).trim().toLowerCase() === idKey.toLowerCase());
  if (!petugas) {
    cache.put(failKey, String(failCount + 1), 900);
    return { ok: false, error: 'ID Sensus tidak terdaftar.' };
  }
  if (String(petugas.Status_Aktif || '').toUpperCase() !== 'AKTIF') {
    return { ok: false, error: 'Akun petugas tidak aktif.' };
  }
  if (String(petugas.PIN_Hash || '').trim() !== hashPin_(pin)) {
    cache.put(failKey, String(failCount + 1), 900);
    return { ok: false, error: 'PIN salah. Sisa percobaan: ' + Math.max(0, 4 - failCount) };
  }

  cache.remove(failKey);
  const token = Utilities.getUuid();
  const expired = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString();
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEETS.PETUGAS);
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  const colToken = headers.indexOf('Token') + 1;
  const colExp = headers.indexOf('Token_Expired') + 1;
  if (colToken > 0) sheet.getRange(petugas._rowIndex, colToken).setValue(token);
  if (colExp > 0) sheet.getRange(petugas._rowIndex, colExp).setValue(expired);

  return {
    ok: true,
    token,
    expired,
    petugas: {
      ID_Sensus: petugas.ID_Sensus,
      Nama_Petugas: petugas.Nama_Petugas,
      Role: petugas.Role || 'Petugas'
    }
  };
}

function validateToken_(token) {
  if (!token) return null;
  const rows = getSheetRows_(SHEETS.PETUGAS);
  const p = rows.find(r => String(r.Token || '') === String(token));
  if (!p) return null;
  if (String(p.Status_Aktif || '').toUpperCase() !== 'AKTIF') return null;
  if (p.Token_Expired && new Date(p.Token_Expired).getTime() < Date.now()) return null;
  return p;
}

function getPetugasBundle_(token) {
  const petugas = validateToken_(token);
  if (!petugas) return { ok: false, error: 'Sesi tidak valid atau kedaluwarsa.' };
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const penugasan = getSheetRows_(SHEETS.PENUGASAN).filter(x => String(x.ID_Sensus) === String(petugas.ID_Sensus));
  const allowedRumah = new Set(penugasan.map(x => String(x.ID_Rumah)).filter(Boolean));
  const allowedKK = new Set(penugasan.map(x => String(x.ID_KK)).filter(Boolean));
  const allowedWilayah = penugasan.map(x => String(x.Wilayah_RT_RW || '').toLowerCase().trim()).filter(Boolean);
  const isAdmin = String(petugas.Role || '').toUpperCase() === 'ADMIN' || allowedWilayah.includes('semua') || penugasan.length === 0;

  // Fallback jika sheet modular Data_Rumah belum dibuat (masih 1 sheet datar)
  if (!ss.getSheetByName(SHEETS.RUMAH) || !ss.getSheetByName(SHEETS.KK)) {
    const firstSheet = ss.getSheets()[0];
    const flat = firstSheet ? getSheetRows_(firstSheet.getName()) : [];
    const riwayat = getSheetRows_(SHEETS.RIWAYAT)
      .filter(r => isAdmin || String(r.ID_Sensus) === String(petugas.ID_Sensus))
      .slice(-15)
      .reverse();
    return {
      ok: true,
      mode: 'legacy',
      petugas: { ID_Sensus: petugas.ID_Sensus, Nama_Petugas: petugas.Nama_Petugas, Role: petugas.Role || 'Petugas' },
      flat,
      riwayat
    };
  }

  const rumah = getSheetRows_(SHEETS.RUMAH).filter(r => {
    if (isAdmin || allowedRumah.has(String(r.ID_Rumah))) return true;
    const wil = ('rt ' + r.RT + ' rw ' + r.RW + ' ' + r.Dusun).toLowerCase();
    return allowedWilayah.some(w => wil.includes(w));
  });
  const rumahIds = new Set(rumah.map(r => String(r.ID_Rumah)));
  const kk = getSheetRows_(SHEETS.KK).filter(k => isAdmin || allowedKK.has(String(k.ID_KK)) || rumahIds.has(String(k.ID_Rumah)));
  const kkIds = new Set(kk.map(k => String(k.ID_KK)));

  const pendudukMap = {};
  getSheetRows_(SHEETS.PENDUDUK).forEach(p => { pendudukMap[String(p.ID_Penduduk)] = p; });
  const penduduk = [];
  getSheetRows_(SHEETS.ANGGOTA_KK).forEach(a => {
    if (!kkIds.has(String(a.ID_KK))) return;
    const p = pendudukMap[String(a.ID_Penduduk)];
    if (!p) return;
    penduduk.push({
      ID_Penduduk: String(p.ID_Penduduk),
      ID_KK: String(a.ID_KK),
      Nama_Lengkap: p.Nama_Lengkap || '-',
      NIK: p.NIK || '-',
      Jenis_Kelamin: p.Jenis_Kelamin || '-',
      Hubungan_Keluarga: a.Hubungan_Keluarga || p.Kedudukan_Keluarga || '-'
    });
  });

  const riwayat = getSheetRows_(SHEETS.RIWAYAT)
    .filter(r => isAdmin || String(r.ID_Sensus) === String(petugas.ID_Sensus))
    .slice(-15)
    .reverse();

  return {
    ok: true,
    petugas: { ID_Sensus: petugas.ID_Sensus, Nama_Petugas: petugas.Nama_Petugas, Role: petugas.Role || 'Petugas' },
    rumah,
    kk,
    penduduk,
    riwayat
  };
}

function updateDataPetugas_(body) {
  const petugas = validateToken_(body.token);
  if (!petugas) return { ok: false, error: 'Akses ditolak. Silakan login petugas terlebih dahulu.' };

  const penugasan = getSheetRows_(SHEETS.PENUGASAN).filter(x => String(x.ID_Sensus) === String(petugas.ID_Sensus));
  const allowedRumah = new Set(penugasan.map(x => String(x.ID_Rumah)).filter(Boolean));
  const allowedKK = new Set(penugasan.map(x => String(x.ID_KK)).filter(Boolean));
  const allowedWilayah = penugasan.map(x => String(x.Wilayah_RT_RW || '').toLowerCase().trim()).filter(Boolean);
  const isAdmin = String(petugas.Role || '').toUpperCase() === 'ADMIN' || allowedWilayah.includes('semua') || penugasan.length === 0;

  const idRumah = String(body.ID_Rumah || '').trim();
  const idKK = String(body.ID_KK || '').trim();
  if (!isAdmin && !allowedRumah.has(idRumah) && !allowedKK.has(idKK)) {
    const wilReq = ('rt ' + (body.RT || '') + ' rw ' + (body.RW || '') + ' ' + (body.JALAN || '')).toLowerCase();
    const matchWil = allowedWilayah.some(w => wilReq.includes(w));
    if (!matchWil) {
      return { ok: false, error: 'Anda tidak memiliki penugasan untuk rumah/KK ini.' };
    }
  }

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const rumahSheet = ss.getSheetByName(SHEETS.RUMAH);
  let nilaiLama = {};
  if (rumahSheet && idRumah) {
    const rumahRows = getSheetRows_(SHEETS.RUMAH);
    const target = rumahRows.find(r => String(r.ID_Rumah) === idRumah);
    if (target) {
      nilaiLama = { Lat: target.Lat, Lng: target.Lng, Alamat: target.Alamat, Dusun: target.Dusun, RT: target.RT, RW: target.RW };
      const headers = rumahSheet.getRange(1, 1, 1, rumahSheet.getLastColumn()).getValues()[0].map(h => String(h).trim());
      const setCol = (colName, val) => {
        const idx = headers.indexOf(colName) + 1;
        if (idx > 0 && val !== undefined) rumahSheet.getRange(target._rowIndex, idx).setValue(val);
      };
      if (body.Lat !== undefined && body.Lng !== undefined) {
        setCol('Lat', body.Lat);
        setCol('Lng', body.Lng);
        setCol('Status_Pemetaan', (body.Lat !== '' && body.Lng !== '') ? 'Terpetakan' : 'Belum Dipetakan');
      }
      if (body.JALAN !== undefined) setCol('Alamat', body.JALAN);
      if (body.Dusun !== undefined) setCol('Dusun', body.Dusun);
      if (body.RT !== undefined) setCol('RT', body.RT);
      if (body.RW !== undefined) setCol('RW', body.RW);

      if (body.Foto && String(body.Foto).indexOf('base64,') !== -1) {
        const fotoId = simpanFotoDrive_(idRumah, body.Foto);
        if (fotoId) setCol('Foto_ID', fotoId);
      }
    }
  }

  const riwayatSheet = ss.getSheetByName(SHEETS.RIWAYAT);
  if (riwayatSheet) {
    riwayatSheet.appendRow([
      'UPD-' + Date.now(),
      new Date().toISOString(),
      petugas.ID_Sensus,
      idRumah,
      idKK,
      body.ID_Penduduk || '',
      'Koordinat/Foto/Alamat',
      JSON.stringify(nilaiLama),
      JSON.stringify({ Lat: body.Lat, Lng: body.Lng, Alamat: body.JALAN, RT: body.RT, RW: body.RW }),
      body.Catatan || 'Update lapangan'
    ]);
  }
  return { ok: true, message: 'Data berhasil diperbarui dan tercatat di Riwayat_Update.' };
}

function getAdminBundle_(token) {
  const admin = validateToken_(token);
  if (!admin || String(admin.Role || '').toUpperCase() !== 'ADMIN') {
    return { ok: false, error: 'Akses ditolak. Khusus Admin.' };
  }
  const petugas = getSheetRows_(SHEETS.PETUGAS).map(p => ({
    ID_Sensus: p.ID_Sensus,
    Nama_Petugas: p.Nama_Petugas,
    Status_Aktif: p.Status_Aktif,
    Role: p.Role || 'Petugas'
  }));
  const penugasan = getSheetRows_(SHEETS.PENUGASAN);
  const rumah = getSheetRows_(SHEETS.RUMAH);
  const riwayat = getSheetRows_(SHEETS.RIWAYAT).slice(-50).reverse();
  return {
    ok: true,
    admin: { ID_Sensus: admin.ID_Sensus, Nama_Petugas: admin.Nama_Petugas, Role: admin.Role },
    petugas,
    penugasan,
    rumah,
    riwayat
  };
}

function adminUpdateStatusRumah_(body) {
  const admin = validateToken_(body.token);
  if (!admin || String(admin.Role || '').toUpperCase() !== 'ADMIN') {
    return { ok: false, error: 'Akses ditolak. Khusus Admin.' };
  }
  const idRumah = String(body.id_rumah || '').trim();
  if (!idRumah) return { ok: false, error: 'ID_Rumah wajib diisi.' };

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(SHEETS.RUMAH);
  if (!sheet) return { ok: false, error: 'Sheet Data_Rumah belum ada.' };
  const rows = getSheetRows_(SHEETS.RUMAH);
  const target = rows.find(r => String(r.ID_Rumah) === idRumah);
  if (!target) return { ok: false, error: 'Rumah tidak ditemukan.' };

  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(h => String(h).trim());
  const setCol = (colName, val) => {
    const idx = headers.indexOf(colName) + 1;
    if (idx > 0 && val !== undefined) sheet.getRange(target._rowIndex, idx).setValue(val);
  };

  if (body.foto_disetujui !== undefined) setCol('Foto_Disetujui', body.foto_disetujui);
  if (body.status_publikasi !== undefined) setCol('Status_Publikasi', body.status_publikasi);

  const riwayatSheet = ss.getSheetByName(SHEETS.RIWAYAT);
  if (riwayatSheet) {
    riwayatSheet.appendRow([
      'ADM-' + Date.now(),
      new Date().toISOString(),
      admin.ID_Sensus,
      idRumah,
      '',
      '',
      'Validasi Admin',
      JSON.stringify({ Foto_Disetujui: target.Foto_Disetujui, Status_Publikasi: target.Status_Publikasi }),
      JSON.stringify({ Foto_Disetujui: body.foto_disetujui, Status_Publikasi: body.status_publikasi }),
      'Validasi status publikasi / foto'
    ]);
  }
  return { ok: true, message: 'Status rumah berhasil diperbarui.' };
}

function adminUpsertPetugas_(body) {
  const admin = validateToken_(body.token);
  if (!admin || String(admin.Role || '').toUpperCase() !== 'ADMIN') {
    return { ok: false, error: 'Hanya Admin yang dapat mengelola petugas.' };
  }
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEETS.PETUGAS);
  if (!sheet) return { ok: false, error: 'Sheet Data_Petugas belum ada.' };
  const rows = getSheetRows_(SHEETS.PETUGAS);
  const existing = rows.find(p => String(p.ID_Sensus).trim() === String(body.id_sensus || '').trim());
  if (existing) {
    const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(h => String(h).trim());
    const colStatus = headers.indexOf('Status_Aktif') + 1;
    if (colStatus > 0 && body.status_aktif) sheet.getRange(existing._rowIndex, colStatus).setValue(body.status_aktif);
    return { ok: true, message: 'Status petugas diperbarui.' };
  }
  sheet.appendRow([
    body.id_sensus,
    body.nama_petugas,
    body.status_aktif || 'AKTIF',
    hashPin_(body.pin),
    body.role || 'Petugas',
    '',
    ''
  ]);
  return { ok: true, message: 'Petugas berhasil ditambahkan.' };
}

function adminUpsertPenugasan_(body) {
  const admin = validateToken_(body.token);
  if (!admin || String(admin.Role || '').toUpperCase() !== 'ADMIN') {
    return { ok: false, error: 'Hanya Admin yang dapat mengatur penugasan.' };
  }
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEETS.PENUGASAN);
  if (!sheet) return { ok: false, error: 'Sheet Data_Penugasan belum ada.' };
  sheet.appendRow([
    body.id_sensus,
    body.id_rumah || '',
    body.id_kk || '',
    body.wilayah || '',
    body.status || 'AKTIF'
  ]);
  return { ok: true, message: 'Penugasan berhasil ditambahkan.' };
}

/**
 * Jalankan fungsi ini SEKALI saja dari editor Apps Script (menu Run -> setupSheetOtomatis)
 * untuk membuat 7 sheet modular beserta header dan akun Admin awal (ADM-001 / PIN: 123456).
 */
function setupSheetOtomatis() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const definisi = [
    {
      name: SHEETS.PETUGAS,
      headers: ['ID_Sensus', 'Nama_Petugas', 'Status_Aktif', 'PIN_Hash', 'Role', 'Token', 'Token_Expired'],
      initialRow: ['ADM-001', 'Admin Desa Setiawangi', 'AKTIF', hashPin_('123456'), 'ADMIN', '', '']
    },
    {
      name: SHEETS.RUMAH,
      headers: ['ID_Rumah', 'Alamat', 'Dusun', 'RT', 'RW', 'Lat', 'Lng', 'Status_Pemetaan', 'Foto_ID', 'Foto_URL', 'Foto_Disetujui', 'Status_Publikasi']
    },
    {
      name: SHEETS.KK,
      headers: ['ID_KK', 'No_KK', 'ID_Rumah', 'Nama_KK', 'Status_Publikasi']
    },
    {
      name: SHEETS.PENDUDUK,
      headers: ['ID_Penduduk', 'NIK', 'Nama_Lengkap', 'Jenis_Kelamin', 'Status_Perkawinan', 'Tempat_Lahir', 'Tanggal_Lahir', 'Agama', 'Pendidikan', 'Pekerjaan', 'Kedudukan_Keluarga', 'Status_Publikasi']
    },
    {
      name: SHEETS.ANGGOTA_KK,
      headers: ['ID_KK', 'ID_Penduduk', 'Hubungan_Keluarga']
    },
    {
      name: SHEETS.PENUGASAN,
      headers: ['ID_Sensus', 'ID_Rumah', 'ID_KK', 'Wilayah_RT_RW', 'Status']
    },
    {
      name: SHEETS.RIWAYAT,
      headers: ['ID_Update', 'Waktu', 'ID_Sensus', 'ID_Rumah', 'ID_KK', 'ID_Penduduk', 'Field_Diubah', 'Nilai_Lama', 'Nilai_Baru', 'Catatan']
    }
  ];

  definisi.forEach(def => {
    let sh = ss.getSheetByName(def.name);
    if (!sh) {
      sh = ss.insertSheet(def.name);
    }
    if (sh.getLastRow() === 0) {
      sh.appendRow(def.headers);
      if (def.initialRow) {
        sh.appendRow(def.initialRow);
      }
    }
  });
}

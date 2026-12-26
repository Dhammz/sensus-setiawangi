const URL_API = APP_CONFIG.URL_API;
const KANTOR_DESA = APP_CONFIG.KANTOR_DESA;
const SESSION_KEY = 'sensus_petugas_session';
const LOCAL_PETUGAS_KEY = 'sensus_petugas_registry';

const PLACEHOLDER_FOTO = "data:image/svg+xml;charset=UTF-8," + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200" viewBox="0 0 400 200"><rect fill="#f1f5f9" width="400" height="200"/><text fill="#64748b" font-family="sans-serif" font-size="14" font-weight="600" x="50%" y="50%" dominant-baseline="middle" text-anchor="middle">Belum Ada Foto</text></svg>'
);

let sessionPetugas = null;
let model = { rumahById: {}, kkById: {}, kkList: [], pendudukList: [] };
let allKK = [];
let map = null;
let pickerMarker = null;
let markersLayer = null;
let selectedKK = null;
let fotoBase64 = "";

const buatTileSatelit = () => L.tileLayer(
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
  { maxNativeZoom: 18, maxZoom: 21, attribution: 'Citra Satelit &copy; Esri' }
);

const buatTileLabel = () => L.tileLayer(
  'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
  { maxNativeZoom: 17, maxZoom: 21, opacity: 0.85 }
);

document.addEventListener('DOMContentLoaded', () => {
  initMap();
});

window.initMap = function() {
  map = L.map('map', {
    center: [KANTOR_DESA.lat, KANTOR_DESA.lng],
    zoom: 16,
    layers: [buatTileSatelit(), buatTileLabel()]
  });
  markersLayer = L.layerGroup().addTo(map);

  map.on('click', (e) => {
    setKoordinatPicker(e.latlng.lat, e.latlng.lng);
  });

  document.getElementById('tabLoginBtn').onclick = () => switchTabAuth('login');
  document.getElementById('tabRegisterBtn').onclick = () => switchTabAuth('register');
  document.getElementById('formLoginPetugas').addEventListener('submit', handleLoginPetugas);
  document.getElementById('formRegisterPetugas').addEventListener('submit', handleRegisterPetugas);
  document.getElementById('btnLogoutPetugas').onclick = handleLogoutPetugas;
  document.getElementById('btnSearchData').onclick = cariDataUpdate;
  document.getElementById('searchData').addEventListener('keyup', (e) => {
    if (e.key === 'Enter') cariDataUpdate();
  });
  document.getElementById('btnGPS').onclick = ambilLokasiGPS;
  document.getElementById('btnHapusKoordinat').onclick = hapusKoordinatSaatIni;
  document.getElementById('btnResetForm').onclick = resetFormUpdate;
  document.getElementById('inputFoto').addEventListener('change', handlePilihFoto);
  document.getElementById('inputLat').addEventListener('input', syncMarkerDariInput);
  document.getElementById('inputLng').addEventListener('input', syncMarkerDariInput);
  document.getElementById('formUpdateKK').addEventListener('submit', simpanUpdateData);

  const previewEl = document.getElementById('previewFoto');
  previewEl.src = PLACEHOLDER_FOTO;
  previewEl.onerror = () => {
    previewEl.onerror = null;
    previewEl.src = PLACEHOLDER_FOTO;
  };

  pulihkanSesi();
};

const pulihkanSesi = () => {
  try {
    const saved = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
    if (saved && saved.token && saved.petugas && (!saved.expired || new Date(saved.expired).getTime() > Date.now())) {
      sessionPetugas = saved;
      tampilkanRuangKerja();
      muatDataPenugasan();
      return;
    }
  } catch (err) {
    console.error(err);
  }
  tampilkanPanelLogin();
};

const tampilkanPanelLogin = () => {
  document.getElementById('panelLoginPetugas').classList.remove('hidden');
  document.getElementById('panelKerjaPetugas').classList.add('hidden');
  document.getElementById('statusCloud').innerText = 'Menunggu login petugas';
};

const tampilkanRuangKerja = () => {
  document.getElementById('panelLoginPetugas').classList.add('hidden');
  document.getElementById('panelKerjaPetugas').classList.remove('hidden');
  const p = sessionPetugas.petugas;
  document.getElementById('infoPetugasAktif').innerText = `${p.Nama_Petugas} (${p.ID_Sensus}) · Role: ${p.Role}`;
  document.getElementById('inputPetugas').value = `${p.Nama_Petugas} (${p.ID_Sensus})`;
  if (map) setTimeout(() => map.invalidateSize(), 150);
};

const setStatusLogin = (tipe, pesan) => {
  const el = document.getElementById('statusLogin');
  if (!pesan) {
    el.className = 'hidden text-xs font-medium px-3 py-2 rounded-md';
    el.innerText = '';
    return;
  }
  const styles = {
    info: 'bg-sky-50 text-sky-800 border border-sky-200',
    error: 'bg-rose-50 text-rose-800 border border-rose-200'
  };
  el.className = `text-xs font-medium px-3 py-2 rounded-md ${styles[tipe] || styles.info}`;
  el.innerText = pesan;
};

const switchTabAuth = (mode) => {
  const isLogin = mode === 'login';
  document.getElementById('formLoginPetugas').classList.toggle('hidden', !isLogin);
  document.getElementById('formRegisterPetugas').classList.toggle('hidden', isLogin);
  document.getElementById('tabLoginBtn').className = isLogin
    ? 'py-1.5 rounded bg-white text-green-800 shadow-xs cursor-pointer'
    : 'py-1.5 rounded text-slate-600 hover:text-slate-900 cursor-pointer';
  document.getElementById('tabRegisterBtn').className = !isLogin
    ? 'py-1.5 rounded bg-white text-green-800 shadow-xs cursor-pointer'
    : 'py-1.5 rounded text-slate-600 hover:text-slate-900 cursor-pointer';
};

const setStatusRegister = (tipe, pesan) => {
  const el = document.getElementById('statusRegister');
  if (!pesan) {
    el.className = 'hidden text-xs font-medium px-3 py-2 rounded-md';
    el.innerText = '';
    return;
  }
  const styles = {
    info: 'bg-sky-50 text-sky-800 border border-sky-200',
    error: 'bg-rose-50 text-rose-800 border border-rose-200'
  };
  el.className = `text-xs font-medium px-3 py-2 rounded-md ${styles[tipe] || styles.info}`;
  el.innerText = pesan;
};

const getLocalRegistry = () => {
  try {
    return JSON.parse(localStorage.getItem(LOCAL_PETUGAS_KEY) || '{}');
  } catch (e) {
    return {};
  }
};

const saveLocalRegistry = (reg) => {
  try {
    localStorage.setItem(LOCAL_PETUGAS_KEY, JSON.stringify(reg));
  } catch (e) {
    console.error(e);
  }
};

const findLocalAkun = (reg, idSensus) => {
  const target = String(idSensus || '').trim().toLowerCase();
  if (!target) return null;
  const key = Object.keys(reg).find(k => k.trim().toLowerCase() === target);
  return key ? reg[key] : null;
};

const isLegacyApiError = (data, err) => {
  if (err) return true;
  if (!data || typeof data !== 'object') return true;
  if (data.ok === true) return false;
  const msg = String(data.error || '').toLowerCase();
  const knownAuthErrors = ['pin salah', 'tidak aktif', 'tidak terdaftar', 'terlalu banyak percobaan', 'sudah terdaftar', 'wajib diisi'];
  if (knownAuthErrors.some(k => msg.includes(k))) return false;
  return true;
};

const handleRegisterPetugas = async (e) => {
  e.preventDefault();
  const id_sensus = document.getElementById('regIdSensus').value.trim();
  const nama_petugas = document.getElementById('regNamaPetugas').value.trim();
  const pin = document.getElementById('regPin').value.trim();
  const wilayah = document.getElementById('regWilayah').value.trim();
  const btn = document.getElementById('btnRegisterPetugas');

  btn.disabled = true;
  setStatusRegister('info', 'Mendaftarkan ID Sensus...');

  let data = null;
  let fetchErr = null;
  try {
    const res = await fetch(URL_API, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'register_petugas', id_sensus, nama_petugas, pin, wilayah })
    });
    data = await res.json();
  } catch (err) {
    fetchErr = err;
  }

  if (data && data.ok) {
    const reg = getLocalRegistry();
    reg[id_sensus] = { petugas: data.petugas, pin };
    saveLocalRegistry(reg);
    sessionPetugas = { mode: 'modular', token: data.token, expired: data.expired, petugas: data.petugas };
    localStorage.setItem(SESSION_KEY, JSON.stringify(sessionPetugas));
    setStatusRegister('', '');
    tampilkanRuangKerja();
    muatDataPenugasan();
    btn.disabled = false;
    return;
  }

  if (isLegacyApiError(data, fetchErr)) {
    const reg = getLocalRegistry();
    if (findLocalAkun(reg, id_sensus)) {
      setStatusRegister('error', `ID Sensus "${id_sensus}" sudah terdaftar. Silakan gunakan tab Masuk.`);
      btn.disabled = false;
      return;
    }
    const petugas = { ID_Sensus: id_sensus, Nama_Petugas: nama_petugas, Role: 'Petugas', Wilayah: wilayah };
    reg[id_sensus] = { petugas, pin };
    saveLocalRegistry(reg);
    sessionPetugas = {
      mode: 'legacy-api',
      token: 'legacy-local',
      expired: new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString(),
      petugas
    };
    localStorage.setItem(SESSION_KEY, JSON.stringify(sessionPetugas));
    setStatusRegister('', '');
    tampilkanRuangKerja();
    muatDataPenugasan();
    btn.disabled = false;
    return;
  }

  setStatusRegister('error', (data && data.error) || 'Gagal membuat ID Sensus.');
  btn.disabled = false;
};

const handleLoginPetugas = async (e) => {
  e.preventDefault();
  const idSensus = document.getElementById('loginIdSensus').value.trim();
  const pin = document.getElementById('loginPin').value.trim();
  const btn = document.getElementById('btnLoginPetugas');

  btn.disabled = true;
  setStatusLogin('info', 'Memverifikasi ID Sensus dan PIN...');

  let data = null;
  let fetchErr = null;
  try {
    const res = await fetch(URL_API, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'login_petugas', id_sensus: idSensus, pin })
    });
    data = await res.json();
  } catch (err) {
    fetchErr = err;
  }

  if (data && data.ok) {
    sessionPetugas = { mode: 'modular', token: data.token, expired: data.expired, petugas: data.petugas };
    localStorage.setItem(SESSION_KEY, JSON.stringify(sessionPetugas));
    setStatusLogin('', '');
    tampilkanRuangKerja();
    muatDataPenugasan();
    btn.disabled = false;
    return;
  }

  if (isLegacyApiError(data, fetchErr)) {
    const reg = getLocalRegistry();
    const akun = findLocalAkun(reg, idSensus);
    if (!akun || String(akun.pin) !== String(pin)) {
      setStatusLogin('error', 'ID Sensus belum terdaftar atau PIN salah. Gunakan tab "Buat ID Sensus" jika baru pertama kali.');
      btn.disabled = false;
      return;
    }
    sessionPetugas = {
      mode: 'legacy-api',
      token: 'legacy-local',
      expired: new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString(),
      petugas: akun.petugas
    };
    localStorage.setItem(SESSION_KEY, JSON.stringify(sessionPetugas));
    setStatusLogin('', '');
    tampilkanRuangKerja();
    muatDataPenugasan();
    btn.disabled = false;
    return;
  }

  setStatusLogin('error', (data && data.error) || 'Login gagal.');
  btn.disabled = false;
};

const handleLogoutPetugas = () => {
  sessionPetugas = null;
  localStorage.removeItem(SESSION_KEY);
  resetFormUpdate();
  tampilkanPanelLogin();
};

const muatDataPenugasan = async () => {
  if (!sessionPetugas) return;
  document.getElementById('statusCloud').innerText = 'Memuat data...';

  if (sessionPetugas.mode === 'legacy-api') {
    try {
      const res = await fetch(URL_API);
      const raw = await res.json();
      model = APP_CONFIG.terapkanUpdateLokal(APP_CONFIG.bangunModelRelasional(raw));
      const wil = (sessionPetugas.petugas.Wilayah || '').toLowerCase().replace(/\s+/g, '');
      const rwMatch = wil.match(/rw0*(\d+)/);
      const rtMatch = wil.match(/rt0*(\d+)/);
      if (wil && wil !== 'semua') {
        allKK = model.kkList.filter(k => {
          if (rwMatch && parseInt(k.RW) !== parseInt(rwMatch[1])) return false;
          if (rtMatch && parseInt(k.RT) !== parseInt(rtMatch[1])) return false;
          if (rwMatch || rtMatch) return true;
          const teks = `${k.RT} ${k.RW} ${k.JALAN} ${k.Alamat}`.toLowerCase().replace(/\s+/g, '');
          return teks.includes(wil);
        });
      } else {
        allKK = model.kkList;
      }
      document.getElementById('statusCloud').innerText = `${allKK.length} KK`;
      tampilkanDaftarKK(allKK);
      tampilkanSemuaMarker();
      renderRiwayatPetugas([]);
    } catch (err) {
      console.error(err);
      document.getElementById('statusCloud').innerText = 'Gagal memuat data';
    }
    return;
  }

  try {
    const res = await fetch(URL_API, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'petugas_bundle', token: sessionPetugas.token })
    });
    const payload = await res.json();
    if (!payload.ok) {
      handleLogoutPetugas();
      setStatusLogin('error', payload.error || 'Sesi berakhir. Silakan login ulang.');
      return;
    }

    if (payload.mode === 'legacy') {
      model = APP_CONFIG.bangunModelRelasional(payload.flat || []);
    } else {
      model = APP_CONFIG.bangunModelRelasional({
        mode: 'modular',
        rumah: (payload.rumah || []).map(r => Object.assign({}, r, { Foto_Disetujui: true, Status_Publikasi: true })),
        kk: (payload.kk || []).map(k => Object.assign({}, k, { No_KK_Masked: k.No_KK || k.ID_KK })),
        penduduk: (payload.penduduk || []).map(p => Object.assign({}, p, { NIK_Masked: p.NIK || '-' }))
      });
    }
    allKK = model.kkList;
    document.getElementById('statusCloud').innerText = `${allKK.length} KK Penugasan`;
    tampilkanDaftarKK(allKK);
    tampilkanSemuaMarker();
    renderRiwayatPetugas(payload.riwayat || []);
  } catch (err) {
    console.error(err);
    document.getElementById('statusCloud').innerText = 'Gagal memuat penugasan';
  }
};

const renderRiwayatPetugas = (riwayat) => {
  const el = document.getElementById('riwayatUpdatePetugas');
  if (!riwayat.length) {
    el.innerHTML = `<p class="text-slate-400 text-center py-4">Belum ada riwayat pembaruan.</p>`;
    return;
  }
  el.innerHTML = riwayat.map(r => `
    <div class="border border-slate-100 bg-slate-50 rounded-md p-2.5">
      <p class="font-semibold text-slate-800">Rumah ${r.ID_Rumah || '-'} · KK ${r.ID_KK || '-'}</p>
      <p class="text-slate-600">${r.Field_Diubah || 'Pembaruan'} — ${r.Catatan || '-'}</p>
      <p class="text-[11px] text-slate-400 mt-0.5">${r.Waktu || '-'}</p>
    </div>
  `).join('');
};

const tampilkanDaftarKK = (daftar) => {
  const hasilDiv = document.getElementById('hasilSearch');
  if (daftar.length === 0) {
    hasilDiv.innerHTML = `<p class="text-slate-500 text-center py-6">Tidak ada KK pada penugasan Anda.</p>`;
    return;
  }

  let html = `<p class="font-semibold text-xs text-slate-600 mb-1 sticky top-0 bg-white py-1.5 px-2 border-b border-slate-200">Menampilkan ${daftar.length} KK penugasan:</p>`;
  daftar.forEach(d => {
    const aktifClass = selectedKK && selectedKK.ID === d.ID ? 'bg-green-50' : '';
    const statusLoc = d.terpetakan ? 'Terpetakan' : 'Belum dipetakan';
    html += `<div class="p-2.5 hover:bg-slate-50 cursor-pointer transition ${aktifClass}" onclick="pilihKK('${d.ID}')">
      <p class="font-semibold text-slate-900">${d.Nama} <span class="text-xs font-normal text-slate-500">· ID KK: ${d.ID_KK}</span></p>
      <p class="text-slate-600 text-xs">${d.JALAN} RT ${d.RT}/RW ${d.RW} · ${d.Jumlah} Jiwa · ${statusLoc}</p>
    </div>`;
  });
  hasilDiv.innerHTML = html;
};

const cariDataUpdate = () => {
  const keyword = document.getElementById('searchData').value.toLowerCase().trim();
  if (keyword.length < 2) {
    tampilkanDaftarKK(allKK);
    return;
  }
  const hasilCari = allKK.filter(d => {
    const matchKK = (d.Nama || '').toLowerCase().includes(keyword)
      || (d.ID_KK || '').toLowerCase().includes(keyword)
      || (d.ID_Rumah || '').toLowerCase().includes(keyword)
      || (d.JALAN || '').toLowerCase().includes(keyword);
    const matchAnggota = (d.anggota || []).some(a =>
      (a.Nama || '').toLowerCase().includes(keyword) || (a.NIK || '').toLowerCase().includes(keyword)
    );
    return matchKK || matchAnggota;
  });
  tampilkanDaftarKK(hasilCari);
};

const tampilkanSemuaMarker = () => {
  if (!map || !markersLayer) return;
  markersLayer.clearLayers();
  allKK.forEach(kk => {
    if (kk.terpetakan) {
      const marker = L.circleMarker([kk.Lat, kk.Lng], {
        radius: 7,
        fillColor: '#166534',
        color: '#ffffff',
        weight: 1.5,
        fillOpacity: 0.92
      });
      const popupHtml = `
        <div class="text-xs space-y-1 min-w-[180px]">
          <p class="font-bold text-slate-900">${kk.Nama}</p>
          <p class="text-slate-600">ID Rumah: <span class="font-mono">${kk.ID_Rumah || kk.ID}</span></p>
          <p class="text-slate-600">${kk.JALAN || '-'} · RT ${kk.RT}/RW ${kk.RW}</p>
          <p class="text-slate-600">Anggota: ${kk.Jumlah || (kk.anggota ? kk.anggota.length : 0)} jiwa</p>
        </div>
      `;
      marker.bindPopup(popupHtml);
      marker.on('click', () => {
        pilihKK(kk.ID);
        marker.openPopup();
      });
      markersLayer.addLayer(marker);
    }
  });
};

const pilihKK = (id) => {
  const d = model.kkById[id];
  if (!d) return;

  selectedKK = d;
  fotoBase64 = d.Foto || "";

  document.getElementById('inputNoKK').value = d.ID_KK || '';
  document.getElementById('inputNamaKK').value = d.Nama || '';
  document.getElementById('inputJalan').value = d.Alamat && d.Alamat !== '-' ? d.Alamat : '';
  document.getElementById('inputRT').value = d.RT || '';
  document.getElementById('inputRW').value = d.RW || '';
  document.getElementById('inputCatatan').value = '';
  document.getElementById('inputFoto').value = '';
  document.getElementById('previewFoto').src = d.Foto || PLACEHOLDER_FOTO;

  const badge = document.getElementById('badgeSelectedKK');
  badge.innerText = `Rumah ${d.ID_Rumah} · KK ${d.ID_KK}`;
  badge.classList.remove('hidden');

  let htmlAnggota = '';
  d.anggota.forEach((a, i) => {
    htmlAnggota += `<tr>
      <td class="border-b border-slate-100 p-2 text-center">${i + 1}</td>
      <td class="border-b border-slate-100 p-2">${a.Nama || '-'}</td>
      <td class="border-b border-slate-100 p-2 font-mono">${a.NIK || '-'}</td>
      <td class="border-b border-slate-100 p-2 text-center">${a.JENIS_KELAMIN || '-'}</td>
      <td class="border-b border-slate-100 p-2">${a.KEDUDUKAN_KELUARGA || '-'}</td>
    </tr>`;
  });
  document.getElementById('tabelAnggotaUpdate').innerHTML = htmlAnggota || `<tr><td colspan="5" class="p-4 text-center text-slate-400">Tidak ada anggota</td></tr>`;

  if (d.terpetakan) {
    setKoordinatPicker(d.Lat, d.Lng);
    map.setView([d.Lat, d.Lng], 19);
  } else {
    document.getElementById('inputLat').value = '';
    document.getElementById('inputLng').value = '';
    document.getElementById('infoJarak').innerText = 'Jarak ke Kantor Desa: Belum ada koordinat (klik peta atau Ambil GPS)';
    if (pickerMarker) {
      map.removeLayer(pickerMarker);
      pickerMarker = null;
    }
    map.setView([KANTOR_DESA.lat, KANTOR_DESA.lng], 16);
  }

  tampilkanStatusSimpan('', '');
  cariDataUpdate();
};

const setKoordinatPicker = (lat, lng) => {
  const latFixed = Number(lat).toFixed(7);
  const lngFixed = Number(lng).toFixed(7);
  document.getElementById('inputLat').value = latFixed;
  document.getElementById('inputLng').value = lngFixed;

  const jarak = APP_CONFIG.hitungJarak(parseFloat(latFixed), parseFloat(lngFixed), KANTOR_DESA.lat, KANTOR_DESA.lng);
  document.getElementById('infoJarak').innerText = `Jarak ke Kantor Desa: ${jarak}`;

  const pos = [parseFloat(latFixed), parseFloat(lngFixed)];
  if (!pickerMarker) {
    pickerMarker = L.marker(pos, { draggable: true, title: 'Lokasi Terpilih (Geser untuk ubah)' }).addTo(map);
    pickerMarker.on('dragend', (e) => {
      const p = e.target.getLatLng();
      setKoordinatPicker(p.lat, p.lng);
    });
  } else {
    pickerMarker.setLatLng(pos);
  }
};

const syncMarkerDariInput = () => {
  const lat = parseFloat(document.getElementById('inputLat').value);
  const lng = parseFloat(document.getElementById('inputLng').value);
  if (!isNaN(lat) && !isNaN(lng)) {
    setKoordinatPicker(lat, lng);
    map.setView([lat, lng], 19);
  }
};

const ambilLokasiGPS = () => {
  if (!navigator.geolocation) {
    tampilkanStatusSimpan('error', 'Browser tidak mendukung Geolocation GPS.');
    return;
  }
  tampilkanStatusSimpan('info', 'Mengambil titik GPS saat ini...');
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      const { latitude, longitude } = pos.coords;
      setKoordinatPicker(latitude, longitude);
      map.setView([latitude, longitude], 19);
      tampilkanStatusSimpan('success', 'Lokasi GPS berhasil diambil.');
    },
    (err) => {
      tampilkanStatusSimpan('error', `Gagal mengambil GPS: ${err.message}`);
    },
    { enableHighAccuracy: true, timeout: 10000 }
  );
};

const hapusKoordinatSaatIni = async () => {
  document.getElementById('inputLat').value = '';
  document.getElementById('inputLng').value = '';
  document.getElementById('infoJarak').innerText = 'Jarak ke Kantor Desa: Belum ada koordinat';
  if (pickerMarker && map) {
    map.removeLayer(pickerMarker);
    pickerMarker = null;
  }

  const inputNoKK = document.getElementById('inputNoKK').value.trim();
  if (!sessionPetugas || !inputNoKK) {
    tampilkanStatusSimpan('info', 'Koordinat pada formulir dikosongkan.');
    return;
  }

  const btn = document.getElementById('btnHapusKoordinat');
  btn.disabled = true;
  tampilkanStatusSimpan('info', 'Menghapus koordinat dari peta dan menyimpan...');

  const isLegacy = sessionPetugas.mode === 'legacy-api';
  const recordLokal = {
    ID_KK: inputNoKK,
    NO_KK: inputNoKK,
    ID_Rumah: (selectedKK && selectedKK.ID_Rumah) || inputNoKK,
    Nama_KK: document.getElementById('inputNamaKK').value.trim() || inputNoKK,
    JALAN: document.getElementById('inputJalan').value.trim() || '-',
    RT: document.getElementById('inputRT').value.trim() || '-',
    RW: document.getElementById('inputRW').value.trim() || '-',
    Lat: '',
    Lng: '',
    hapusKoordinat: true,
    Petugas: document.getElementById('inputPetugas').value.trim(),
    Waktu: new Date().toLocaleString('id-ID')
  };
  APP_CONFIG.simpanUpdateLokal(recordLokal);
  APP_CONFIG.terapkanUpdateLokal(model);
  allKK = model.kkList;
  tampilkanDaftarKK(allKK);
  tampilkanSemuaMarker();
  localStorage.removeItem('sensus_public_payload_cache');

  const payload = isLegacy
    ? {
        NO_KK: inputNoKK,
        Nama_KK: recordLokal.Nama_KK,
        JALAN: recordLokal.JALAN,
        RT: recordLokal.RT,
        RW: recordLokal.RW,
        Lat: '',
        Lng: '',
        Petugas: recordLokal.Petugas,
        Foto: fotoBase64,
        Waktu: recordLokal.Waktu
      }
    : {
        action: 'update_rumah_kk',
        token: sessionPetugas.token,
        ID_Rumah: recordLokal.ID_Rumah,
        ID_KK: inputNoKK,
        Nama_KK: recordLokal.Nama_KK,
        JALAN: recordLokal.JALAN,
        RT: recordLokal.RT,
        RW: recordLokal.RW,
        Lat: '',
        Lng: '',
        Catatan: 'Hapus koordinat lokasi',
        Foto: fotoBase64
      };

  try {
    const res = await fetch(URL_API, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload)
    });
    if (!isLegacy) {
      const data = await res.json();
      if (!data.ok) {
        tampilkanStatusSimpan('error', data.error || 'Gagal menghapus koordinat di server.');
        return;
      }
    }
    tampilkanStatusSimpan('success', 'Koordinat berhasil dihapus dari peta.');
  } catch (err) {
    console.error(err);
    tampilkanStatusSimpan('success', 'Koordinat dihapus secara lokal dari peta.');
  } finally {
    btn.disabled = false;
  }
};

const handlePilihFoto = (e) => {
  const file = e.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = (ev) => {
    const img = new Image();
    img.onload = () => {
      const maxWidth = 800;
      const scale = img.width > maxWidth ? maxWidth / img.width : 1;
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      fotoBase64 = canvas.toDataURL('image/jpeg', 0.75);
      document.getElementById('previewFoto').src = fotoBase64;
    };
    img.src = ev.target.result;
  };
  reader.readAsDataURL(file);
};

const tampilkanStatusSimpan = (tipe, pesan) => {
  const el = document.getElementById('statusSimpan');
  if (!pesan) {
    el.className = 'hidden text-sm font-medium px-3.5 py-2.5 rounded-md';
    el.innerText = '';
    return;
  }
  const styleMap = {
    info: 'bg-sky-50 text-sky-800 border border-sky-200',
    success: 'bg-green-50 text-green-800 border border-green-200',
    error: 'bg-rose-50 text-rose-800 border border-rose-200'
  };
  el.className = `text-sm font-medium px-3.5 py-2.5 rounded-md ${styleMap[tipe] || styleMap.info}`;
  el.innerText = pesan;
};

const resetFormUpdate = () => {
  selectedKK = null;
  fotoBase64 = "";
  document.getElementById('formUpdateKK').reset();
  if (sessionPetugas) {
    const p = sessionPetugas.petugas;
    document.getElementById('inputPetugas').value = `${p.Nama_Petugas} (${p.ID_Sensus})`;
  }
  document.getElementById('badgeSelectedKK').classList.add('hidden');
  document.getElementById('previewFoto').src = PLACEHOLDER_FOTO;
  document.getElementById('infoJarak').innerText = 'Jarak ke Kantor Desa: -';
  document.getElementById('tabelAnggotaUpdate').innerHTML = `<tr><td colspan="5" class="p-4 text-center text-slate-400">Belum ada KK dipilih</td></tr>`;
  if (pickerMarker && map) {
    map.removeLayer(pickerMarker);
    pickerMarker = null;
  }
  tampilkanStatusSimpan('', '');
  cariDataUpdate();
};

const simpanUpdateData = async (e) => {
  e.preventDefault();
  const inputNoKK = document.getElementById('inputNoKK').value.trim();
  if (!sessionPetugas || !inputNoKK) {
    tampilkanStatusSimpan('error', 'Silakan login dan isi ID KK / Nomor KK terlebih dahulu.');
    return;
  }

  const btn = document.getElementById('btnSimpanUpdate');
  btn.disabled = true;
  tampilkanStatusSimpan('info', 'Menyimpan pembaruan ke Google Sheets...');

  const isLegacy = sessionPetugas.mode === 'legacy-api';
  const payload = isLegacy
    ? {
        NO_KK: inputNoKK,
        Nama_KK: document.getElementById('inputNamaKK').value.trim(),
        JALAN: document.getElementById('inputJalan').value.trim(),
        RT: document.getElementById('inputRT').value.trim(),
        RW: document.getElementById('inputRW').value.trim(),
        Lat: document.getElementById('inputLat').value.trim(),
        Lng: document.getElementById('inputLng').value.trim(),
        Petugas: document.getElementById('inputPetugas').value.trim(),
        Foto: fotoBase64,
        Waktu: new Date().toLocaleString('id-ID')
      }
    : {
        action: 'update_rumah_kk',
        token: sessionPetugas.token,
        ID_Rumah: (selectedKK && selectedKK.ID_Rumah) || inputNoKK,
        ID_KK: (selectedKK && selectedKK.ID_KK) || inputNoKK,
        Nama_KK: document.getElementById('inputNamaKK').value.trim(),
        JALAN: document.getElementById('inputJalan').value.trim(),
        RT: document.getElementById('inputRT').value.trim(),
        RW: document.getElementById('inputRW').value.trim(),
        Lat: document.getElementById('inputLat').value.trim(),
        Lng: document.getElementById('inputLng').value.trim(),
        Catatan: document.getElementById('inputCatatan').value.trim(),
        Foto: fotoBase64
      };

  try {
    const res = await fetch(URL_API, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload)
    });
    const latNum = parseFloat(document.getElementById('inputLat').value.trim());
    const lngNum = parseFloat(document.getElementById('inputLng').value.trim());
    const recordLokal = {
      ID_KK: inputNoKK,
      NO_KK: inputNoKK,
      ID_Rumah: (selectedKK && selectedKK.ID_Rumah) || inputNoKK,
      Nama_KK: document.getElementById('inputNamaKK').value.trim() || inputNoKK,
      JALAN: document.getElementById('inputJalan').value.trim() || '-',
      RT: document.getElementById('inputRT').value.trim() || '-',
      RW: document.getElementById('inputRW').value.trim() || '-',
      Lat: !isNaN(latNum) ? latNum : '',
      Lng: !isNaN(lngNum) ? lngNum : '',
      Petugas: document.getElementById('inputPetugas').value.trim(),
      Foto: fotoBase64,
      Waktu: new Date().toLocaleString('id-ID')
    };
    APP_CONFIG.simpanUpdateLokal(recordLokal);

    const updateMarkerLokal = () => {
      APP_CONFIG.terapkanUpdateLokal(model);
      allKK = model.kkList;
      tampilkanDaftarKK(allKK);
      tampilkanSemuaMarker();
      if (!isNaN(latNum) && !isNaN(lngNum)) {
        map.setView([latNum, lngNum], 19);
      }
    };

    if (isLegacy) {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      localStorage.removeItem('sensus_public_payload_cache');
      updateMarkerLokal();
      tampilkanStatusSimpan('success', 'Data KK dan koordinat berhasil disimpan & ditampilkan di peta.');
      await muatDataPenugasan();
      updateMarkerLokal();
      return;
    }
    const data = await res.json();
    if (!data.ok) {
      tampilkanStatusSimpan('error', data.error || 'Gagal menyimpan perubahan.');
      return;
    }
    localStorage.removeItem('sensus_public_payload_cache');
    updateMarkerLokal();
    tampilkanStatusSimpan('success', data.message || 'Data berhasil diperbarui.');
    await muatDataPenugasan();
    updateMarkerLokal();
  } catch (err) {
    console.error(err);
    tampilkanStatusSimpan('error', 'Gagal menyimpan data. Periksa koneksi dan deployment Apps Script.');
  } finally {
    btn.disabled = false;
  }
};

const URL_API = APP_CONFIG.URL_API;
const KANTOR_DESA = APP_CONFIG.KANTOR_DESA;
const CACHE_KEY = 'sensus_public_payload_cache';
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 menit

const PLACEHOLDER_FOTO = "data:image/svg+xml;charset=UTF-8," + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200" viewBox="0 0 400 200"><rect fill="#f1f5f9" width="400" height="200"/><text fill="#64748b" font-family="sans-serif" font-size="14" font-weight="600" x="50%" y="50%" dominant-baseline="middle" text-anchor="middle">Foto Belum Tersedia / Belum Disetujui</text></svg>'
);

let model = { rumahById: {}, kkById: {}, kkList: [], pendudukList: [] };
let searchIndex = [];
let allKK = [];
let map = null, mapPopup = null, markerPopup = null;
let markersLayer = null;
let debounceTimer = null;
let dataSiap = false;

const buatTileSatelit = () => L.tileLayer(
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
  { maxZoom: 20, attribution: 'Citra Satelit &copy; Esri' }
);

const buatTileLabel = () => L.tileLayer(
  'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
  { maxZoom: 20, opacity: 0.85 }
);

document.addEventListener('DOMContentLoaded', () => {
  const inputEl = document.getElementById('searchData');
  const btnEl = document.getElementById('btnSearchData');

  if (btnEl) btnEl.addEventListener('click', cariDataUpdate);
  if (inputEl) {
    inputEl.addEventListener('input', () => {
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(cariDataUpdate, 100);
    });
    inputEl.addEventListener('keyup', e => {
      if (e.key === 'Enter') {
        clearTimeout(debounceTimer);
        cariDataUpdate();
      }
    });
  }

  initMap();
  loadDataDariCloud();
});

window.initMap = function() {
  map = L.map('map', {
    center: [KANTOR_DESA.lat, KANTOR_DESA.lng],
    zoom: 16,
    layers: [buatTileSatelit(), buatTileLabel()]
  });
  markersLayer = L.layerGroup().addTo(map);
  if (dataSiap) tampilkanSemuaMarker();
};

const bangunSearchIndex = () => {
  searchIndex = allKK.map(kk => {
    const rumah = model.rumahById[kk.ID_Rumah] || {};
    const anggotaText = (kk.anggota || [])
      .map(a => `${a.Nama || ''} ${a.ID_Penduduk || ''} ${a.NIK || ''}`)
      .join(' ');
    const hay = `${kk.Nama || ''} ${kk.ID_KK || ''} ${kk.ID_Rumah || ''} ${rumah.Dusun || ''} ${rumah.Alamat || ''} rt ${kk.RT} rw ${kk.RW} ${anggotaText}`.toLowerCase();
    return { kk, hay };
  });
};

const terapkanPayload = (payload) => {
  model = APP_CONFIG.bangunModelRelasional(payload);
  allKK = model.kkList;
  dataSiap = true;
  bangunSearchIndex();
  document.getElementById('statusCloud').innerText = `${allKK.length} KK · ${model.pendudukList.length} Jiwa`;

  // Jika pengguna sudah mengetik kata kunci saat data masih dimuat, langsung jalankan pencarian
  const currentKeyword = (document.getElementById('searchData')?.value || '').trim();
  if (currentKeyword.length >= 2) {
    cariDataUpdate();
  } else {
    tampilkanPromptCari();
  }

  if (map) tampilkanSemuaMarker();
};

const tampilkanPromptCari = () => {
  const hasilDiv = document.getElementById('hasilSearch');
  if (hasilDiv) {
    hasilDiv.innerHTML = `<p class="text-slate-400 text-center py-8 text-xs sm:text-sm">Ketik minimal 2 karakter (Nama, NIK, ID Penduduk, ID Rumah, atau Dusun) untuk menampilkan hasil pencarian.</p>`;
  }
};

const loadDataDariCloud = () => {
  try {
    const cached = JSON.parse(sessionStorage.getItem(CACHE_KEY) || 'null');
    if (cached && cached.ts && (Date.now() - cached.ts < CACHE_TTL_MS) && cached.payload) {
      terapkanPayload(cached.payload);
      return;
    }
  } catch (e) {
    // Abaikan error cache
  }

  document.getElementById('statusCloud').innerText = 'Memuat data...';
  fetch(URL_API)
    .then(res => res.json())
    .then(payload => {
      try {
        sessionStorage.setItem(CACHE_KEY, JSON.stringify({ ts: Date.now(), payload }));
      } catch (e) {
        // Abaikan jika melebihi kuota sessionStorage
      }
      terapkanPayload(payload);
    })
    .catch(err => {
      document.getElementById('statusCloud').innerText = 'Gagal memuat data';
      console.error(err);
    });
};

const tampilkanSemuaMarker = () => {
  if (!map || !markersLayer) return;
  markersLayer.clearLayers();
  Object.values(model.rumahById).forEach(rumah => {
    if (!rumah.terpetakan) return;
    const kkUtama = model.kkById[rumah.kkIds[0]];
    if (!kkUtama) return;
    const marker = L.circleMarker([rumah.Lat, rumah.Lng], {
      radius: 7,
      fillColor: '#166534',
      color: '#ffffff',
      weight: 1.5,
      fillOpacity: 0.92
    }).bindTooltip(`${kkUtama.Nama} (${rumah.Dusun})`);
    marker.on('click', () => tampilkanPopup(kkUtama));
    markersLayer.addLayer(marker);
  });
};

/**
 * Pencarian cepat & akurat menggunakan pre-built index (ID_Penduduk -> ID_KK -> ID_Rumah)
 */
const cariDataUpdate = () => {
  if (!dataSiap) return;
  const keyword = (document.getElementById('searchData').value || '').toLowerCase().trim();
  if (keyword.length < 2) {
    tampilkanPromptCari();
    return;
  }

  const terms = keyword.split(/\s+/).filter(Boolean);
  const hasil = [];

  for (let i = 0; i < searchIndex.length; i++) {
    const item = searchIndex[i];
    let cocokSemua = true;
    for (let t = 0; t < terms.length; t++) {
      if (item.hay.indexOf(terms[t]) === -1) {
        cocokSemua = false;
        break;
      }
    }
    if (cocokSemua) {
      const namaKKLower = (item.kk.Nama || '').toLowerCase();
      const anggotaCocok = (item.kk.anggota || []).find(a =>
        (a.Nama || '').toLowerCase().includes(keyword)
        || (a.ID_Penduduk || '').toLowerCase().includes(keyword)
        || (a.NIK || '').toLowerCase().includes(keyword)
      );
      let skor = 3;
      if (namaKKLower.startsWith(keyword)) skor = 0;
      else if (namaKKLower.includes(keyword)) skor = 1;
      else if (anggotaCocok) skor = 2;

      hasil.push({
        skor,
        data: Object.assign({}, item.kk, {
          _matchedPerson: anggotaCocok && anggotaCocok.Nama !== item.kk.Nama ? anggotaCocok.Nama : null
        })
      });
    }
  }

  hasil.sort((a, b) => a.skor - b.skor);

  if (hasil.length === 0) {
    document.getElementById('hasilSearch').innerHTML = `<p class="text-rose-700 text-center py-6 text-sm font-medium">Data penduduk atau rumah tidak ditemukan.</p>`;
    return;
  }

  tampilkanDaftarHasil(
    hasil.map(h => h.data),
    `Ditemukan ${hasil.length} KK (ditampilkan ${Math.min(hasil.length, 60)} teratas):`
  );
};

const tampilkanDaftarHasil = (daftar, judul) => {
  const hasilDiv = document.getElementById('hasilSearch');
  if (daftar.length === 0) {
    hasilDiv.innerHTML = `<p class="text-slate-400 text-center py-6">Belum ada data tersedia.</p>`;
    return;
  }

  const limit = daftar.slice(0, 60);
  let html = `<p class="font-semibold text-xs text-slate-600 mb-1 sticky top-0 bg-white py-1.5 px-2 border-b border-slate-200">${judul}</p>`;
  for (let i = 0; i < limit.length; i++) {
    const d = limit[i];
    const rumah = model.rumahById[d.ID_Rumah] || {};
    const statusMap = rumah.terpetakan
      ? `<span class="text-[11px] font-medium text-green-800 bg-green-50 border border-green-200 px-2 py-0.5 rounded">Terpetakan</span>`
      : `<span class="text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded">Belum dipetakan</span>`;
    const matchInfo = d._matchedPerson ? `<p class="text-xs text-green-800 font-medium">Cocok dengan: ${d._matchedPerson}</p>` : '';
    const btnPeta = rumah.terpetakan
      ? `<button type="button" onclick="event.stopPropagation(); fokusKePeta('${d.ID}')" class="text-xs font-semibold text-green-800 hover:underline cursor-pointer">Lihat di Peta</button>`
      : '';

    html += `<div class="p-2.5 hover:bg-slate-50 cursor-pointer transition space-y-1" onclick="klikHasilCariKK('${d.ID}')">
      <div class="flex items-start justify-between gap-2">
        <div>
          <p class="font-semibold text-slate-900">${d.Nama}</p>
          ${matchInfo}
        </div>
        ${statusMap}
      </div>
      <p class="text-slate-600 text-xs">${d.JALAN} · RT ${d.RT}/RW ${d.RW} · ${d.Jumlah} Jiwa · ID Rumah: ${d.ID_Rumah}</p>
      <div class="flex items-center gap-3 pt-0.5">
        <span class="text-xs font-medium text-slate-700 hover:underline">Ringkasan KK</span>
        <a href="detail-rumah.html?id=${encodeURIComponent(d.ID_Rumah || d.ID)}" onclick="event.stopPropagation()" class="text-xs font-semibold text-green-800 hover:underline">Detail Rumah</a>
        ${btnPeta}
      </div>
    </div>`;
  }
  hasilDiv.innerHTML = html;
};

const fokusKePeta = (id) => {
  if (!map) return;
  const d = model.kkById[id];
  if (!d) return;
  const rumah = model.rumahById[d.ID_Rumah];
  if (rumah && rumah.terpetakan) {
    map.setView([rumah.Lat, rumah.Lng], 19);
  }
};

const klikHasilCariKK = (id) => {
  const d = model.kkById[id];
  if (!d) return;
  tampilkanPopup(d);
  fokusKePeta(id);
};

const initMapPopup = (lat, lng) => {
  const validCoord = !isNaN(lat) && !isNaN(lng);
  const center = validCoord ? [lat, lng] : [KANTOR_DESA.lat, KANTOR_DESA.lng];
  const zoom = validCoord ? 19 : 16;
  if (!mapPopup) {
    mapPopup = L.map('mapPopup', {
      center,
      zoom,
      layers: [buatTileSatelit(), buatTileLabel()]
    });
  } else {
    mapPopup.setView(center, zoom);
  }
  if (markerPopup) {
    mapPopup.removeLayer(markerPopup);
    markerPopup = null;
  }
  if (validCoord) {
    markerPopup = L.circleMarker([lat, lng], {
      radius: 8,
      fillColor: '#ef4444',
      color: '#ffffff',
      weight: 2,
      fillOpacity: 1
    }).addTo(mapPopup);
  }
  setTimeout(() => mapPopup.invalidateSize(), 150);
};

const tampilkanPopup = (d) => {
  const rumah = model.rumahById[d.ID_Rumah] || {};
  const jarak = rumah.terpetakan
    ? APP_CONFIG.hitungJarak(rumah.Lat, rumah.Lng, KANTOR_DESA.lat, KANTOR_DESA.lng)
    : 'Belum dipetakan';
  const jmlKKRumah = rumah.kkIds ? rumah.kkIds.length : 1;

  document.getElementById('isiPopup').innerHTML = `
    <p><b>ID Rumah:</b> ${d.ID_Rumah || '-'}</p>
    <p><b>Kepala Keluarga:</b> ${d.Nama}</p>
    <p><b>No KK (Publik):</b> ${APP_CONFIG.sensorIdPublik(d['NO KK'])}</p>
    <p><b>Alamat / Dusun:</b> ${d.Alamat || '-'}, ${d.JALAN}</p>
    <p><b>RT / RW:</b> ${d.RT} / ${d.RW}</p>
    <p><b>Jumlah KK di Rumah:</b> ${jmlKKRumah} KK</p>
    <p><b>Jumlah Anggota:</b> ${d.Jumlah} jiwa (${d.L} L, ${d.P} P)</p>
    <p><b>Jarak ke Kantor Desa:</b> ${jarak}</p>
    <div class="pt-1.5">
      <a href="detail-rumah.html?id=${encodeURIComponent(d.ID_Rumah || d.ID)}" class="inline-block bg-green-800 hover:bg-green-900 text-white text-xs font-semibold px-3 py-1.5 rounded-md transition">
        Buka Halaman Detail Rumah &rarr;
      </a>
    </div>
  `;

  let htmlAnggota = '';
  d.anggota.forEach((a, i) => {
    htmlAnggota += `<tr>
      <td class="border-b border-slate-100 p-1.5 text-center">${i + 1}</td>
      <td class="border-b border-slate-100 p-1.5">${a.Nama || '-'}</td>
      <td class="border-b border-slate-100 p-1.5 font-mono">${APP_CONFIG.sensorIdPublik(a.NIK)}</td>
      <td class="border-b border-slate-100 p-1.5 text-center">${a.JENIS_KELAMIN || '-'}</td>
      <td class="border-b border-slate-100 p-1.5">${a.KEDUDUKAN_KELUARGA || '-'}</td>
    </tr>`;
  });
  document.getElementById('tabelAnggotaPopup').innerHTML = htmlAnggota;

  const fotoEl = document.getElementById('fotoPopup');
  fotoEl.onerror = () => { fotoEl.onerror = null; fotoEl.src = PLACEHOLDER_FOTO; };
  fotoEl.src = (rumah.Foto_Disetujui && rumah.Foto) ? rumah.Foto : PLACEHOLDER_FOTO;

  initMapPopup(parseFloat(rumah.Lat), parseFloat(rumah.Lng));
  document.getElementById('popupDetail').classList.remove('hidden');
  document.getElementById('popupDetail').classList.add('flex');
  if (mapPopup) setTimeout(() => mapPopup.invalidateSize(), 150);
};

const tutupPopup = () => {
  document.getElementById('popupDetail').classList.add('hidden');
  document.getElementById('popupDetail').classList.remove('flex');
};

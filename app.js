const URL_API = APP_CONFIG.URL_API;
const KANTOR_DESA = APP_CONFIG.KANTOR_DESA;

let allData = [];
let allKK = [];
let modelRelasional = { rumahById: {}, kkById: {}, kkList: [], pendudukList: [] };
let map, mapPopup, markerPopup;
let markersLayer = null;
let markerKantor = null;
let rwAktif = null;

const WARNA_HEX = {
  1: '#EF4444', 2: '#3B82F6', 3: '#10B981', 4: '#F59E0B',
  5: '#8B5CF6', 6: '#F97316', 7: '#EC4899', 8: '#06B6D4'
};

const hitungJarak = (lat1, lon1, lat2, lon2) => APP_CONFIG.hitungJarak(lat1, lon1, lat2, lon2);
const normalisasiDusun = (val) => APP_CONFIG.normalisasiDusun(val);
const sensorIdPublik = (val) => APP_CONFIG.sensorIdPublik(val);

const buatTileSatelit = () => L.tileLayer(
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
  { maxNativeZoom: 18, maxZoom: 21, attribution: 'Citra Satelit &copy; Esri' }
);

const buatTileLabel = () => L.tileLayer(
  'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
  { maxNativeZoom: 17, maxZoom: 21, opacity: 0.85 }
);

const buatTileOSM = () => L.tileLayer(
  'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
  { maxZoom: 19, attribution: '&copy; OpenStreetMap' }
);

document.addEventListener('DOMContentLoaded', () => {
  initMap();
});

window.initMap = function() {
  const satelit = buatTileSatelit();
  const label = buatTileLabel();
  const osm = buatTileOSM();

  map = L.map('map', {
    center: [KANTOR_DESA.lat, KANTOR_DESA.lng],
    zoom: 17,
    layers: [satelit, label]
  });

  L.control.layers(
    { 'Satelit (Google Earth)': satelit, 'Peta Jalan (OSM)': osm },
    { 'Label Wilayah': label },
    { position: 'topleft' }
  ).addTo(map);

  markersLayer = L.layerGroup().addTo(map);

  markerKantor = L.circleMarker([KANTOR_DESA.lat, KANTOR_DESA.lng], {
    radius: 9,
    fillColor: '#16a34a',
    color: '#ffffff',
    weight: 2.5,
    fillOpacity: 1
  }).addTo(map).bindTooltip('Kantor Desa Setiawangi');

  const input = document.getElementById('searchInput');
  if (input) {
    input.addEventListener('keydown', async (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      const q = input.value.trim();
      if (!q) return;
      try {
        const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(q + ' Tasikmalaya')}`);
        const places = await res.json();
        if (places && places.length > 0) {
          map.setView([parseFloat(places[0].lat), parseFloat(places[0].lon)], 18);
        }
      } catch (err) {
        console.error(err);
      }
    });
  }

  buatLegenda();
  loadDataDariCloud(false);
  document.getElementById('btnSyncDrive').onclick = () => loadDataDariCloud(true);
};

const buatLegenda = () => {
  const legend = L.control({ position: 'topright' });
  legend.onAdd = () => {
    const div = L.DomUtil.create('div', 'legenda');
    let html = `<div class="font-bold mb-1 text-center">LEGENDA RW</div>`;
    Object.keys(WARNA_HEX).forEach(rw => {
      html += `<div class="flex items-center gap-2 mb-1"><span class="w-3 h-3 rounded-full inline-block" style="background:${WARNA_HEX[rw]}"></span><span>RW ${rw}</span></div>`;
    });
    html += `<div class="flex items-center gap-2 mt-1 pt-1 border-t"><span class="w-3 h-3 rounded-full inline-block bg-green-600 border border-white"></span><span>Kantor Desa</span></div>`;
    div.innerHTML = html;
    return div;
  };
  legend.addTo(map);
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

const terapkanPayloadDashboard = (payload) => {
  modelRelasional = APP_CONFIG.terapkanUpdateLokal(APP_CONFIG.bangunModelRelasional(payload));
  allData = modelRelasional.pendudukList;
  allKK = modelRelasional.kkList;
  updateStatistik();
  buatTabelDusun();
  buatRingkasanUpdate();
  buatTabelRW();
  buatTabelRT();
  buatFilterRW();
  isiOpsiFilterPeta();
  tampilkanSemuaMarker();
  document.getElementById('statusCloud').innerText = `${allKK.length} KK · ${allData.length} Jiwa`;
};

const loadDataDariCloud = (paksaRefresh = false) => {
  const cached = !paksaRefresh ? APP_CONFIG.ambilCachePublik(10 * 60 * 1000) : null;
  if (cached) {
    terapkanPayloadDashboard(cached.payload);
    if (!cached.expired) return;
    document.getElementById('statusCloud').innerText = `${allKK.length} KK · Menyinkronkan...`;
  } else {
    document.getElementById('statusCloud').innerText = `Memuat data...`;
  }

  fetch(URL_API).then(res => res.json()).then(payload => {
    APP_CONFIG.simpanCachePublik(payload);
    terapkanPayloadDashboard(payload);
  }).catch(err => {
    if (!cached) {
      document.getElementById('statusCloud').innerText = `Gagal memuat data`;
    } else {
      document.getElementById('statusCloud').innerText = `${allKK.length} KK · ${allData.length} Jiwa`;
    }
    console.error(err);
  });
};

const updateStatistik = () => {
  let totalJiwa = allData.length;
  let totalL = allData.filter(d => (d.JENIS_KELAMIN || '').toUpperCase().trim() === 'LAKI-LAKI').length;
  let totalP = allData.filter(d => (d.JENIS_KELAMIN || '').toUpperCase().trim() === 'PEREMPUAN').length;
  const rumahUnik = new Set(allKK.map(k => k.ID_Rumah || k.ID));
  const sudahCoord = allKK.filter(k => !isNaN(parseFloat(k.Lat)) && !isNaN(parseFloat(k.Lng))).length;
  const belumCoord = allKK.length - sudahCoord;
  const persen = allKK.length > 0 ? Math.round((sudahCoord / allKK.length) * 100) : 0;

  document.getElementById('totalJiwa').innerText = totalJiwa.toLocaleString('id-ID');
  document.getElementById('totalL').innerText = totalL.toLocaleString('id-ID');
  document.getElementById('totalP').innerText = totalP.toLocaleString('id-ID');
  document.getElementById('totalKK').innerText = allKK.length.toLocaleString('id-ID');
  document.getElementById('totalRumah').innerText = rumahUnik.size.toLocaleString('id-ID');
  document.getElementById('sudahKoordinat').innerText = sudahCoord.toLocaleString('id-ID');
  document.getElementById('belumKoordinat').innerText = belumCoord.toLocaleString('id-ID');
  document.getElementById('persenKoordinat').innerText = `${persen}%`;
  document.getElementById('barKoordinat').style.width = `${persen}%`;
};

const buatTabelDusun = () => {
  const el = document.getElementById('tabelDusun');
  if (!el) return;
  const grouped = {};
  allKK.forEach(kk => {
    const dusun = normalisasiDusun(kk.JALAN);
    if (!grouped[dusun]) grouped[dusun] = { kk: 0, l: 0, p: 0, jiwa: 0, terpetakan: 0 };
    grouped[dusun].kk += 1;
    grouped[dusun].l += kk.L;
    grouped[dusun].p += kk.P;
    grouped[dusun].jiwa += kk.Jumlah;
    if (!isNaN(parseFloat(kk.Lat)) && !isNaN(parseFloat(kk.Lng))) {
      grouped[dusun].terpetakan += 1;
    }
  });
  const keys = Object.keys(grouped).sort((a, b) => grouped[b].jiwa - grouped[a].jiwa);
  if (keys.length === 0) {
    el.innerHTML = `<p class="text-sm text-slate-400 text-center py-6">Belum ada data dusun.</p>`;
    return;
  }
  let html = '<table class="w-full text-xs sm:text-sm border border-slate-200"><thead class="bg-slate-100 text-slate-700"><tr><th class="border-b border-slate-200 p-2.5 text-left">Dusun / Kampung</th><th class="border-b border-slate-200 p-2.5 text-center">KK</th><th class="border-b border-slate-200 p-2.5 text-center text-sky-700">L</th><th class="border-b border-slate-200 p-2.5 text-center text-rose-700">P</th><th class="border-b border-slate-200 p-2.5 text-center">Jiwa</th><th class="border-b border-slate-200 p-2.5 text-center">Terpetakan</th></tr></thead><tbody class="divide-y divide-slate-100">';
  keys.forEach(dusun => {
    const g = grouped[dusun];
    html += `<tr class="hover:bg-slate-50"><td class="p-2.5 font-semibold text-slate-800">${dusun}</td><td class="p-2.5 text-center tabular-nums">${g.kk}</td><td class="p-2.5 text-center text-sky-700 tabular-nums">${g.l}</td><td class="p-2.5 text-center text-rose-700 tabular-nums">${g.p}</td><td class="p-2.5 text-center font-bold tabular-nums">${g.jiwa}</td><td class="p-2.5 text-center tabular-nums"><span class="px-2 py-0.5 rounded-full text-xs font-medium bg-green-50 text-green-800">${g.terpetakan}/${g.kk}</span></td></tr>`;
  });
  html += '</tbody></table>';
  el.innerHTML = html;
};

const buatRingkasanUpdate = () => {
  const el = document.getElementById('ringkasanUpdate');
  if (!el) return;
  const terupdate = allKK.filter(k =>
    k.terpetakan && ((k.Waktu && k.Waktu !== '-') || (k.Petugas && k.Petugas !== '-'))
  );
  const petugasUnik = [...new Set(terupdate.map(k => (k.Petugas || '').trim()).filter(Boolean))];
  const terbaru = terupdate.slice(-4).reverse();

  let html = `
    <div class="grid grid-cols-2 gap-2.5">
      <div class="bg-slate-50 border border-slate-200 rounded-md p-2.5">
        <p class="text-[11px] text-slate-500">KK Terverifikasi</p>
        <p class="text-lg font-bold text-slate-900 tabular-nums">${terupdate.length}</p>
      </div>
      <div class="bg-slate-50 border border-slate-200 rounded-md p-2.5">
        <p class="text-[11px] text-slate-500">Petugas Aktif</p>
        <p class="text-lg font-bold text-slate-900 tabular-nums">${petugasUnik.length}</p>
      </div>
    </div>
  `;

  if (terbaru.length === 0) {
    html += `<p class="text-xs text-slate-400 pt-2">Belum ada riwayat pembaruan lapangan yang tercatat.</p>`;
  } else {
    html += `<div class="pt-1"><p class="text-xs font-semibold text-slate-700 mb-2">Pembaruan Terbaru</p><ul class="space-y-2">`;
    terbaru.forEach(item => {
      html += `<li class="text-xs border border-slate-100 bg-slate-50 rounded-md p-2">
        <p class="font-semibold text-slate-800 truncate">${item.Nama}</p>
        <p class="text-slate-500">${normalisasiDusun(item.JALAN)} · RT ${item.RT}/RW ${item.RW}</p>
        <p class="text-[11px] text-slate-400 mt-0.5">Petugas: ${item.Petugas || '-'} · ${item.Waktu || '-'}</p>
      </li>`;
    });
    html += `</ul></div>`;
  }
  el.innerHTML = html;
};

const buatFilterRW = () => {
  let rwUnik = [...new Set(allKK.map(d => parseInt(d.RW)).filter(Boolean))].sort((a, b) => a - b);
  let html = '';
  rwUnik.forEach(rw => {
    let jmlKK = allKK.filter(k => parseInt(k.RW) === rw).length;
    html += `<button id="btnRW${rw}" onclick="filterByRW(${rw})" class="text-white text-xs px-2 py-1 rounded font-bold cursor-pointer" style="background:${WARNA_HEX[rw] || '#166534'}">RW ${rw} <span class="bg-white px-1 rounded" style="color:${WARNA_HEX[rw] || '#166534'}">${jmlKK}</span></button>`;
  });
  document.getElementById('filterRW').innerHTML = html;
};

const clearMarkers = () => {
  if (markersLayer) markersLayer.clearLayers();
};

const highlightRW = (rw) => {
  document.querySelectorAll('#tabelRW tbody tr').forEach(tr => tr.classList.remove('barang-aktif'));
  document.querySelectorAll('#filterRW button').forEach(btn => btn.classList.remove('ring-2', 'ring-yellow-400'));
  if (rw) {
    let tr = document.getElementById(`rowRW${rw}`);
    if (tr) tr.classList.add('barang-aktif');
    let btn = document.getElementById(`btnRW${rw}`);
    if (btn) btn.classList.add('ring-2', 'ring-yellow-400');
  }
};

const isiOpsiFilterPeta = () => {
  const rumahList = Object.values(modelRelasional.rumahById || {});
  const dusunUnik = [...new Set(rumahList.map(r => r.Dusun).filter(Boolean))].sort();
  const rwUnik = [...new Set(rumahList.map(r => parseInt(r.RW)).filter(Boolean))].sort((a, b) => a - b);
  const rtUnik = [...new Set(rumahList.map(r => parseInt(r.RT)).filter(Boolean))].sort((a, b) => a - b);

  const elDusun = document.getElementById('filterDusun');
  const elRW = document.getElementById('filterRWSelect');
  const elRT = document.getElementById('filterRTSelect');
  const elStatus = document.getElementById('filterStatusMap');

  if (elDusun) {
    elDusun.innerHTML = '<option value="">Semua Dusun</option>' + dusunUnik.map(d => `<option value="${d}">${d}</option>`).join('');
    elDusun.onchange = terapkanFilterPeta;
  }
  if (elRW) {
    elRW.innerHTML = '<option value="">Semua RW</option>' + rwUnik.map(rw => `<option value="${rw}">RW ${rw}</option>`).join('');
    elRW.onchange = terapkanFilterPeta;
  }
  if (elRT) {
    elRT.innerHTML = '<option value="">Semua RT</option>' + rtUnik.map(rt => `<option value="${rt}">RT ${rt}</option>`).join('');
    elRT.onchange = terapkanFilterPeta;
  }
  if (elStatus) {
    elStatus.onchange = terapkanFilterPeta;
  }
};

const terapkanFilterPeta = () => {
  clearMarkers();
  const dusunVal = (document.getElementById('filterDusun')?.value || '').trim();
  const rwVal = (document.getElementById('filterRWSelect')?.value || '').trim();
  const rtVal = (document.getElementById('filterRTSelect')?.value || '').trim();
  const statusVal = (document.getElementById('filterStatusMap')?.value || 'semua').trim();

  rwAktif = rwVal ? parseInt(rwVal) : null;
  highlightRW(rwAktif);

  const daftarRumah = Object.values(modelRelasional.rumahById || {}).filter(r => {
    if (dusunVal && r.Dusun !== dusunVal) return false;
    if (rwVal && parseInt(r.RW) !== parseInt(rwVal)) return false;
    if (rtVal && parseInt(r.RT) !== parseInt(rtVal)) return false;
    if (statusVal === 'terpetakan' && !r.terpetakan) return false;
    if (statusVal === 'belum' && r.terpetakan) return false;
    return true;
  });

  const coordsList = [];
  let jumlahMarker = 0;
  const belumList = [];

  daftarRumah.forEach(rumah => {
    const kkUtama = modelRelasional.kkById[rumah.kkIds[0]];
    if (!kkUtama) return;
    if (rumah.terpetakan) {
      const rwNum = parseInt(rumah.RW);
      const marker = L.circleMarker([rumah.Lat, rumah.Lng], {
        radius: 7,
        fillColor: WARNA_HEX[rwNum] || '#EF4444',
        color: '#ffffff',
        weight: 1.5,
        fillOpacity: 0.92
      }).bindTooltip(`${kkUtama.Nama} (${rumah.kkIds.length} KK)`);
      marker.on('click', () => tampilkanPopup(kkUtama));
      markersLayer.addLayer(marker);
      coordsList.push([rumah.Lat, rumah.Lng]);
      jumlahMarker += 1;
    } else {
      belumList.push({ rumah, kkUtama });
    }
  });

  if (jumlahMarker > 0 && (dusunVal || rwVal || rtVal)) {
    map.fitBounds(coordsList, { padding: [30, 30], maxZoom: 19 });
  }

  const infoEl = document.getElementById('infoFilterPeta');
  if (infoEl) {
    infoEl.innerText = `Menampilkan ${jumlahMarker} titik terpetakan · ${belumList.length} belum dipetakan`;
  }

  const panelBelum = document.getElementById('panelBelumTerpetakan');
  const listBelum = document.getElementById('listBelumTerpetakan');
  if (panelBelum && listBelum) {
    if (statusVal === 'belum' && belumList.length > 0) {
      panelBelum.classList.remove('hidden');
      listBelum.innerHTML = belumList.slice(0, 60).map(({ rumah, kkUtama }) => `
        <a href="detail-rumah.html?id=${encodeURIComponent(rumah.ID_Rumah)}" class="block bg-white border border-slate-200 hover:border-green-700 rounded-md p-2.5 transition">
          <p class="font-semibold text-slate-900 truncate">${kkUtama.Nama}</p>
          <p class="text-slate-500">${rumah.Dusun} · RT ${rumah.RT}/RW ${rumah.RW}</p>
          <p class="text-[11px] font-mono text-amber-700 mt-0.5">ID: ${rumah.ID_Rumah} (Belum dipetakan)</p>
        </a>
      `).join('');
    } else {
      panelBelum.classList.add('hidden');
      listBelum.innerHTML = '';
    }
  }
};

const tampilkanSemuaMarker = () => {
  if (document.getElementById('filterDusun')) document.getElementById('filterDusun').value = '';
  if (document.getElementById('filterRWSelect')) document.getElementById('filterRWSelect').value = '';
  if (document.getElementById('filterRTSelect')) document.getElementById('filterRTSelect').value = '';
  if (document.getElementById('filterStatusMap')) document.getElementById('filterStatusMap').value = 'semua';
  terapkanFilterPeta();
};

const filterByRW = (rw) => {
  if (document.getElementById('filterRWSelect')) {
    document.getElementById('filterRWSelect').value = String(rw);
  }
  terapkanFilterPeta();
};

const buatTabelRW = () => {
  let grouped = {};
  allKK.forEach(r => {
    let key = `RW ${r.RW}`;
    if (!grouped[key]) grouped[key] = { jiwa: 0, l: 0, p: 0, rw: r.RW };
    grouped[key].jiwa += r.Jumlah;
    grouped[key].l += r.L;
    grouped[key].p += r.P;
  });
  let labels = Object.keys(grouped).sort((a, b) => parseInt(a.split(' ')[1]) - parseInt(b.split(' ')[1]));
  let html = '<table class="w-full text-sm border"><thead class="bg-green-100"><tr><th class="border p-2">RW</th><th class="border p-2">L</th><th class="border p-2">P</th><th class="border p-2">Total</th></tr></thead><tbody>';
  labels.forEach(l => {
    let noRW = grouped[l].rw;
    html += `<tr id="rowRW${parseInt(noRW)}" class="cursor-pointer hover:bg-gray-100" onclick="filterByRW(${parseInt(noRW)})"><td class="border p-2 text-center font-bold"><span class="inline-block w-3 h-3 rounded-full mr-1" style="background:${WARNA_HEX[parseInt(noRW)] || '#166534'}"></span>${l}</td><td class="border p-2 text-center text-blue-700">${grouped[l].l}</td><td class="border p-2 text-center text-pink-700">${grouped[l].p}</td><td class="border p-2 text-center font-bold">${grouped[l].jiwa}</td></tr>`;
  });
  html += '</tbody></table>';
  document.getElementById('tabelRW').innerHTML = html;
};

const buatTabelRT = () => {
  let rtPerRW = {};
  allKK.forEach(d => {
    let rw = d.RW;
    let rt = parseInt(d.RT);
    if (!rtPerRW[rw]) rtPerRW[rw] = 0;
    if (rt > rtPerRW[rw]) rtPerRW[rw] = rt;
  });
  let html = '<table class="w-full text-xs border"><thead class="bg-blue-100 sticky top-0"><tr><th class="border p-1">RT/RW</th><th class="border p-1 text-blue-700">L</th><th class="border p-1 text-pink-700">P</th><th class="border p-1">Total</th></tr></thead><tbody>';
  Object.keys(rtPerRW).sort((a, b) => a - b).forEach(rw => {
    for (let rt = 1; rt <= rtPerRW[rw]; rt++) {
      let dataRT = allKK.filter(d => parseInt(d.RT) === rt && d.RW === rw);
      let total = dataRT.reduce((sum, d) => sum + d.Jumlah, 0);
      let l = dataRT.reduce((sum, d) => sum + d.L, 0);
      let p = dataRT.reduce((sum, d) => sum + d.P, 0);
      html += `<tr><td class="border p-1 text-center font-bold">RT ${rt}/RW ${rw}</td><td class="border p-1 text-center text-blue-700">${l}</td><td class="border p-1 text-center text-pink-700">${p}</td><td class="border p-1 text-center font-bold">${total}</td></tr>`;
    }
  });
  html += '</tbody></table>';
  document.getElementById('tabelRT').innerHTML = html;
};

const tampilkanPopup = (d) => {
  const rumah = (modelRelasional.rumahById && modelRelasional.rumahById[d.ID_Rumah]) || {};
  const kkDiRumah = (rumah.kkIds || [d.ID]).map(id => modelRelasional.kkById[id]).filter(Boolean);
  const totalAnggotaRumah = kkDiRumah.reduce((s, k) => s + k.Jumlah, 0);
  const semuaAnggota = kkDiRumah.flatMap(k => k.anggota);
  const namaKepalaGabungan = kkDiRumah.map(k => k.Nama).join(', ') || d.Nama;

  let jarak = "Belum dipetakan";
  let linkEarth = "";
  if (d.Lat && d.Lng) {
    jarak = hitungJarak(parseFloat(d.Lat), parseFloat(d.Lng), KANTOR_DESA.lat, KANTOR_DESA.lng);
    linkEarth = `<a href="https://earth.google.com/web/@${d.Lat},${d.Lng},100a,400d,35y,0h,0t,0r" target="_blank" rel="noopener" class="inline-block border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold px-3 py-1.5 rounded-md transition">Buka di Google Earth &nearr;</a>`;
  }
  const linkDetail = `detail-rumah.html?id=${encodeURIComponent(d.ID_Rumah || d.ID)}`;
  document.getElementById('isiPopup').innerHTML = `<p><b>ID Rumah:</b> ${d.ID_Rumah || d.ID}</p><p><b>Kepala Keluarga:</b> ${namaKepalaGabungan}</p><p><b>Jumlah KK di Rumah:</b> ${kkDiRumah.length} KK (${totalAnggotaRumah} jiwa)</p><p><b>No KK (Publik):</b> ${sensorIdPublik(d['NO KK'])}</p><p><b>Alamat/Dusun:</b> ${normalisasiDusun(d.JALAN)}</p><p><b>RT/RW:</b> ${d.RT}/${d.RW}</p><p class="bg-amber-50 border border-amber-200 p-1.5 rounded text-xs"><b>Jarak ke Kantor Desa:</b> ${jarak}</p><div class="pt-1 flex flex-wrap gap-2"><a href="${linkDetail}" class="inline-block bg-green-800 hover:bg-green-900 text-white text-xs font-semibold px-3 py-1.5 rounded-md transition">Buka Halaman Detail Rumah &rarr;</a>${linkEarth}</div>`;
  let htmlAnggota = '';
  semuaAnggota.forEach((a, i) => {
    htmlAnggota += `<tr><td class="border-b border-slate-100 p-1.5 text-center">${i + 1}</td><td class="border-b border-slate-100 p-1.5">${a.Nama || a.NAMA_LENGKAP || '-'}</td><td class="border-b border-slate-100 p-1.5 font-mono">${sensorIdPublik(a.NIK)}</td><td class="border-b border-slate-100 p-1.5 text-center">${a.JENIS_KELAMIN || '-'}</td><td class="border-b border-slate-100 p-1.5">${a.KEDUDUKAN_KELUARGA || '-'}</td></tr>`;
  });
  document.getElementById('tabelAnggotaPopup').innerHTML = htmlAnggota;

  const fotoEl = document.getElementById('fotoPopup');
  const placeholderFoto = "data:image/svg+xml;charset=UTF-8," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200" viewBox="0 0 400 200"><rect fill="#f3f4f6" width="400" height="200"/><text fill="#9ca3af" font-family="sans-serif" font-size="16" font-weight="bold" x="50%" y="50%" dominant-baseline="middle" text-anchor="middle">Tidak Ada Foto</text></svg>');
  fotoEl.onerror = () => { fotoEl.onerror = null; fotoEl.src = placeholderFoto; };
  fotoEl.src = d.Foto ? d.Foto : placeholderFoto;

  document.getElementById('popupDetail').classList.remove('hidden');
  document.getElementById('popupDetail').classList.add('flex');
  initMapPopup(parseFloat(d.Lat), parseFloat(d.Lng));
};

const tutupPopup = () => {
  document.getElementById('popupDetail').classList.add('hidden');
  document.getElementById('popupDetail').classList.remove('flex');
};

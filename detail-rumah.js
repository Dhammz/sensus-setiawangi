const URL_API = APP_CONFIG.URL_API;
const KANTOR_DESA = APP_CONFIG.KANTOR_DESA;

const PLACEHOLDER_FOTO = "data:image/svg+xml;charset=UTF-8," + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="220" viewBox="0 0 400 220"><rect fill="#f1f5f9" width="400" height="220"/><text fill="#64748b" font-family="sans-serif" font-size="14" font-weight="600" x="50%" y="50%" dominant-baseline="middle" text-anchor="middle">Foto Belum Tersedia / Belum Disetujui</text></svg>'
);

let map = null;
let marker = null;

document.addEventListener('DOMContentLoaded', () => {
  initMap();
});

window.initMap = function() {
  const satelit = L.tileLayer(
    'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    { maxNativeZoom: 18, maxZoom: 21, attribution: 'Citra Satelit &copy; Esri' }
  );
  const label = L.tileLayer(
    'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
    { maxNativeZoom: 17, maxZoom: 21, opacity: 0.85 }
  );
  map = L.map('map', {
    center: [KANTOR_DESA.lat, KANTOR_DESA.lng],
    zoom: 16,
    layers: [satelit, label]
  });
  muatDetailRumah();
};

const muatDetailRumah = () => {
  const params = new URLSearchParams(window.location.search);
  const idRumah = (params.get('id') || '').trim();

  if (!idRumah) {
    tampilkanError('Parameter ID Rumah tidak ditemukan pada URL.');
    return;
  }

  document.getElementById('badgeIdRumah').innerText = `ID Rumah: ${idRumah}`;
  document.getElementById('statusCloud').innerText = 'Memuat data...';

  fetch(URL_API)
    .then(res => res.json())
    .then(payload => {
      const model = APP_CONFIG.terapkanUpdateLokal(APP_CONFIG.bangunModelRelasional(payload));
      const rumah = model.rumahById[idRumah];

      if (!rumah) {
        tampilkanError(`Rumah dengan ID "${idRumah}" tidak ditemukan atau tidak tersedia untuk publik.`);
        document.getElementById('statusCloud').innerText = 'Tidak ditemukan';
        return;
      }

      const kkList = rumah.kkIds.map(id => model.kkById[id]).filter(Boolean);
      const totalJiwa = kkList.reduce((acc, k) => acc + k.Jumlah, 0);
      const namaKepalaList = kkList.map(k => k.Nama).join(', ') || '-';

      document.getElementById('statusCloud').innerText = `${kkList.length} KK · ${totalJiwa} Jiwa`;
      document.getElementById('jmlKKRumah').innerText = kkList.length;
      document.getElementById('jmlJiwaRumah').innerText = totalJiwa;

      const jarak = rumah.terpetakan
        ? APP_CONFIG.hitungJarak(rumah.Lat, rumah.Lng, KANTOR_DESA.lat, KANTOR_DESA.lng)
        : 'Belum dipetakan';
      const teksKoordinat = rumah.terpetakan ? `${rumah.Lat}, ${rumah.Lng}` : 'Belum tersedia';

      document.getElementById('infoRumah').innerHTML = `
        <div class="grid grid-cols-3 gap-2 py-1 border-b border-slate-100"><span class="text-slate-500">ID Rumah</span><span class="col-span-2 font-mono font-semibold">${rumah.ID_Rumah}</span></div>
        <div class="grid grid-cols-3 gap-2 py-1 border-b border-slate-100"><span class="text-slate-500">Kepala Keluarga</span><span class="col-span-2 font-semibold text-slate-900">${namaKepalaList}</span></div>
        <div class="grid grid-cols-3 gap-2 py-1 border-b border-slate-100"><span class="text-slate-500">Alamat</span><span class="col-span-2">${rumah.Alamat}</span></div>
        <div class="grid grid-cols-3 gap-2 py-1 border-b border-slate-100"><span class="text-slate-500">Dusun</span><span class="col-span-2">${rumah.Dusun}</span></div>
        <div class="grid grid-cols-3 gap-2 py-1 border-b border-slate-100"><span class="text-slate-500">RT / RW</span><span class="col-span-2">RT ${rumah.RT} / RW ${rumah.RW}</span></div>
        <div class="grid grid-cols-3 gap-2 py-1 border-b border-slate-100"><span class="text-slate-500">Koordinat</span><span class="col-span-2 font-mono text-xs">${teksKoordinat}</span></div>
        <div class="grid grid-cols-3 gap-2 py-1"><span class="text-slate-500">Jarak Kantor</span><span class="col-span-2">${jarak}</span></div>
      `;

      const fotoEl = document.getElementById('fotoRumah');
      fotoEl.onerror = () => { fotoEl.onerror = null; fotoEl.src = PLACEHOLDER_FOTO; };
      fotoEl.src = (rumah.Foto_Disetujui && rumah.Foto) ? rumah.Foto : PLACEHOLDER_FOTO;

      const statusEl = document.getElementById('statusKoordinat');
      if (rumah.terpetakan) {
        statusEl.innerText = 'Terpetakan';
        statusEl.className = 'text-xs font-medium px-2.5 py-0.5 rounded bg-green-50 text-green-800 border border-green-200';
        map.setView([rumah.Lat, rumah.Lng], 19);
        if (marker) map.removeLayer(marker);
        marker = L.circleMarker([rumah.Lat, rumah.Lng], {
          radius: 8,
          fillColor: '#166534',
          color: '#ffffff',
          weight: 2,
          fillOpacity: 1
        }).addTo(map).bindTooltip(`Rumah ${rumah.ID_Rumah}`);
      } else {
        statusEl.innerText = 'Belum dipetakan';
        statusEl.className = 'text-xs font-medium px-2.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200';
      }

      renderDaftarKK(kkList);
    })
    .catch(err => {
      console.error(err);
      tampilkanError('Gagal mengambil data dari server Google Sheets.');
      document.getElementById('statusCloud').innerText = 'Gagal memuat';
    });
};

const renderDaftarKK = (kkList) => {
  const container = document.getElementById('daftarKKRumah');
  if (kkList.length === 0) {
    container.innerHTML = `<div class="bg-white rounded-lg border border-slate-200 p-6 text-center text-sm text-slate-400">Belum ada Kartu Keluarga terdaftar pada rumah ini.</div>`;
    return;
  }

  let html = '';
  kkList.forEach((kk, idx) => {
    let rowsHtml = '';
    kk.anggota.forEach((a, i) => {
      rowsHtml += `<tr class="hover:bg-slate-50">
        <td class="p-2.5 text-center border-b border-slate-100">${i + 1}</td>
        <td class="p-2.5 font-medium text-slate-900 border-b border-slate-100">${a.Nama || '-'}</td>
        <td class="p-2.5 font-mono text-slate-600 border-b border-slate-100">${APP_CONFIG.sensorIdPublik(a.NIK)}</td>
        <td class="p-2.5 text-center border-b border-slate-100">${a.JENIS_KELAMIN || '-'}</td>
        <td class="p-2.5 border-b border-slate-100">${a.KEDUDUKAN_KELUARGA || '-'}</td>
      </tr>`;
    });

    html += `
      <div class="bg-white rounded-lg border border-slate-200 overflow-hidden">
        <div class="px-5 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
          <div>
            <p class="text-xs text-slate-500">Kartu Keluarga #${idx + 1} · No. KK: <span class="font-mono">${APP_CONFIG.sensorIdPublik(kk['NO KK'])}</span></p>
            <h3 class="text-sm sm:text-base font-bold text-slate-900">Kepala Keluarga: ${kk.Nama}</h3>
          </div>
          <span class="text-xs font-medium bg-green-50 text-green-800 border border-green-200 px-2.5 py-0.5 rounded-full">
            ${kk.Jumlah} Anggota (${kk.L} L · ${kk.P} P)
          </span>
        </div>
        <div class="overflow-x-auto custom-scroll">
          <table class="w-full text-xs sm:text-sm">
            <thead class="bg-slate-100 text-slate-700">
              <tr>
                <th class="p-2.5 border-b border-slate-200 text-center w-12">No</th>
                <th class="p-2.5 border-b border-slate-200 text-left">Nama Anggota</th>
                <th class="p-2.5 border-b border-slate-200 text-left">NIK (Publik)</th>
                <th class="p-2.5 border-b border-slate-200 text-center">Jenis Kelamin</th>
                <th class="p-2.5 border-b border-slate-200 text-left">Hubungan Keluarga</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        </div>
      </div>
    `;
  });

  container.innerHTML = html;
};

const tampilkanError = (pesan) => {
  document.getElementById('pesanError').innerText = pesan;
  document.getElementById('stateError').classList.remove('hidden');
  document.getElementById('kontenDetail').classList.add('hidden');
};

const URL_API = APP_CONFIG.URL_API;
const ADMIN_SESSION_KEY = 'sensus_admin_session';

let adminSession = null;
let adminData = { petugas: [], penugasan: [], rumah: [], riwayat: [] };

document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('formLoginAdmin').addEventListener('submit', handleLoginAdmin);
  document.getElementById('btnLogoutAdmin').onclick = handleLogoutAdmin;
  document.getElementById('btnRefreshAdmin').onclick = muatDataAdmin;
  document.getElementById('formTambahPetugas').addEventListener('submit', handleTambahPetugas);
  document.getElementById('formTambahPenugasan').addEventListener('submit', handleTambahPenugasan);
  document.getElementById('cariRumahAdmin').addEventListener('input', renderTabelRumah);

  pulihkanSesiAdmin();
});

const pulihkanSesiAdmin = () => {
  try {
    const saved = JSON.parse(sessionStorage.getItem(ADMIN_SESSION_KEY) || 'null');
    if (saved && saved.token && saved.petugas && String(saved.petugas.Role || '').toUpperCase() === 'ADMIN') {
      if (!saved.expired || new Date(saved.expired).getTime() > Date.now()) {
        adminSession = saved;
        tampilkanWorkspaceAdmin();
        muatDataAdmin();
        return;
      }
    }
  } catch (err) {
    console.error(err);
  }
  tampilkanLoginAdmin();
};

const tampilkanLoginAdmin = () => {
  document.getElementById('panelLoginAdmin').classList.remove('hidden');
  document.getElementById('panelKerjaAdmin').classList.add('hidden');
  document.getElementById('statusCloud').innerText = 'Menunggu login admin';
};

const tampilkanWorkspaceAdmin = () => {
  document.getElementById('panelLoginAdmin').classList.add('hidden');
  document.getElementById('panelKerjaAdmin').classList.remove('hidden');
  const p = adminSession.petugas;
  document.getElementById('infoAdminAktif').innerText = `${p.Nama_Petugas} (${p.ID_Sensus})`;
};

const setStatusLoginAdmin = (tipe, pesan) => {
  const el = document.getElementById('statusLoginAdmin');
  if (!pesan) {
    el.className = 'hidden text-xs font-medium px-3 py-2 rounded-md';
    el.innerText = '';
    return;
  }
  const style = tipe === 'error'
    ? 'bg-rose-50 text-rose-800 border border-rose-200'
    : 'bg-sky-50 text-sky-800 border border-sky-200';
  el.className = `text-xs font-medium px-3 py-2 rounded-md ${style}`;
  el.innerText = pesan;
};

const setStatusAksiAdmin = (tipe, pesan) => {
  const el = document.getElementById('statusAksiAdmin');
  if (!pesan) {
    el.className = 'hidden text-sm font-medium px-4 py-2.5 rounded-md';
    el.innerText = '';
    return;
  }
  const style = tipe === 'error'
    ? 'bg-rose-50 text-rose-800 border border-rose-200'
    : 'bg-green-50 text-green-800 border border-green-200';
  el.className = `text-sm font-medium px-4 py-2.5 rounded-md ${style}`;
  el.innerText = pesan;
};

const handleLoginAdmin = async (e) => {
  e.preventDefault();
  const id_sensus = document.getElementById('adminIdSensus').value.trim();
  const pin = document.getElementById('adminPin').value.trim();
  const btn = document.getElementById('btnLoginAdmin');

  btn.disabled = true;
  setStatusLoginAdmin('info', 'Memverifikasi akun Admin...');
  try {
    const res = await fetch(URL_API, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'login_petugas', id_sensus, pin })
    });
    const data = await res.json();
    if (!data.ok) {
      setStatusLoginAdmin('error', data.error || 'Login gagal.');
      return;
    }
    if (String(data.petugas.Role || '').toUpperCase() !== 'ADMIN') {
      setStatusLoginAdmin('error', 'Akun ini tidak memiliki hak akses ADMIN.');
      return;
    }
    adminSession = { token: data.token, expired: data.expired, petugas: data.petugas };
    sessionStorage.setItem(ADMIN_SESSION_KEY, JSON.stringify(adminSession));
    setStatusLoginAdmin('', '');
    tampilkanWorkspaceAdmin();
    muatDataAdmin();
  } catch (err) {
    console.error(err);
    setStatusLoginAdmin('error', 'Gagal terhubung ke server Apps Script.');
  } finally {
    btn.disabled = false;
  }
};

const handleLogoutAdmin = () => {
  adminSession = null;
  sessionStorage.removeItem(ADMIN_SESSION_KEY);
  tampilkanLoginAdmin();
};

const muatDataAdmin = async () => {
  if (!adminSession) return;
  document.getElementById('statusCloud').innerText = 'Memuat data admin...';
  try {
    const res = await fetch(URL_API, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'admin_bundle', token: adminSession.token })
    });
    const data = await res.json();
    if (!data.ok) {
      handleLogoutAdmin();
      setStatusLoginAdmin('error', data.error || 'Sesi kedaluwarsa.');
      return;
    }
    adminData = data;
    document.getElementById('statusCloud').innerText = `${data.petugas.length} Petugas · ${data.rumah.length} Rumah`;
    renderTabelPetugas();
    renderTabelPenugasan();
    renderTabelRumah();
    renderTabelRiwayat();
  } catch (err) {
    console.error(err);
    document.getElementById('statusCloud').innerText = 'Gagal memuat data';
  }
};

const renderTabelPetugas = () => {
  const tbody = document.getElementById('tabelPetugasAdmin');
  if (!adminData.petugas.length) {
    tbody.innerHTML = `<tr><td colspan="5" class="p-4 text-center text-slate-400">Belum ada petugas terdaftar.</td></tr>`;
    return;
  }
  tbody.innerHTML = adminData.petugas.map(p => {
    const aktif = String(p.Status_Aktif || '').toUpperCase() === 'AKTIF';
    const nextStatus = aktif ? 'NONAKTIF' : 'AKTIF';
    return `<tr>
      <td class="p-2 font-mono font-semibold">${p.ID_Sensus}</td>
      <td class="p-2">${p.Nama_Petugas}</td>
      <td class="p-2 text-center">${p.Role}</td>
      <td class="p-2 text-center"><span class="px-2 py-0.5 rounded text-[11px] font-medium ${aktif ? 'bg-green-50 text-green-800' : 'bg-slate-100 text-slate-600'}">${p.Status_Aktif}</span></td>
      <td class="p-2 text-center">
        <button type="button" onclick="toggleStatusPetugas('${p.ID_Sensus}', '${nextStatus}')" class="text-green-800 hover:underline font-medium cursor-pointer">
          Ubah ke ${nextStatus}
        </button>
      </td>
    </tr>`;
  }).join('');
};

const toggleStatusPetugas = async (id_sensus, status_aktif) => {
  try {
    const res = await fetch(URL_API, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'admin_upsert_petugas', token: adminSession.token, id_sensus, status_aktif })
    });
    const data = await res.json();
    setStatusAksiAdmin(data.ok ? 'success' : 'error', data.message || data.error);
    if (data.ok) muatDataAdmin();
  } catch (err) {
    setStatusAksiAdmin('error', 'Gagal memperbarui status petugas.');
  }
};

const handleTambahPetugas = async (e) => {
  e.preventDefault();
  const payload = {
    action: 'admin_upsert_petugas',
    token: adminSession.token,
    id_sensus: document.getElementById('ptgId').value.trim(),
    nama_petugas: document.getElementById('ptgNama').value.trim(),
    pin: document.getElementById('ptgPin').value.trim(),
    role: document.getElementById('ptgRole').value,
    status_aktif: 'AKTIF'
  };
  try {
    const res = await fetch(URL_API, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    setStatusAksiAdmin(data.ok ? 'success' : 'error', data.message || data.error);
    if (data.ok) {
      e.target.reset();
      muatDataAdmin();
    }
  } catch (err) {
    setStatusAksiAdmin('error', 'Gagal menambahkan petugas.');
  }
};

const renderTabelPenugasan = () => {
  const tbody = document.getElementById('tabelPenugasanAdmin');
  if (!adminData.penugasan.length) {
    tbody.innerHTML = `<tr><td colspan="4" class="p-4 text-center text-slate-400">Belum ada penugasan.</td></tr>`;
    return;
  }
  tbody.innerHTML = adminData.penugasan.map(t => `
    <tr>
      <td class="p-2 font-mono font-semibold">${t.ID_Sensus}</td>
      <td class="p-2 font-mono">${t.ID_Rumah || '-'}</td>
      <td class="p-2 font-mono">${t.ID_KK || '-'}</td>
      <td class="p-2">${t.Wilayah_RT_RW || '-'}</td>
    </tr>
  `).join('');
};

const handleTambahPenugasan = async (e) => {
  e.preventDefault();
  const payload = {
    action: 'admin_upsert_penugasan',
    token: adminSession.token,
    id_sensus: document.getElementById('tgsIdSensus').value.trim(),
    id_rumah: document.getElementById('tgsIdRumah').value.trim(),
    id_kk: document.getElementById('tgsIdKK').value.trim(),
    wilayah: document.getElementById('tgsWilayah').value.trim(),
    status: 'AKTIF'
  };
  try {
    const res = await fetch(URL_API, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    setStatusAksiAdmin(data.ok ? 'success' : 'error', data.message || data.error);
    if (data.ok) {
      e.target.reset();
      muatDataAdmin();
    }
  } catch (err) {
    setStatusAksiAdmin('error', 'Gagal menambahkan penugasan.');
  }
};

const renderTabelRumah = () => {
  const tbody = document.getElementById('tabelRumahAdmin');
  const q = (document.getElementById('cariRumahAdmin').value || '').toLowerCase().trim();
  const filtered = adminData.rumah.filter(r => {
    if (!q) return true;
    return `${r.ID_Rumah} ${r.Dusun} ${r.RT} ${r.RW}`.toLowerCase().includes(q);
  }).slice(0, 100);

  if (!filtered.length) {
    tbody.innerHTML = `<tr><td colspan="5" class="p-4 text-center text-slate-400">Tidak ada data rumah sesuai filter.</td></tr>`;
    return;
  }

  tbody.innerHTML = filtered.map(r => {
    const fotoYa = String(r.Foto_Disetujui || '').toUpperCase() === 'YA';
    const pubYa = String(r.Status_Publikasi || 'YA').toUpperCase() === 'YA';
    const nextFoto = fotoYa ? 'TIDAK' : 'YA';
    const nextPub = pubYa ? 'TIDAK' : 'YA';
    return `<tr>
      <td class="p-2 font-mono font-semibold">${r.ID_Rumah}</td>
      <td class="p-2">${r.Dusun || '-'} · RT ${r.RT}/RW ${r.RW}</td>
      <td class="p-2 text-center">${r.Status_Pemetaan || 'Belum Dipetakan'}</td>
      <td class="p-2 text-center">
        <button type="button" onclick="toggleRumahStatus('${r.ID_Rumah}', '${nextFoto}', '${pubYa ? 'YA' : 'TIDAK'}')" class="px-2 py-0.5 rounded font-medium cursor-pointer ${fotoYa ? 'bg-green-50 text-green-800' : 'bg-slate-100 text-slate-600'}">
          ${fotoYa ? 'YA' : 'TIDAK'}
        </button>
      </td>
      <td class="p-2 text-center">
        <button type="button" onclick="toggleRumahStatus('${r.ID_Rumah}', '${fotoYa ? 'YA' : 'TIDAK'}', '${nextPub}')" class="px-2 py-0.5 rounded font-medium cursor-pointer ${pubYa ? 'bg-green-50 text-green-800' : 'bg-rose-50 text-rose-700'}">
          ${pubYa ? 'YA' : 'TIDAK'}
        </button>
      </td>
    </tr>`;
  }).join('');
};

const toggleRumahStatus = async (id_rumah, foto_disetujui, status_publikasi) => {
  try {
    const res = await fetch(URL_API, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'admin_update_status_rumah',
        token: adminSession.token,
        id_rumah,
        foto_disetujui,
        status_publikasi
      })
    });
    const data = await res.json();
    setStatusAksiAdmin(data.ok ? 'success' : 'error', data.message || data.error);
    if (data.ok) muatDataAdmin();
  } catch (err) {
    setStatusAksiAdmin('error', 'Gagal memperbarui status rumah.');
  }
};

const renderTabelRiwayat = () => {
  const tbody = document.getElementById('tabelRiwayatAdmin');
  if (!adminData.riwayat.length) {
    tbody.innerHTML = `<tr><td colspan="5" class="p-4 text-center text-slate-400">Belum ada riwayat pembaruan.</td></tr>`;
    return;
  }
  tbody.innerHTML = adminData.riwayat.map(r => `
    <tr>
      <td class="p-2 whitespace-nowrap">${r.Waktu || '-'}</td>
      <td class="p-2 font-mono">${r.ID_Sensus || '-'}</td>
      <td class="p-2 font-mono">${r.ID_Rumah || '-'} / ${r.ID_KK || '-'}</td>
      <td class="p-2">${r.Field_Diubah || '-'}</td>
      <td class="p-2">${r.Catatan || '-'}</td>
    </tr>
  `).join('');
};

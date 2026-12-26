/**
 * Konfigurasi & Helper Bersama — Sistem Informasi Sensus Desa Setiawangi
 * Memisahkan konfigurasi endpoint dan normalisasi relasi ID_Penduduk -> ID_KK -> ID_Rumah.
 */
window.APP_CONFIG = {
  URL_API: "https://script.google.com/macros/s/AKfycbxnfE5uT1YQYqKUP43xWLEddptN2aujWC57btyZ0ps_OSiIO1fM9vBrhdaPrFg9HF3eiw/exec",
  KANTOR_DESA: { lat: -7.452467005513305, lng: 108.25558475053366 },

  normalisasiDusun(val) {
    const raw = (val || '').toString().trim();
    if (!raw || raw === '-') return 'Belum Tercatat';
    return raw.toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
  },

  sensorIdPublik(val) {
    const str = (val || '').toString().trim();
    if (!str || str === '-') return '-';
    if (str.includes('*') || str.includes('•')) return str;
    if (str.length <= 6) return '***';
    return str.slice(0, 4) + '••••••••' + str.slice(-4);
  },

  hitungJarak(lat1, lon1, lat2, lon2) {
    const R = 6371e3;
    const φ1 = lat1 * Math.PI / 180;
    const φ2 = lat2 * Math.PI / 180;
    const Δφ = (lat2 - lat1) * Math.PI / 180;
    const Δλ = (lon2 - lon1) * Math.PI / 180;
    const a = Math.sin(Δφ / 2) * Math.sin(Δφ / 2)
      + Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    const d = R * c;
    return d < 1000 ? Math.round(d) + ' meter' : (d / 1000).toFixed(2) + ' km';
  },

  /**
   * Mengubah payload API (baik mode 'modular' dari Code.gs maupun array datar legacy)
   * menjadi struktur relasional: rumahById, kkById, kkList, pendudukList.
   */
  bangunModelRelasional(payload) {
    const rumahById = {};
    const kkById = {};
    const pendudukList = [];

    if (payload && !Array.isArray(payload) && payload.mode === 'modular') {
      (payload.rumah || []).forEach(r => {
        const idRumah = String(r.ID_Rumah);
        const lat = parseFloat(r.Lat);
        const lng = parseFloat(r.Lng);
        const terpetakan = !isNaN(lat) && !isNaN(lng);
        rumahById[idRumah] = {
          ID_Rumah: idRumah,
          Alamat: r.Alamat || '-',
          Dusun: this.normalisasiDusun(r.Dusun),
          RT: String(r.RT || '-'),
          RW: String(r.RW || '-'),
          Lat: terpetakan ? lat : '',
          Lng: terpetakan ? lng : '',
          terpetakan,
          Foto: r.Foto_Disetujui ? (r.Foto || '') : '',
          Foto_Disetujui: Boolean(r.Foto_Disetujui),
          kkIds: []
        };
      });

      (payload.kk || []).forEach(k => {
        const idKK = String(k.ID_KK);
        const idRumah = String(k.ID_Rumah || '');
        const rumah = rumahById[idRumah] || null;
        if (rumah && !rumah.kkIds.includes(idKK)) rumah.kkIds.push(idKK);

        kkById[idKK] = {
          ID: idKK,
          ID_KK: idKK,
          ID_Rumah: idRumah,
          Nama: k.Nama_KK || '-',
          'NO KK': k.No_KK_Masked || this.sensorIdPublik(idKK),
          NIK: '',
          RT: rumah ? rumah.RT : '-',
          RW: rumah ? rumah.RW : '-',
          JALAN: rumah ? rumah.Dusun : '-',
          Alamat: rumah ? rumah.Alamat : '-',
          Lat: rumah ? rumah.Lat : '',
          Lng: rumah ? rumah.Lng : '',
          terpetakan: rumah ? rumah.terpetakan : false,
          Foto: rumah ? rumah.Foto : '',
          Petugas: k.Petugas || '-',
          Waktu: k.Waktu || '-',
          anggota: [],
          L: 0,
          P: 0,
          Jumlah: 0
        };
      });

      (payload.penduduk || []).forEach(p => {
        const idKK = String(p.ID_KK || '');
        const kk = kkById[idKK];
        const jk = (p.Jenis_Kelamin || '').toString().toUpperCase().trim();
        const item = {
          ID_Penduduk: String(p.ID_Penduduk || ''),
          ID_KK: idKK,
          ID_Rumah: kk ? kk.ID_Rumah : '',
          Nama: p.Nama_Lengkap || '-',
          NIK: p.NIK_Masked || '-',
          JENIS_KELAMIN: jk || '-',
          KEDUDUKAN_KELUARGA: p.Hubungan_Keluarga || '-'
        };
        pendudukList.push(item);
        if (kk) {
          if (jk === 'LAKI-LAKI') kk.L += 1;
          if (jk === 'PEREMPUAN') kk.P += 1;
          kk.anggota.push(item);
          kk.Jumlah = kk.L + kk.P;
        }
      });

      return { rumahById, kkById, kkList: Object.values(kkById), pendudukList };
    }

    // Kompatibilitas mode array datar (legacy)
    const rows = Array.isArray(payload) ? payload : [];
    rows.forEach((d, idx) => {
      const noKK = String(d['NO_KK'] || d['NO KK'] || d['No KK'] || '').trim();
      if (!noKK) return;
      const idRumah = String(d.ID_Rumah || d.ID_RUMAH || noKK);
      const lat = parseFloat(d.Lat);
      const lng = parseFloat(d.Lng);
      const terpetakan = !isNaN(lat) && !isNaN(lng);

      if (!rumahById[idRumah]) {
        rumahById[idRumah] = {
          ID_Rumah: idRumah,
          Alamat: d.ALAMAT || d.JALAN || '-',
          Dusun: this.normalisasiDusun(d.Dusun || d.DUSUN || d.JALAN),
          RT: String(d.RT || '-'),
          RW: String(d.RW || '-'),
          Lat: terpetakan ? lat : '',
          Lng: terpetakan ? lng : '',
          terpetakan,
          Foto: d.Foto || '',
          Foto_Disetujui: Boolean(d.Foto),
          kkIds: []
        };
      }

      if (!kkById[noKK]) {
        if (!rumahById[idRumah].kkIds.includes(noKK)) rumahById[idRumah].kkIds.push(noKK);
        kkById[noKK] = {
          ID: noKK,
          ID_KK: noKK,
          ID_Rumah: idRumah,
          Nama: d.Nama_KK || d.Nama || d.NAMA_LENGKAP || '-',
          'NO KK': noKK,
          NIK: d.NIK_KK || d.NIK || '',
          RT: String(d.RT || '-'),
          RW: String(d.RW || '-'),
          JALAN: rumahById[idRumah].Dusun,
          Alamat: rumahById[idRumah].Alamat,
          Lat: terpetakan ? lat : '',
          Lng: terpetakan ? lng : '',
          terpetakan,
          Foto: d.Foto || '',
          Petugas: d.Petugas || '-',
          Waktu: d.Waktu || '-',
          anggota: [],
          L: 0,
          P: 0,
          Jumlah: 0
        };
      }

      const jk = (d.JENIS_KELAMIN || '').toString().toUpperCase().trim();
      if (jk === 'LAKI-LAKI') kkById[noKK].L += 1;
      if (jk === 'PEREMPUAN') kkById[noKK].P += 1;

      const anggota = {
        ID_Penduduk: String(d.ID_Penduduk || `P-${idx + 1}`),
        ID_KK: noKK,
        ID_Rumah: idRumah,
        Nama: d.Nama || d.NAMA_LENGKAP || '-',
        NIK: d.NIK || '',
        JENIS_KELAMIN: jk || '-',
        KEDUDUKAN_KELUARGA: d.KEDUDUKAN_KELUARGA || '-'
      };
      pendudukList.push(anggota);
      kkById[noKK].anggota.push(anggota);
      kkById[noKK].Jumlah = kkById[noKK].L + kkById[noKK].P;
    });

    return { rumahById, kkById, kkList: Object.values(kkById), pendudukList };
  },

  /**
   * Menyimpan dan menerapkan pembaruan lokal (mis. saat memakai legacy API)
   * agar koordinat & data keluarga yang baru diupdate langsung muncul di peta semua halaman.
   */
  simpanCachePublik(payload) {
    try {
      const data = JSON.stringify({ ts: Date.now(), payload });
      localStorage.setItem('sensus_public_payload_cache', data);
    } catch (e) {
      // Abaikan jika melebihi kuota penyimpanan
    }
  },

  ambilCachePublik(maxAgeMs = 10 * 60 * 1000) {
    try {
      const raw = localStorage.getItem('sensus_public_payload_cache');
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.payload) return null;
      const expired = parsed.ts && (Date.now() - parsed.ts > maxAgeMs);
      return { payload: parsed.payload, expired: Boolean(expired) };
    } catch (e) {
      return null;
    }
  },

  simpanUpdateLokal(record) {
    try {
      const key = 'sensus_local_updates';
      const list = JSON.parse(localStorage.getItem(key) || '{}');
      const id = String(record.ID_KK || record.NO_KK || '').trim();
      if (!id) return;
      list[id] = record;
      localStorage.setItem(key, JSON.stringify(list));
    } catch (e) {
      console.error(e);
    }
  },

  terapkanUpdateLokal(model) {
    try {
      const list = JSON.parse(localStorage.getItem('sensus_local_updates') || '{}');
      Object.values(list).forEach(rec => {
        const idKK = String(rec.ID_KK || rec.NO_KK || '').trim();
        if (!idKK) return;
        const lat = parseFloat(rec.Lat);
        const lng = parseFloat(rec.Lng);
        const terpetakan = !isNaN(lat) && !isNaN(lng);
        const idRumah = String(rec.ID_Rumah || (model.kkById[idKK] && model.kkById[idKK].ID_Rumah) || idKK);

        if (!model.rumahById[idRumah]) {
          model.rumahById[idRumah] = {
            ID_Rumah: idRumah,
            Alamat: rec.JALAN || '-',
            Dusun: this.normalisasiDusun(rec.Dusun || rec.JALAN),
            RT: String(rec.RT || '-'),
            RW: String(rec.RW || '-'),
            Lat: terpetakan ? lat : '',
            Lng: terpetakan ? lng : '',
            terpetakan,
            Foto: rec.Foto || '',
            Foto_Disetujui: Boolean(rec.Foto),
            kkIds: [idKK]
          };
        } else {
          const r = model.rumahById[idRumah];
          if (rec.JALAN) r.Alamat = rec.JALAN;
          if (rec.Dusun || rec.JALAN) r.Dusun = this.normalisasiDusun(rec.Dusun || rec.JALAN);
          if (rec.RT) r.RT = String(rec.RT);
          if (rec.RW) r.RW = String(rec.RW);
          if (rec.hapusKoordinat || (rec.Lat === '' && rec.Lng === '')) {
            r.Lat = '';
            r.Lng = '';
            r.terpetakan = false;
          } else if (terpetakan) {
            r.Lat = lat;
            r.Lng = lng;
            r.terpetakan = true;
          }
          if (rec.Foto) {
            r.Foto = rec.Foto;
            r.Foto_Disetujui = true;
          }
        }

        if (!model.kkById[idKK]) {
          const kkBaru = {
            ID: idKK,
            ID_KK: idKK,
            ID_Rumah: idRumah,
            Nama: rec.Nama_KK || idKK,
            'NO KK': idKK,
            NIK: '',
            RT: String(rec.RT || '-'),
            RW: String(rec.RW || '-'),
            JALAN: this.normalisasiDusun(rec.Dusun || rec.JALAN),
            Alamat: rec.JALAN || '-',
            Lat: terpetakan ? lat : '',
            Lng: terpetakan ? lng : '',
            terpetakan,
            Foto: rec.Foto || '',
            Petugas: rec.Petugas || '-',
            Waktu: rec.Waktu || '-',
            anggota: [],
            L: 0,
            P: 0,
            Jumlah: 0
          };
          model.kkById[idKK] = kkBaru;
          model.kkList.unshift(kkBaru);
        } else {
          const k = model.kkById[idKK];
          if (rec.Nama_KK) k.Nama = rec.Nama_KK;
          if (rec.JALAN) k.Alamat = rec.JALAN;
          if (rec.Dusun || rec.JALAN) k.JALAN = this.normalisasiDusun(rec.Dusun || rec.JALAN);
          if (rec.RT) k.RT = String(rec.RT);
          if (rec.RW) k.RW = String(rec.RW);
          if (rec.hapusKoordinat || (rec.Lat === '' && rec.Lng === '')) {
            k.Lat = '';
            k.Lng = '';
            k.terpetakan = false;
            k.Petugas = '';
            k.Waktu = '';
          } else if (terpetakan) {
            k.Lat = lat;
            k.Lng = lng;
            k.terpetakan = true;
            if (rec.Petugas) k.Petugas = rec.Petugas;
            if (rec.Waktu) k.Waktu = rec.Waktu;
          }
          if (rec.Foto) k.Foto = rec.Foto;
        }
      });
    } catch (e) {
      console.error(e);
    }
    return model;
  }
};

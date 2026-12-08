import { fieldsFor } from './field-groups.js';
import { refOptions } from './relationships.js';

const ipv4 = s => /^\d{1,3}(\.\d{1,3}){3}$/.test(s) && s.split('.').every(x => Number(x) <= 255);

export function validate(r, data) {
  const errors = {};
  if (!r.name?.trim()) errors.name = 'Isi nama atau kode terlebih dahulu.';
  const activeFields = fieldsFor(r, data);

  for (const f of activeFields) {
    const v = r[f.key];
    if (v == null || v === '') continue;
    if (f.type === 'number' && (!Number.isFinite(Number(v)) || Number(v) < 0)) {
      errors[f.key] = 'Isi angka nol atau lebih.';
    }
    if (f.type.startsWith('ref:') && !refOptions(r, f, data).some(x => x.value === v)) {
      errors[f.key] = 'Pilihan tidak sesuai dengan hubungan saat ini.';
    }
  }

  if (r.kind === 'device' && r.ip && activeFields.some(f => f.key === 'ip') && !ipv4(r.ip)) {
    errors.ip = 'Format IPv4 belum benar, contoh 192.168.1.20.';
  }
  if (r.kind === 'device' && r.mac && activeFields.some(f => f.key === 'mac') &&
      !/^([0-9a-f]{2}[:-]){5}[0-9a-f]{2}$/i.test(r.mac)) {
    errors.mac = 'Contoh MAC: AA:BB:CC:DD:EE:FF.';
  }
  if (activeFields.some(f => f.key === 'vlan') && r.vlan !== '' && r.vlan != null &&
      (!Number.isInteger(Number(r.vlan)) || Number(r.vlan) < 1 || Number(r.vlan) > 4094)) {
    errors.vlan = 'VLAN harus 1–4094.';
  }
  if (r.kind === 'cable' && r.from && r.from === r.to) {
    errors.to = 'Ujung B tidak boleh sama dengan ujung A.';
  }
  if (r.kind === 'template' && (r.fieldDefs || []).some(x =>
    !x.label?.trim() || x.type === 'select' && !(x.choices || '').split(',').some(y => y.trim())
  )) {
    errors.fieldDefs = 'Lengkapi nama setiap kolom kustom dan daftar pilihannya.';
  }
  if (r.kind === 'material' && r.used !== '' && r.quantity !== '' && Number(r.used) > Number(r.quantity)) {
    errors.used = 'Material terpakai melebihi jumlah yang tersedia.';
  }
  if (r.kind === 'project' && r.start && r.due && r.due < r.start) {
    errors.due = 'Tanggal selesai tidak boleh sebelum tanggal mulai.';
  }
  if (r.kind === 'device' && r.physicalSizeM !== undefined && r.physicalSizeM !== null &&
      r.physicalSizeM !== '' && (Number(r.physicalSizeM) < .01 || Number(r.physicalSizeM) > 5)) {
    errors.physicalSizeM = 'Dimensi harus 0.01–5 m.';
  }
  if (r.kind === 'device' && r.height !== undefined && r.height !== null && r.height !== '' &&
      (Number(r.height) < 0 || Number(r.height) > 100)) {
    errors.height = 'Tinggi harus 0–100 m.';
  }
  if (r.kind === 'floor' && ((r.width && Number(r.width) <= 0) || (r.height && Number(r.height) <= 0))) {
    errors.width = 'Ukuran denah harus lebih besar dari nol.';
  }
  return errors;
}

export function warnings(r, data) {
  const out = [];
  if (r.kind === 'device' && !r.system) {
    out.push('Sistem belum dipilih. Kamu bisa menyimpan sebagai catatan awal.');
  }
  if (r.kind === 'cable' && (!r.from || !r.to)) {
    out.push('Sambungan belum lengkap. Kabel tetap dapat dicatat sebagai rencana.');
  }
  if (r.kind === 'cable' && ['Cat5e', 'Cat6', 'Cat6A'].includes(r.cableType) && Number(r.actual || r.estimate) > 90) {
    out.push('Jalur tembaga panjang: periksa batas permanent link dan total channel sesuai standar/perangkat.');
  }
  if (r.system === 'fire' || r.system === 'nurse') {
    out.push('Verifikasi jenis sistem, manual model, pengujian dan persetujuan teknisi kompeten.');
  }
  if (r.kind === 'port' && r.deviceId && r.number && data.some(x =>
    x.kind === 'port' && x.id !== r.id && x.deviceId === r.deviceId && x.number === r.number
  )) {
    out.push('Nomor terminal yang sama sudah tercatat pada perangkat ini. Periksa duplikasi.');
  }
  if (r.kind === 'cable' && ['Cat5e', 'Cat6', 'Cat6A', 'Fiber optik'].includes(r.cableType) &&
      ['portAId', 'portBId'].some(k => r[k] && data.some(x =>
        x.id !== r.id && x.kind === 'cable' && (x.portAId === r[k] || x.portBId === r[k])
      ))) {
    out.push('Salah satu port sudah digunakan kabel lain. Periksa apakah ini sambungan fisik yang benar.');
  }
  if (r.kind === 'device' && r.ip && data.some(x =>
    x.id !== r.id && x.kind === 'device' && x.projectId === r.projectId && x.ip === r.ip
  )) {
    out.push('IP yang sama sudah tercatat dalam proyek. Periksa apakah memang jaringan berbeda.');
  }
  return out;
}

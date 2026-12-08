// Record form metadata, independent from React and icon components.
export const systemDefinitions = [
  ['cctv', 'CCTV', '#477AB8'],
  ['lan', 'Jaringan', '#398768'],
  ['pabx', 'PABX', '#7966AC'],
  ['nurse', 'Nurse call', '#A65A91'],
  ['fire', 'Fire alarm', '#CB584C'],
  ['access', 'Access control', '#526B9C'],
  ['audio', 'Tata suara', '#9B7941'],
  ['gps', 'GPS', '#46849A'],
  ['computer', 'Komputer', '#666E79'],
  ['other', 'Lainnya', '#74746D'],
];

const f=(key,label,type='text',options)=>({key,label,type,options});
export const schemas={
 location:[f('address','Alamat'),f('contact','Kontak lokasi'),f('buildingType','Jenis bangunan','select',['Klinik / rumah sakit','Kantor','Gudang','Workshop','Rumah','Lainnya'])],
 project:[f('locationId','Lokasi fisik','ref:location'),f('buildingType','Jenis bangunan','select',['Klinik / rumah sakit','Kantor','Gudang','Workshop','Rumah','Lainnya']),f('client','Klien'),f('address','Alamat'),f('start','Tanggal mulai','date'),f('due','Target selesai','date')],
 site:[f('locationId','Lokasi induk (opsional)','ref:location'),f('buildingType','Jenis bangunan','select',['Klinik / rumah sakit','Kantor','Gudang','Workshop','Rumah','Lainnya']),f('address','Alamat'),f('contact','Kontak lokasi')],
 floor:[f('siteId','Lokasi','ref:site'),f('level','Nomor lantai'),f('width','Lebar denah (m)','number'),f('height','Tinggi denah (m)','number')],
 room:[f('floorId','Lantai','ref:floor'),f('area','Luas (m²)','number')],
 device:[f('system','Sistem','system'),f('siteId','Lokasi','ref:site'),f('floorId','Lantai','ref:floor'),f('roomId','Ruangan','ref:room'),f('brand','Merek'),f('model','Model'),f('serial','Nomor seri'),f('installed','Tanggal pemasangan','date'),f('warranty','Garansi sampai','date'),f('height','Ketinggian (m)','number'),f('power','Sumber daya')],
 cable:[f('system','Sistem','system'),f('from','Ujung A','ref:device'),f('to','Ujung B','ref:device'),f('portA','Terminal A'),f('portB','Terminal B'),f('cableType','Jenis kabel'),f('estimate','Estimasi jalur (m)','number'),f('actual','Terpasang (m)','number'),f('slack','Cadangan (m)','number'),f('color','Warna / label'),f('wiringId','Referensi wiring','ref:wiring')],
 port:[f('deviceId','Perangkat','ref:device'),f('number','Nomor port'),f('signal','Jenis sinyal'),f('connected','Terhubung ke','ref:port')],
 note:[f('deviceId','Terkait perangkat','ref:device'),f('tags','Tag (pisahkan koma)')],
 wiring:[f('system','Sistem','system'),f('model','Model / tipe konektor'),f('source','Manual / sumber'),f('verified','Tanggal verifikasi','date')],
 test:[f('deviceId','Perangkat','ref:device'),f('cableId','Kabel','ref:cable'),f('method','Metode'),f('result','Hasil','select',['Lulus','Gagal','Belum diuji']),f('date','Tanggal','date')],
 service:[f('deviceId','Perangkat','ref:device'),f('date','Tanggal','date'),f('symptom','Gejala'),f('cause','Penyebab'),f('action','Tindakan'),f('next','Jadwal berikutnya','date')],
 material:[f('unit','Satuan'),f('quantity','Jumlah','number'),f('used','Terpakai','number'),f('price','Harga satuan (Rp)','number'),f('supplier','Supplier')],
 expense:[f('quantity','Jumlah','number'),f('price','Harga satuan (Rp)','number'),f('unit','Satuan'),f('category','Kategori','select',['Material','Jasa','Transport','Lainnya'])],
 reference:[f('system','Sistem','system'),f('source','Sumber / URL'),f('version','Versi dokumen'),f('verified','Tanggal verifikasi','date')],
 task:[f('deviceId','Perangkat','ref:device'),f('due','Jatuh tempo','date'),f('priority','Prioritas','select',['Rendah','Normal','Tinggi'])],
 template:[f('system','Sistem','system'),f('fields','Kolom tambahan (pisahkan koma)')]
};
export const specs={cctv:[f('ip','IP address'),f('resolution','Resolusi'),f('lens','Lensa'),f('channel','Channel NVR'),f('angle','Arah / sudut pandang'),f('bitrate','Bitrate Mbps','number')],lan:[f('ip','IP address'),f('mac','MAC address'),f('vlan','VLAN'),f('subnet','Subnet'),f('speed','Link speed'),f('poe','PoE')],pabx:[f('extension','Extension'),f('co','CO / Trunk'),f('line','Port / line'),f('permission','Hak panggilan')],nurse:[f('bed','Bed'),f('station','Station'),f('address','Alamat perangkat'),f('terminal','Terminal')],fire:[f('panel','Panel'),f('zone','Zone'),f('loop','Loop'),f('address','Address'),f('deviceType','Tipe detector / alarm'),f('manual','Manual pabrikan')],access:[f('door','Pintu'),f('controller','Controller'),f('lockType','Jenis lock')],audio:[f('zone','Zona'),f('watt','Daya W','number'),f('impedance','Impedansi')],gps:[f('vehicle','Kendaraan'),f('imei','IMEI'),f('sim','SIM'),f('apn','APN')],computer:[f('cpu','CPU'),f('ram','RAM'),f('os','OS'),f('ip','IP address')]};
export const statuses=['Rencana','Proses','Terpasang','Selesai','Gangguan','Arsip'];

export const statusOptions=k=>({project:['Rencana','Proses','Selesai','Ditunda','Arsip'],device:['Rencana','Proses','Terpasang','Gangguan','Tidak aktif','Arsip'],cable:['Rencana','Proses','Terpasang','Gangguan','Tidak aktif','Arsip'],test:['Rencana','Proses','Selesai','Arsip'],task:['Rencana','Proses','Selesai','Ditunda','Arsip'],service:['Rencana','Proses','Selesai','Arsip']}[k]||['Rencana','Proses','Selesai','Arsip']);

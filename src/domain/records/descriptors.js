export const f=(key,label,type='text',options,help='',extra={})=>({key,label,type,options,help,...extra});
export const choice=(key,label,options,help='',extra={})=>f(key,label,'select',options,help,extra);
export const text=(key,label,help='',extra={})=>f(key,label,'text',undefined,help,extra);
export const number=(key,label,help='',extra={})=>f(key,label,'number',undefined,help,extra);
export const ref=(key,label,kind,help='',extra={})=>f(key,label,'ref:'+kind,undefined,help,extra);

export const generalHelp={system:'Pilih jenis instalasi agar pilihan dan spesifikasi berikutnya sesuai.',siteId:'Gedung atau area tempat perangkat berada.',floorId:'Lantai yang tersedia di lokasi terpilih.',roomId:'Ruangan pada lantai terpilih.',serial:'Nomor unik dari label perangkat, bukan nama titik.',height:'Jarak vertikal dari lantai ke posisi perangkat.',estimate:'Panjang jalur kabel yang direncanakan, belum termasuk cadangan.',slack:'Tambahan untuk ujung kabel, servis, atau terminasi.',actual:'Panjang terukur setelah kabel ditarik. Kosongkan jika belum tahu.',portA:'Nama port fisik pada perangkat ujung A.',portB:'Nama port fisik pada perangkat ujung B.',source:'Sumber informasi, misalnya manual atau tautan resmi.',verified:'Tanggal sumber diperiksa.',quantity:'Jumlah unit barang atau pekerjaan.',price:'Harga per unit, bukan total.',used:'Jumlah material yang telah digunakan.'};

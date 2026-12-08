import {Cctv,Network,Phone,HeartPulse,Flame,Lock,Speaker,MapPin,Computer,Box,Cable,NotebookPen,ClipboardCheck,Folder,Building2,Layers,DoorOpen,BookOpen,Wallet,Wrench,Package,ScanLine,Map,GitBranch,Settings,House,FileText,AlertTriangle,Truck,Radio,Plug} from 'lucide-react';
import { systemDefinitions } from './domain/records/schema.js';
export { schemas, specs, statuses } from './domain/records/schema.js';

const systemIcons = {
  cctv: Cctv,
  lan: Network,
  pabx: Phone,
  nurse: HeartPulse,
  fire: Flame,
  access: Lock,
  audio: Speaker,
  gps: MapPin,
  computer: Computer,
  other: Box,
};
export const systems = systemDefinitions.map(([id, label, color]) => [id, label, systemIcons[id], color]);
export const kinds={location:['Lokasi fisik',Building2],project:['Proyek',Folder],site:['Lokasi',Building2],floor:['Lantai / Denah',Layers],room:['Ruangan',DoorOpen],device:['Titik / Perangkat',Cctv],cable:['Kabel',Cable],port:['Port / Terminal',Plug],note:['Catatan',NotebookPen],wiring:['Wiring',GitBranch],test:['Pengujian',ClipboardCheck],service:['Pemeliharaan',Wrench],material:['Material',Package],expense:['RAB / Biaya',Wallet],reference:['Referensi',BookOpen],task:['Tugas',ClipboardCheck],template:['Template sistem',Settings]};
export const uid=()=>crypto.randomUUID();
export const fmt=n=>Number(n||0).toLocaleString('id-ID',{maximumFractionDigits:2});
export const money=n=>'Rp'+fmt(n);
export const kindLabel=k=>kinds[k]?.[0]||k;
export const sysLabel=k=>systems.find(s=>s[0]===k)?.[1]||'Umum';
export const label=(r)=>r?.name||'—';
export { num } from './domain/numbers.js';
export const seed=()=>{const pid=uid(),sid=uid(),fid=uid(),rid=uid(),did=uid(),sw=uid();return [{id:pid,kind:'project',name:'Contoh · Gedung A',status:'Proses',client:'Contoh data',notes:'Data latihan, dapat dihapus dari pengaturan.'},{id:sid,kind:'site',name:'Gedung A',projectId:pid,status:'Rencana'},{id:fid,kind:'floor',name:'Lantai 1',projectId:pid,siteId:sid,width:24,height:16,status:'Rencana'},{id:rid,kind:'room',name:'Koridor timur',projectId:pid,floorId:fid},{id:did,kind:'device',name:'CCTV-001',projectId:pid,system:'cctv',floorId:fid,roomId:rid,x:72,y:22,status:'Terpasang',model:'Dome IP',resolution:'4 MP',ip:'192.168.10.23',power:'PoE'},{id:sw,kind:'device',name:'SW-01',projectId:pid,system:'lan',floorId:fid,x:15,y:72,status:'Terpasang',model:'PoE Switch'},{id:uid(),kind:'cable',name:'CBL-001',projectId:pid,system:'cctv',from:did,to:sw,cableType:'Cat6',estimate:32,slack:2,actual:35,status:'Terpasang'},{id:uid(),kind:'note',name:'Catatan survei',projectId:pid,notes:'Periksa jalur plafon dan kebutuhan material.',status:'Rencana'}].map(r=>({...r,updatedAt:new Date().toISOString()}))};


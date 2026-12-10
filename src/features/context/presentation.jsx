import React, { useState } from 'react';
import { motion } from 'motion/react';
import { ChevronRight, Layers } from 'lucide-react';
import { AssetArt } from '../../asset-art';
import { spring, ease } from '../../motion-system';

export const short=s=>String(s||'').replace(/^\[DEMO\]\s*/,'');
export const done=r=>['Selesai','Arsip'].includes(r.status);
export const progress=rows=>{const tasks=rows.filter(r=>r.kind==='task'&&r.status!=='Arsip');return {all:tasks.length,done:tasks.filter(r=>r.status==='Selesai').length}};
export const artType=r=>{const s=(r?.buildingType||'')+' '+(r?.name||'');return /klinik|clinic|rumah sakit|hospital/i.test(s)?'clinic':/gudang|warehouse/i.test(s)?'warehouse':/kantor|office/i.test(s)?'office':/lab|workshop|bengkel/i.test(s)?'workshop':/rumah|house|residen/i.test(s)?'house':'building'};
export function BuildingCover({record,floor,compact=false}){const type=artType(record);const [failed,F]=useState(false);const photo=record?.attachments?.find(a=>a.type?.startsWith('image/')&&/^data:image\/(png|jpeg|webp|gif);/i.test(a.url||''));return <div className={'ctx-cover ctx-cover-'+type+(compact?' compact':'')}><div className="ctx-cover-grid" aria-hidden="true"/>{photo&&!failed?<img className="ctx-photo" src={photo.url} alt="" onError={()=>F(true)}/>:<AssetArt name={type==='building'?'building':'cover-'+type} size={compact?96:184}/>}<span className="ctx-cover-label">{photo&&!failed?'FOTO LOKASI':'ILUSTRASI BANGUNAN'}</span>{floor&&<span className="ctx-cover-floor"><Layers size={12}/> {floor}</span>}</div>}
export function Action({icon:Icon,children,onClick,primary=false}){return <motion.button type="button" className={'action '+(primary?'':'secondary')} whileTap={{scale:.97}} transition={spring} onClick={onClick}><Icon size={17}/>{children}</motion.button>}
export function Row({r,sub,onClick,art}){return <motion.button type="button" className="ctx-row" data-status={r.status} data-system={r.system} whileTap={{scale:.985}} onClick={onClick}><AssetArt record={r} name={art} size={48}/><span><b>{short(r.name)}</b><small>{sub}</small></span><ChevronRight size={17}/></motion.button>}
export function Stat({value,label}){return <div className="ctx-stat"><strong>{value}</strong><small>{label}</small></div>}
export function Progress({rows}){const p=progress(rows);return <div className="ctx-progress"><div><span>Pekerjaan selesai</span><b>{p.done}/{p.all}</b></div><div className="ctx-progress-track"><motion.i initial={{width:0}} animate={{width:(p.all?p.done/p.all*100:0)+'%'}} transition={{duration:.4,ease}}/></div>{!p.all&&<small>Belum ada tugas yang dicatat</small>}</div>}

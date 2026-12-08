import React, { useState, useEffect, useMemo } from 'react';
import { motion } from 'motion/react';
import { Plus, Search, ChevronRight } from 'lucide-react';
import { AssetArt } from '../../asset-art';
import { kindLabel } from '../../model.js';
import { short, press } from './presentation.jsx';

export default function RecordBrowser({records,onOpen,create,kind}){const [q,setQ]=useState(''),[limit,setLimit]=useState(24);useEffect(()=>setLimit(24),[q,kind]);const rows=useMemo(()=>{const query=q.toLowerCase();return !query?records:records.filter(r=>[r.name,r.role,r.model,r.status].join(' ').toLowerCase().includes(query));},[records,q]);return <><div className="v-section-head"><h3>{kindLabel(kind)}</h3><button className="v-mini-btn" onClick={()=>create(kind)}><Plus size={16}/> Tambah</button></div><div className="search"><Search size={17}/><input value={q} onChange={e=>setQ(e.target.value)} placeholder="Cari dalam kategori"/></div><div className="v-records">{rows.slice(0,limit).map(r=><motion.button key={r.id} whileTap={press} className="v-record" onClick={()=>onOpen(r.id)}><AssetArt record={r} size={52}/><span><b>{short(r.name)}</b><small>{r.role||r.status||kindLabel(r.kind)}</small></span><ChevronRight size={16}/></motion.button>)}</div>{!rows.length&&<div className="empty">Belum ada data kategori ini.</div>}{rows.length>limit&&<button className="action secondary" onClick={()=>setLimit(n=>n+24)}>Tampilkan lagi · {rows.length-limit} tersisa</button>}</>}

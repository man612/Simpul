import React, { useState } from 'react';
import { Search, Plus } from 'lucide-react';
import { kindLabel } from '../../model';
import { Row, Action } from './presentation.jsx';

export function ContextRecords({records,onDetail}){const [q,Q]=useState(''),[limit,L]=useState(12);const list=records.filter(r=>[r.name,r.role,r.ip,r.status,r.model].some(s=>String(s||'').toLowerCase().includes(q.toLowerCase())));return <><div className="search"><Search size={16}/><input placeholder="Cari nama / kode / IP" value={q} onChange={e=>{Q(e.target.value);L(12)}}/></div><div className="ctx-list">{list.slice(0,limit).map(r=><Row key={r.id} r={r} sub={[r.role||kindLabel(r.kind),r.status].filter(Boolean).join(' · ')} onClick={()=>onDetail(r.id)}/>)}</div>{!list.length&&<div className="ctx-empty">Belum ada data yang cocok.</div>}{list.length>limit&&<Action icon={Plus} onClick={()=>L(n=>n+24)}>Tampilkan lebih banyak ({list.length-limit})</Action>}</>}

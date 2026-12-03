import React,{useState} from 'react';
import {motion,AnimatePresence} from 'motion/react';
import {CloudCheck,CloudOff,CloudUpload,AlertCircle,Info,Plus,Minus,ChevronDown,Search,Check} from 'lucide-react';
import AnimatedSelect from './AnimatedSelect';


import {AnimatedText,ease,spring} from './motion-system';
import {kindLabel} from './model';
export {FormField} from './features/records/FormField';
export function SyncPill({status,dirty,conflicts,onClick}){const C=conflicts?AlertCircle:dirty?CloudUpload:status==='Tersinkron'?CloudCheck:CloudOff;return <motion.button className={'sync-pill '+(conflicts?'warn':'')} aria-label={'Status penyimpanan: '+status} whileTap={{scale:.9}} onClick={onClick}><AnimatePresence initial={false} mode="wait"><motion.span key={C.displayName||status} initial={{opacity:0,scale:.75}} animate={{opacity:1,scale:1}} exit={{opacity:0,scale:.75}} transition={{duration:.15}}><C size={19}/></motion.span></AnimatePresence>{conflicts>0&&<span className="sync-dot"/>}</motion.button>}
const describe=v=>v==null?'Dihapus':typeof v==='object'?JSON.stringify(v,(k,val)=>k==='url'||k==='background'?'[lampiran]':val).slice(0,320):String(v);
export function ConflictPanel({conflicts,resolve}){const [working,setWorking]=useState('');if(!conflicts.length)return null;return <div className="conflict-list"><h2>Perubahan bertabrakan ({conflicts.length})</h2><p className="muted">Tidak ada versi yang ditimpa otomatis. Pilih versi yang benar untuk bagian yang bertabrakan. Perubahan lain tetap digabung.</p>{conflicts.map(c=><motion.div layout key={c.id} className="inner conflict-card"><b>{c.local?.name||c.remote?.name||'Data'}</b><small>{c.reason}</small>{c.fields?Object.entries(c.fields).map(([key,v])=><div className="conflict-field" key={key}><b>{key}</b><small>Perangkat ini: {describe(v.local)}</small><small>Server: {describe(v.remote)}</small></div>):<div className="conflict-field"><small>Perangkat ini: {describe(c.local)}</small><small>Server: {describe(c.remote)}</small></div>}<div className="two">{['local','remote'].map(k=><motion.button key={k} className="action secondary" disabled={!!working} whileTap={{scale:.96}} onClick={async()=>{setWorking(c.id);try{await resolve(c.id,k)}catch{}finally{setWorking('')}}}>{k==='local'?'Pakai lokal':'Pakai server'}</motion.button>)}</div></motion.div>)}</div>}

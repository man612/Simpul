import {openDB} from 'idb';
const database=openDB('simpul-fieldbook',1,{upgrade(db){db.createObjectStore('kv')}});
export const load=async()=> (await database).get('kv','workspace');
export const persist=async value=>(await database).put('kv',value,'workspace');
async function request(path,opts={}){const r=await fetch(path,{cache:'no-store',signal:AbortSignal.timeout(12000),...opts});if(!r.ok){const body=await r.json().catch(()=>({}));throw Object.assign(Error(body.error||'Server tidak tersedia'),{code:r.status})}return r.json()}
export const getRemote=()=>request('/api/workspace');
export const pushRemote=(revision,data)=>request('/api/workspace',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision,data})});
export function exportFile(name,content,type='application/json'){const u=URL.createObjectURL(new Blob([content],{type}));const a=document.createElement('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),1000)}


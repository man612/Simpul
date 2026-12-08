// Location identities are explicit. Legacy sites stay distinct unless linked by the user.
const contextCache=new WeakMap();
export function indexContext(data){if(contextCache.has(data))return contextCache.get(data);
 const by=new Map(data.map(r=>[r.id,r])),projects=data.filter(r=>r.kind==='project'),sites=data.filter(r=>r.kind==='site'),roots=data.filter(r=>r.kind==='location'),groups=new Map(),rows=new Map();
 for(const r of data)if(r.projectId){if(!rows.has(r.projectId))rows.set(r.projectId,[]);rows.get(r.projectId).push(r)}
 const rootId=(id)=>{const seen=new Set();while(id&&!seen.has(id)){seen.add(id);const r=by.get(id);if(!r||!['site','location'].includes(r.kind))return '';if(r.kind==='location'||!r.locationId)return id;id=r.locationId}return ''};
 function ensure(id){if(!id)return null;if(!groups.has(id)){const record=by.get(id);if(!record)return null;groups.set(id,{id,record,projects:new Set(),sites:new Set(),floors:[],devices:[]})}return groups.get(id)}
 roots.forEach(r=>ensure(r.id));for(const s of sites){const id=rootId(s.locationId||s.id)||s.id,g=ensure(id);if(!g)continue;g.sites.add(s.id);if(s.projectId&&by.get(s.projectId)?.kind==='project')g.projects.add(s.projectId)}
 for(const p of projects){const g=ensure(rootId(p.locationId));if(g)g.projects.add(p.id)}
 const projectGroups=new Map();for(const g of groups.values())for(const pid of g.projects){if(!projectGroups.has(pid))projectGroups.set(pid,[]);projectGroups.get(pid).push(g.id)}
 const recordGroups=new Map();
 for(const r of data){if(!['floor','device'].includes(r.kind))continue;const floor=by.get(r.floorId),room=by.get(r.roomId),roomFloor=by.get(room?.floorId),siteId=r.siteId||floor?.siteId||roomFloor?.siteId;let id=rootId(siteId||r.locationId);if(!id&&!siteId&&!r.locationId){const candidates=projectGroups.get(r.projectId)||[];if(candidates.length===1)id=candidates[0]}const g=groups.get(id);if(g){(r.kind==='floor'?g.floors:g.devices).push(r);recordGroups.set(r.id,id)}}
 const result={by,projects,rows,locations:[...groups.values()],projectGroups,recordGroups,rootId};contextCache.set(data,result);return result;
}
export function documentTargets(draft,field,data){
 if(!draft.projectId||!['note','task','test','service'].includes(draft.kind)||!['deviceId','cableId'].includes(field.key))return null;
 const idx=indexContext(data),projectLocations=new Set(idx.projectGroups.get(draft.projectId)||[]);
 return target=>{if(target.projectId===draft.projectId)return true;if(target.kind==='device')return projectLocations.has(idx.recordGroups.get(target.id));if(target.kind==='cable'){const a=idx.recordGroups.get(target.from),b=idx.recordGroups.get(target.to);return !!a&&a===b&&projectLocations.has(a)}return false};
}
export function locationOptions(r,data){const idx=indexContext(data);return data.filter(x=>{if(x.id===r.id)return false;if(x.kind==='location')return true;if(x.kind!=='site')return false;if(x.locationId&&r.locationId!==x.id)return false;let id=x.id;const seen=new Set();while(id){if(id===r.id||seen.has(id))return false;seen.add(id);id=idx.by.get(id)?.locationId}return true}).map(x=>({value:x.id,label:x.name,description:x.address||'Lokasi tercatat'}))}
export function searchableRecord(r){const skip=new Set(['background','modelGLB','url','cadLines','walls','bounds','route','route3d','demoDataset','id','updatedAt']);const values=[];function visit(v,depth){if(depth>5||v==null)return;if(typeof v==='string'||typeof v==='number'){if(String(v).length<=20000)values.push(String(v));return}if(Array.isArray(v)){for(const x of v)visit(x,depth+1);return}if(typeof v==='object')for(const [k,x] of Object.entries(v))if(!skip.has(k))visit(x,depth+1)}visit(r,0);return values.join(' ').toLowerCase()}

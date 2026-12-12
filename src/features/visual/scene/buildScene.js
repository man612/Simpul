import * as T from 'three';
import { systemColor } from './system-color.js';
import { centeredMeters } from '../../../domain/floor-coordinates.js';
import { loadFloorTexture } from './floor-texture.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { assetKey } from '../../../equipment-catalog.js';
import { physicalMeters } from '../../../scene-scale.js';
import { placeMounted } from '../../../scene-support.js';
import { batchStatic } from '../../../scene-batch.js';
import { dispose, disposeRoots, importedRoots, retainImported, releaseSceneContents, isChild } from './resources.js';

// The React effect owns the lifetime; callbacks use the original engine/epoch
// checks so an older async load cannot attach to a replaced scene.
export function buildScene({ e, host, floor, rooms, devices, cables, selected, walls, routes, isCurrent, onPlanImageStatus }) {
const {root,w,h,span,render}=e;e.animate(()=>{},0,'visual');releaseSceneContents(e);e.guides=new Map();e.equipmentCache.beginBuild();const epoch=Symbol();e.epoch=epoch;e.builds=(e.builds||0)+1;host.dataset.sceneBuilds=String(e.builds);const at=(x,y)=>centeredMeters(x,y,w,h);const mat=(c,extra={})=>new T.MeshLambertMaterial({color:c,...extra});
 function mesh(geometry,material,x,y,z,group=root,id){const m=new T.Mesh(geometry,material);m.position.set(x,y,z);if(id){m.userData.id=id;e.objects.push(m)}group.add(m);return m}
 function box(a,b,c,x,y,z,clr,g=root,id){const m=mesh(new T.BoxGeometry(a,b,c),mat(clr),x,y,z,g,id);if(g.userData.wall){const line=new T.LineSegments(new T.EdgesGeometry(m.geometry),new T.LineBasicMaterial({color:'#6f7a7c',transparent:true,opacity:.16}));m.add(line)}return m}
 box(w,.16,h,0,-.09,0,'#9ca9af');box(w,.04,h,0,.01,0,'#f0ede5');
 const wallGroup=new T.Group(),routeGroup=new T.Group();wallGroup.userData.wall=true;root.add(wallGroup,routeGroup);e.wallGroup=wallGroup;e.routeGroup=routeGroup;
 const floorPlane=mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({color:'#e9e6dc',transparent:true,opacity:.82}),0,.045,0);floorPlane.rotation.x=-Math.PI/2;
 loadFloorTexture({floor,plane:floorPlane,engine:e,host,isCurrent,onStatus:onPlanImageStatus});
 for(const r of (floor.walls?.length?[]:rooms)){const [x,y,rw,rh]=r.bounds,[cx,cz]=at(x+rw/2,y+rh/2),ww=rw/100*w,hh=rh/100*h,wh=Math.min(1.65,span*.065),t=Math.max(.12,span*.006);if(!floor.background)box(ww,.04,hh,cx,.07,cz,'#f2efe6');box(ww,wh,t,cx,wh/2,cz-hh/2,'#d9d6cd',wallGroup);box(t,wh,hh,cx-ww/2,wh/2,cz,'#e6e1d7',wallGroup);box(t,wh,hh,cx+ww/2,wh/2,cz,'#e6e1d7',wallGroup);box(ww*.36,wh,t,cx-ww*.32,wh/2,cz+hh/2,'#d9d6cd',wallGroup);box(ww*.36,wh,t,cx+ww*.32,wh/2,cz+hh/2,'#d9d6cd',wallGroup)}
 for(const wall of floor.walls||[]){const [ax,az]=at(...wall.a),[bx,bz]=at(...wall.b),dx=bx-ax,dz=bz-az,len=Math.hypot(dx,dz),wh=Number(wall.height)||2.8,t=Number(wall.thickness)||.15;if(len<.01)continue;const pieces=[];let cursor=0;const openings=(wall.openings||[]).slice().sort((a,b)=>a.offset-b.offset);function segment(from,to,lo,hi,c='#dfdcd4'){if(to-from<.001||hi-lo<.001)return;const f=(from+to)/2/len;const m=box(to-from,hi-lo,t,ax+dx*f,(lo+hi)/2,az+dz*f,c,wallGroup);m.rotation.y=-Math.atan2(dz,dx)}for(const o of openings){const l=Math.max(cursor,o.offset*len-o.width/2),r=Math.min(len,o.offset*len+o.width/2);segment(cursor,l,0,wh);segment(l,r,0,o.sill);segment(l,r,o.sill+o.height,wh);if(o.type==='window')segment(l,r,o.sill,o.sill+o.height,'#94b9c7');cursor=r}segment(cursor,len,0,wh)}if(floor.cadLines?.length){const pp=[];for(const [a,b] of floor.cadLines){const [ax,az]=at(...a),[bx,bz]=at(...b);pp.push(new T.Vector3(ax,.09,az),new T.Vector3(bx,.09,bz))}root.add(new T.LineSegments(new T.BufferGeometry().setFromPoints(pp),new T.LineBasicMaterial({color:'#7b8388'})))}if(floor.modelGLB){const token=root;new GLTFLoader().load(floor.modelGLB,gltf=>{if(!isCurrent(e)||e.epoch!==epoch){disposeRoots(importedRoots(gltf));return}retainImported(e,gltf);const model=gltf.scene;const b=new T.Box3().setFromObject(model),s=b.getSize(new T.Vector3()),center=b.getCenter(new T.Vector3());model.position.sub(center);const wrap=new T.Group();wrap.add(model);wrap.scale.setScalar(span*.7/Math.max(s.x,s.y,s.z,.001));wrap.position.y=span*.20;root.add(wrap);render()},undefined,()=>{})} batchStatic(wallGroup);const by=new Map(devices.map(d=>[d.id,d]));
 for(const d of devices){
 if(d.x==null||d.y==null)continue;
 const [x,z]=at(d.x,d.y),key=assetKey(d),meters=physicalMeters(d,key),g=new T.Group();g.name=d.name;g.userData={x:d.x,y:d.y,deviceId:d.id,system:d.system,physicalSizeM:meters};e.deviceGroups.set(d.id,g);root.add(g);
 const model=e.equipmentCache.clone(key);model.scale.multiplyScalar(meters/1.6);g.add(model);
 let placement=placeMounted({device:d,key,model,x,z,floor,rooms,group:g,box,meters});const supp=g.children.find(o=>o.userData.illustrative);if(supp)batchStatic(supp);g.userData.mountType=placement.type;g.userData.mountNote=placement.supportNote;
 const anchor={id:d.id,point:placement.point,center:placement.center,group:g,meters,warning:d.status==='Gangguan'};e.anchors.push(anchor);
 model.traverse(m=>{if(m.isMesh){m.userData.id=d.id;e.objects.push(m)}});
 if(placement.type==='ceiling'){const room=rooms.find(r=>r.id===d.roomId)||rooms.find(r=>d.x>=r.bounds[0]&&d.x<=r.bounds[0]+r.bounds[2]&&d.y>=r.bounds[1]&&d.y<=r.bounds[1]+r.bounds[3]);if(room){const [rx,ry,rw,rh]=room.bounds,level=placement.height+.04,points=[[rx,ry],[rx+rw,ry],[rx+rw,ry+rh],[rx,ry+rh],[rx,ry]].map(p=>{const [xx,zz]=at(...p);return new T.Vector3(xx,level,zz)});const guide=new T.Line(new T.BufferGeometry().setFromPoints(points),new T.LineBasicMaterial({color:'#7b9ea9',transparent:true,opacity:.65}));guide.name='Batas plafon ilustratif';guide.visible=false;g.add(guide);e.guides.set(d.id,guide)}}
 if(d.modelGLB){new GLTFLoader().load(d.modelGLB,gl=>{if(!isCurrent(e)||e.epoch!==epoch){disposeRoots(importedRoots(gl));return}retainImported(e,gl);const custom=gl.scene,b=new T.Box3().setFromObject(custom),sz=b.getSize(new T.Vector3());custom.position.sub(b.getCenter(new T.Vector3()));const wrap=new T.Group();wrap.add(custom);wrap.scale.setScalar(meters/Math.max(sz.x,sz.y,sz.z,.001));const previous=g.children.find(o=>o.userData.illustrative);if(previous){g.remove(previous);dispose(previous)}g.remove(model);e.objects=e.objects.filter(m=>!isChild(m,model));g.add(wrap);placement=placeMounted({device:d,key,model:wrap,x,z,floor,rooms,group:g,box,meters});const supp=g.children.find(o=>o.userData.illustrative);if(supp)batchStatic(supp);anchor.center.copy(placement.center);anchor.point.copy(placement.point);wrap.traverse(m=>{if(m.isMesh){m.userData.id=d.id;e.objects.push(m)}});render()},undefined,()=>{})}
 }
 const anchorsById=new Map(e.anchors.map(a=>[a.id,a]));
 for(const c of cables){const a=by.get(c.from),b=by.get(c.to),start=anchorsById.get(c.from)?.center,end=anchorsById.get(c.to)?.center;if(!a||!b||!start||!end)continue;
 const points=c.route3d?[start,...c.route3d.map(([x,y,z])=>{const [xx,zz]=at(x,y);return new T.Vector3(xx,Number(z),zz)}),end]:[start,new T.Vector3(start.x,.13,start.z),...(c.route||[]).map(([x,y])=>{const [xx,zz]=at(x,y);return new T.Vector3(xx,.13,zz)}),new T.Vector3(end.x,.13,end.z),end];
 const active=c.id===selected||c.from===selected||c.to===selected;const line=new T.Line(new T.BufferGeometry().setFromPoints(points),new T.LineBasicMaterial({color:systemColor(c.system),transparent:true,opacity:active?.95:selected?.12:.42}));line.userData={id:c.id,from:c.from,to:c.to,system:c.system,routeKind:c.route3d?'recorded':'illustrative'};line.material.userData.baseOpacity=line.material.opacity;routeGroup.add(line);
 }
e.equipmentCache.prune();host.dataset.equipmentTemplates=String(e.equipmentCache.size);wallGroup.visible=walls;wallGroup.scale.y=walls?1:.025;routeGroup.visible=routes;render();
}

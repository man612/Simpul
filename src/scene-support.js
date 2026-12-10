import * as T from 'three';
import {mountType,mountHeight,nearestWall} from './scene-mount.js';
const upBase=new Set(['ap','smoke','heat','speaker','bullet']);
const surface='#b8c2c6', frame='#84959e', pale='#dce4e5';
export function placeMounted({device,key,model,x,z,floor,rooms,group,box,meters}){
 const type=mountType(device,key),height=mountHeight(device,type),near=type==='wall'?nearestWall(x,z,floor,rooms):null;
 const inferred=!device.mountType||device.mountType==='auto',close=!!near&&near.dist<=.35&&height<=near.height+.03;
 let supportNote=inferred?'Perkiraan pemasangan':'Jenis pemasangan dicatat',cx=x,cz=z,cy=height;
 model.rotation.set(0,0,0);model.position.set(0,0,0);model.updateMatrixWorld(true);const raw=new T.Box3().setFromObject(model);model.rotation.set(type==='ceiling'&&upBase.has(key)?Math.PI:0,-(Number(device.heading)||0)*Math.PI/180,0);
 if(type==='wall'&&close)model.rotation.set(0,Math.atan2(near.nx,near.nz),0);
 model.position.set(0,0,0);model.updateMatrixWorld(true);
 let b=new T.Box3().setFromObject(model),dims=b.getSize(new T.Vector3());
 const support=new T.Group();support.name='Dudukan referensi — '+type;support.userData={illustrative:true,mountType:type};group.add(support);
 const add=(a,h,d,px,py,pz,color=surface)=>box(a,h,d,px,py,pz,color,support);
 if(type==='ceiling'){
  const level=Math.max(.18,height);cy=level-b.max.y;
  const tile=Math.max(.30,meters*1.45);const ceilingTile=add(tile,.045,tile,x,level+.023,z,pale);ceilingTile.material.transparent=true;ceilingTile.material.opacity=.32;ceilingTile.material.depthWrite=false;
  const plate=Math.max(.08,Math.min(tile*.68,meters));add(plate,.025,plate,x,level+.004,z,frame);
  supportNote+=' · potongan plafon, tinggi referensi';
 }else if(type==='wall'){
  const angle=close?Math.atan2(near.nx,near.nz):0,normal=new T.Vector3(Math.sin(angle),0,Math.cos(angle));
  const contact=close?new T.Vector3(near.x, height, near.z).addScaledVector(normal,near.thickness/2):new T.Vector3(x,height,z);
  // Mount back surface against the local wall face or a clearly illustrative reference panel.
  const patch=Math.max(.20,meters*1.45),depth=Math.max(.035,dims.z*.15),offset=0;
  const panel=add(patch,Math.max(.23,meters*1.4),depth,contact.x-normal.x*depth/2,Math.max(.10,height),contact.z-normal.z*depth/2,pale);panel.rotation.y=angle;
  if(!close){const post=add(.04,Math.max(.10,height),.04,x,Math.max(.10,height)/2,z-.065,frame);add(.24,.025,.22,x,.048,z-.065,frame);supportNote='Posisi belum dekat dinding · dudukan referensi, verifikasi di lapangan'}
  else if(!near.explicit||height>1.55){supportNote+=' · potongan bidang dinding';const top=Math.max(.10,height),post=add(Math.min(patch,.18),top,.045,contact.x-normal.x*.02,top/2,contact.z-normal.z*.02,pale);post.rotation.y=angle;}
  const localDepth=Math.max(.001,-raw.min.z);cx=contact.x+normal.x*(localDepth+offset);cz=contact.z+normal.z*(localDepth+offset);cy=Math.max(.10,height);
 }else if(type==='rack'){
  const top=Math.max(.12,height);cy=top-b.min.y;
  const rw=Math.max(.48,dims.x+.07),rd=Math.max(.40,dims.z+.07),rail=.033;
  add(rw,.045,rd,x,top-.022,z,frame);
  add(rw,.045,rd,x,.052,z,frame);
  for(const xx of [-rw/2+rail/2,rw/2-rail/2])for(const zz of [-rd/2+rail/2,rd/2-rail/2])add(rail,Math.max(.045,top-.06),rail,x+xx,(top+.04)/2,z+zz,frame);
  supportNote+=' · rak referensi (bukan rack terukur)';
 }else if(type==='desk'){
  const top=Math.max(.06,height);cy=top-b.min.y;const sw=Math.max(.34,dims.x+.12),sd=Math.max(.32,dims.z+.12);
  add(sw,.045,sd,x,top-.022,z,pale);
  if(top>.15){for(const dx of [-sw*.39,sw*.39])for(const dz of [-sd*.39,sd*.39])add(.035,top-.07,.035,x+dx,(top+.02)/2,z+dz,frame)}
  supportNote+=' · meja/rak referensi';
 }else if(type==='floor'){
  cy=.05-b.min.y;supportNote+=height>.15?' · tinggi tercatat perlu diperiksa':' · menapak lantai';
 }else{
  cy=Math.max(.05,height)-b.min.y;supportNote='Jenis pemasangan belum diketahui';
  if(height>.15){add(.035,height,.035,x,height/2,z,frame);add(Math.max(.2,dims.x+.04),.025,Math.max(.2,dims.z+.04),x,height-.012,z,pale);supportNote+=' · penyangga referensi, bukan kondisi terverifikasi'}
 }
 model.position.set(cx,cy,cz);model.updateMatrixWorld(true);
 const center=new T.Box3().setFromObject(model).getCenter(new T.Vector3());
 return {type,center,point:center.clone().add(new T.Vector3(0,Math.max(.025,meters*.5),0)),height,supportNote,close}
}




import * as T from 'three';
import { buildEquipmentCover } from './features/visual/equipment-covers.js';
import { buildCamera } from './features/visual/equipment-camera.js';
import { buildRack } from './features/visual/equipment-rack.js';
import { buildCeiling } from './features/visual/equipment-ceiling.js';
import { buildWall } from './features/visual/equipment-wall.js';
import { buildUtility } from './features/visual/equipment-utility.js';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
export {catalog,assetKey} from './equipment-catalog.js';
const C={white:'#eeeef0',dark:'#29323c',black:'#141c25',steel:'#8794a1',blue:'#457eae',glass:'#233b53',green:'#50a481',red:'#c84445',orange:'#d99442',cream:'#e7ded0',paper:'#f7f3e8'};
export function equipment(key,detail=true){const g=new T.Group(),mats=new Map();function mat(c,metal=0){const id=c+'-'+metal;if(!mats.has(id))mats.set(id,new T.MeshStandardMaterial({color:c,roughness:.48,metalness:metal}));return mats.get(id)}
 function add(geo,c,x=0,y=0,z=0,rx=0,ry=0,rz=0,metal=0){const m=new T.Mesh(geo,mat(c,metal));m.position.set(x,y,z);m.rotation.set(rx,ry,rz);g.add(m);return m}
 const box=(w,h,d,x,y,z,c=C.dark,r=.035)=>add((detail?new RoundedBoxGeometry(w,h,d,1,Math.min(r,w/3,h/3,d/3)):new T.BoxGeometry(w,h,d)),c,x,y,z);
 const cyl=(a,b,h,x,y,z,c=C.dark,rx=0,rz=0,n=20)=>add(new T.CylinderGeometry(a,b,h,detail?n:Math.min(n,10)),c,x,y,z,rx,0,rz);
 const ring=(r,t,x,y,z,c=C.steel,rx=0)=>add(new T.TorusGeometry(r,t,detail?6:4,detail?20:12),c,x,y,z,rx);
 const sphere=(r,x,y,z,c=C.glass)=>add(new T.SphereGeometry(r,detail?20:12,detail?12:8),c,x,y,z);
 const wire=(pts,c=C.blue,r=.035)=>add(new T.TubeGeometry(new T.CatmullRomCurve3(pts.map(p=>new T.Vector3(...p))),detail?24:8,r,detail?6:4,false),c);
 const screw=(x,y,z)=>detail&&cyl(.035,.035,.018,x,y,z,C.steel,Math.PI/2,0,10);
 const led=(x,y,z,c=C.green)=>box(.045,.035,.022,x,y,z,c,.005);
 const socket=(x,y,z,w=.17)=>{box(w,.13,.026,x,y,z,C.black,.012);box(w*.48,.04,.03,x,y-.06,z+.005,C.black,.003);if(detail)for(let i=0;i<4;i++)box(.014,.055,.012,x-w*.28+i*w*.18,y+.016,z+.017,C.orange,.002)};
 const screen=(w,h,x,y,z)=>{box(w,h,.055,x,y,z,C.black);box(w*.88,h*.79,.019,x,y,z+.035,C.glass,.01);for(let i=0;i<3;i++)box(w*.6,.025,.008,x,y+h*.18-i*h*.17,z+.048,i===0?C.green:C.blue,.002)};
 const panel=(w=1.8,h=.36,d=.9)=>{box(w,h,d,0,0,0,C.dark);box(w+.13,h*.95,.045,0,0,d/2,C.steel);box(w-.09,h*.82,.055,0,0,d/2+.035,C.dark);for(const x of [-w*.49,w*.49]){screw(x,0,d/2+.065)}};
 const primitives={C,detail,box,cyl,ring,sphere,wire,screw,led,socket,screen,panel};
 if(['bullet','dome','ptz'].includes(key)){buildCamera(key, primitives)}
 else if(['switch','patch','router','recorder','pabx','amp','fiber','ups'].includes(key)){buildRack(key, primitives)}
 else if(['ap','smoke','heat','speaker','sounder'].includes(key)){buildCeiling(key, primitives)}
 else if(['phone','station','nurse','pull','lamp','firepanel','callpoint','module','reader','exit','sensor','lock','outlet','gps'].includes(key)){buildWall(key, primitives)}
 else if(['pc','laptop','printer','hdd','meter','battery','rj45','port','cable','spool','wiring','mic'].includes(key)){buildUtility(key, primitives)}
 else if(key.startsWith('cover-')){buildEquipmentCover(key,box)}
 else if(key==='turret'){cyl(.49,.49,.12,0,.25,0,C.white);sphere(.40,0,-.02,0,C.white);cyl(.28,.28,.065,0,-.03,.35,C.dark,Math.PI/2);cyl(.12,.12,.075,-.10,-.03,.40,C.glass,Math.PI/2);cyl(.065,.065,.06,.13,-.03,.39,C.steel,Math.PI/2);ring(.13,.013,-.10,-.03,.45,C.steel)}
 else if(key==='server'){panel(1.8,.47,1.25);for(let i=0;i<6;i++){box(.22,.25,.045,-.66+i*.265,-.015,.67,C.black);box(.15,.04,.022,-.66+i*.265,-.08,.70,C.steel);led(-.66+i*.265,.075,.70)}for(let i=0;i<6;i++)box(.018,.22,.012,-.66+i*.265,.02,.708,C.steel,.002)}
 else if(key==='monitor'){box(1.43,.88,.10,0,.22,0,C.dark);screen(1.31,.78,0,.22,.065);box(.10,.33,.12,0,-.37,0,C.steel);box(.60,.06,.36,0,-.56,.03,C.dark);led(.60,-.17,.08)}
 else if(key==='modem'){box(1.21,.25,.78,0,0,0,C.white);for(let i=0;i<5;i++)led(-.43+i*.18,.06,.41,i===4?C.orange:C.green);for(const x of [-.43,.43]){cyl(.038,.05,.55,x,.38,-.30,C.white,0,x*.18);sphere(.045,x,.65,-.30,C.white)}for(let i=0;i<3;i++)socket(-.24+i*.24,-.04,.41,.14)}
 else if(key==='power'){box(.84,.45,.62,0,0,0,C.dark);box(.64,.035,.42,0,.245,0,C.paper);for(let i=0;i<5;i++)box(.035,.023,.25,-.25+i*.125,.25,-.07,C.steel,.003);wire([[0,0,-.31],[0,0,-.56],[.38,0,-.66],[.55,0,-.45]],C.black,.035);cyl(.06,.06,.18,.58,0,-.42,C.steel,Math.PI/2)}
 else if(key==='building'||key==='room'){box(1.25,.12,.94,0,-.35,0,C.steel);box(1.14,.72,.82,0,.03,0,C.cream);box(1.22,.09,.90,0,.43,0,C.white);for(let i=0;i<3;i++)for(let j=0;j<2;j++)box(.22,.20,.025,-.37+i*.37,-.10+j*.30,.43,C.glass);box(.20,.34,.025,0,-.16,.45,C.dark)}
 else if(key==='wallet'||key==='package'||key==='folder'){box(1.05,.7,.42,0,0,0,key==='package'?C.cream:key==='wallet'?C.green:C.orange);box(.85,.10,.045,0,.14,.23,C.paper);if(key==='package')box(.16,.72,.45,0,0,0,C.orange);else box(.3,.24,.065,.32,-.1,.25,C.steel)}
 else if(key==='wrench'){cyl(.075,.075,.83,0,0,0,C.steel,0,-.55);ring(.20,.08,.25,.42,0,C.steel);box(.25,.12,.12,-.26,-.40,0,C.dark)}
 else{box(.82,.99,.15,0,0,0,key==='book'?C.blue:C.steel);box(.73,.87,.035,0,0,.095,C.paper);box(.33,.12,.055,0,.47,.12,C.dark);for(let i=0;i<4;i++){box(.43,.032,.018,.08,.24-i*.16,.13,C.steel,.003);box(.075,.075,.02,-.25,.24-i*.16,.13,key==='test'||key==='task'?C.green:C.blue,.006)}}
 // Low-detail viewer uses one vertex-colored mesh per archetype. Full icon studio retains material detail.
 g.updateMatrixWorld(true);const groups=new Map(),all=[];
 g.traverse(o=>{if(!o.isMesh)return;const geo=o.geometry.index?o.geometry.toNonIndexed():o.geometry.clone();geo.applyMatrix4(o.matrixWorld);if(!detail){const n=geo.getAttribute('position').count,colors=new Float32Array(n*3),c=o.material.color;for(let i=0;i<n;i++){colors[i*3]=c.r;colors[i*3+1]=c.g;colors[i*3+2]=c.b}geo.setAttribute('color',new T.BufferAttribute(colors,3));all.push(geo)}else{if(!groups.has(o.material))groups.set(o.material,[]);groups.get(o.material).push(geo)}});
 const merged=new T.Group();
 if(!detail){const geo=mergeGeometries(all,false);all.forEach(x=>x.dispose());if(geo)merged.add(new T.Mesh(geo,new T.MeshStandardMaterial({vertexColors:true,roughness:.58,metalness:0})));mats.forEach(m=>m.dispose())}
 else for(const [m,geos] of groups){const geo=mergeGeometries(geos,false);geos.forEach(x=>x.dispose());if(geo)merged.add(new T.Mesh(geo,m))}
 g.traverse(o=>o.geometry?.dispose());const bounds=new T.Box3().setFromObject(merged),size=bounds.getSize(new T.Vector3()),center=bounds.getCenter(new T.Vector3());merged.position.sub(center);const result=new T.Group();result.add(merged);result.scale.setScalar(1.6/Math.max(size.x,size.y,size.z,.01));return result}

export function disposeModel(g){const mats=new Set();g.traverse(o=>{o.geometry?.dispose();if(o.material)mats.add(o.material)});mats.forEach(m=>m.dispose())}






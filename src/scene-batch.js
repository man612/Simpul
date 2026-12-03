import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
// Only static geometry, no interactive meshes or textured imported assets.
export function batchStatic(group){
 group.updateMatrixWorld(true);const inv=group.matrixWorld.clone().invert(),buckets=new Map(),objects=[],materials=new Set();
 group.traverse(o=>{if(!(o.isMesh||o.isLineSegments)||Array.isArray(o.material)||!o.geometry||o.material.map)return;const material=o.material,key=[o.isLineSegments?'line':'mesh',material.type,material.color?.getHexString(),material.opacity,material.transparent,material.depthWrite,material.side].join(':');const geometry=o.geometry.index?o.geometry.toNonIndexed():o.geometry.clone();geometry.applyMatrix4(inv.clone().multiply(o.matrixWorld));if(!buckets.has(key))buckets.set(key,{material,geos:[],line:o.isLineSegments});buckets.get(key).geos.push(geometry);objects.push(o);materials.add(material)});
 const merged=[];for(const entry of buckets.values()){const geo=mergeGeometries(entry.geos,false);entry.geos.forEach(g=>g.dispose());if(!geo){for(const m of merged){m.geometry.dispose();m.material.dispose()}return}const mat=entry.material.clone(),obj=entry.line?new T.LineSegments(geo,mat):new T.Mesh(geo,mat);merged.push(obj)}
 const oldGeos=new Set();for(const o of objects)oldGeos.add(o.geometry);for(const o of objects)o.removeFromParent();oldGeos.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());group.add(...merged)
}

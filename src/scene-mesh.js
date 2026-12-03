import * as T from 'three';
import {meshData} from './generated-scene-meshes.js';
function bytes(s){const str=atob(s),out=new Uint8Array(str.length);for(let i=0;i<str.length;i++)out[i]=str.charCodeAt(i);return out}
export function viewerEquipment(key){const [p,n,c]=meshData[key]||meshData.other;const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(new Float32Array(bytes(p).buffer),3));const normals=Float32Array.from(new Int8Array(bytes(n).buffer),v=>v/127);for(let i=0;i<normals.length;i+=3){const len=Math.hypot(normals[i],normals[i+1],normals[i+2])||1;normals[i]/=len;normals[i+1]/=len;normals[i+2]/=len}g.setAttribute('normal',new T.BufferAttribute(normals,3));g.setAttribute('color',new T.BufferAttribute(bytes(c),3,true));g.computeBoundingBox();g.computeBoundingSphere();const group=new T.Group();group.add(new T.Mesh(g,new T.MeshLambertMaterial({vertexColors:true})));return group}


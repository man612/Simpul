import React from 'react';
import { Box } from 'lucide-react';
import { systems } from '../../model.js';
import { AnimatedText } from '../../motion-system';
import { pos } from '../../domain/plan-geometry.js';

export const color=s=>systems.find(x=>x[0]===s)?.[3]||'#737b85';
const sysIcon=s=>systems.find(x=>x[0]===s)?.[2]||Box;
export const short=s=>String(s||'').replace(/^\[DEMO\]\s*/,'').replace(/^(KLINIK|KANTOR|GUDANG|LAB)-L[12]-/,'');
export const press={scale:.97};
export function Glyph({system,size=19}){const C=sysIcon(system);return <C size={size}/>}
export function Stat({label,value}){return <div className="v-stat"><strong><AnimatedText value={String(value)}/></strong><small>{label}</small></div>}
export function MiniPlan({floor,points=[]}){return <svg viewBox="0 0 100 70" preserveAspectRatio="xMidYMid meet" aria-hidden="true"><rect width="100" height="70" rx="2" fill="#e8e6df"/>{floor?.background?<image href={floor.background} width="100" height="70" preserveAspectRatio="none"/>:<text x="50" y="35" textAnchor="middle" fill="#777" fontSize="7">Belum ada gambar denah</text>}{points.filter(pos).slice(0,50).map(d=><circle key={d.id} cx={d.x} cy={d.y*.7} r="1.5" fill={color(d.system)} stroke="#fff" strokeWidth=".4"/>)}</svg>}

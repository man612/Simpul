import React from 'react';
import {motion} from 'motion/react';
import {AssetArt} from '../../../asset-art';
import {systems} from '../../../model';
import {assetKey} from '../../../equipment-catalog';
import {physicalMeters} from '../../../scene-scale';
import {mountType} from '../../../scene-mount';
const hue=s=>systems.find(x=>x[0]===s)?.[3]||'#747b84';
export default function ScenePins({available,pinRefs,selected,drag,engine,onSelect}) {
 return <div className="scene-pins" aria-label="Penanda perangkat">{available.map(d=><button key={d.id} ref={node=>{if(node)pinRefs.current.set(d.id,node);else pinRefs.current.delete(d.id)}} type="button" data-size-m={physicalMeters(d,assetKey(d))} data-mount-type={mountType(d,assetKey(d))} className={'scene-pin '+(d.id===selected?'selected ':'')+(d.status==='Gangguan'?'warning':'')} style={{'--pin-color':hue(d.system)}} aria-label={'Pilih '+d.name} onPointerDown={ev=>{if(!drag)return;ev.stopPropagation();ev.currentTarget.setPointerCapture(ev.pointerId);engine.current?.startPinMove(d.id,ev)}} onPointerMove={ev=>{if(drag)engine.current?.dragMove(ev)}} onPointerUp={ev=>{if(drag)engine.current?.up(ev)}} onPointerCancel={()=>engine.current?.cancel()} onClick={()=>{if(!drag)onSelect(d.id)}} tabIndex={-1}><motion.span className="scene-pin-face" initial={{scale:.78,opacity:0}} animate={{scale:d.id===selected?1.13:1,opacity:1}} whileTap={{scale:.9}} transition={{type:'spring',stiffness:420,damping:29}}><AssetArt record={d} size={29}/></motion.span>{d.id===selected&&<motion.span initial={{opacity:0,y:3}} animate={{opacity:1,y:0}} className="scene-pin-label">{d.name}</motion.span>}</button>)}</div>;
}

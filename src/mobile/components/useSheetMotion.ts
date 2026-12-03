import {useLayoutEffect,useRef,type RefObject} from 'react';

type Options={open:boolean;rendered:boolean;variant:'card'|'bottom'|'drawer';flung:boolean;panelRef:RefObject<HTMLDivElement|null>;scrimRef:RefObject<HTMLDivElement|null>;onEntered:(value:boolean)=>void};
const ease='cubic-bezier(.22,1,.36,1)';
const identity='translate3d(0,0,0) scale(1)';
// WAAPI starts from the actually displayed frame on reversal. No competing CSS
// enter/exit keyframes; the drag owns inline transforms only after entry.
export function useSheetMotion({open,rendered,variant,flung,panelRef,scrimRef,onEntered}:Options){
 const panelAnim=useRef<Animation|null>(null),scrimAnim=useRef<Animation|null>(null),lastPanel=useRef<HTMLElement|null>(null);
 useLayoutEffect(()=>{
  const panel=panelRef.current,scrim=scrimRef.current;
  if(!rendered||!panel||!scrim){panelAnim.current?.cancel();scrimAnim.current?.cancel();lastPanel.current=null;return}
  const fresh=lastPanel.current!==panel;
  lastPanel.current=panel;
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const closed=variant==='card'?'translate3d(0,12px,0) scale(.98)':variant==='drawer'?'translate3d(-100%,0,0)':'translate3d(0,'+Math.ceil(panel.offsetHeight+Math.max(0,window.innerHeight-panel.getBoundingClientRect().bottom)+28)+'px,0)';
  const current=getComputedStyle(panel),fromTransform=fresh&&open?closed:current.transform==='none'?identity:current.transform,fromOpacity=fresh&&open&&variant==='card'?0:Number(current.opacity);
  const dim=fresh&&open?0:Number(getComputedStyle(scrim).opacity);
  panelAnim.current?.cancel();scrimAnim.current?.cancel();
  onEntered(false);
  const fade=scrim.animate([{opacity:dim},{opacity:open?1:0}],{duration:reduced?1:open?220:200,easing:ease,fill:'both'});scrimAnim.current=fade;
  if(!open&&flung)return;
  panel.style.transition='none';panel.style.transform='';panel.style.opacity='';
  const anim=panel.animate([{transform:reduced?identity:fromTransform,opacity:fromOpacity},{transform:open||reduced?identity:closed,opacity:open||variant!=='card'?1:0}],{duration:reduced?1:open?(variant==='bottom'?320:250):230,easing:ease,fill:'both'});
  panelAnim.current=anim;
  anim.finished.then(()=>{if(panelAnim.current!==anim)return;if(open){panel.style.transform='';panel.style.transition='';panel.style.opacity='';anim.cancel();panelAnim.current=null;onEntered(true)}}).catch(()=>{});
 },[open,rendered,variant,flung,panelRef,scrimRef,onEntered]);
 useLayoutEffect(()=>()=>{panelAnim.current?.cancel();scrimAnim.current?.cancel();lastPanel.current=null},[]);
}

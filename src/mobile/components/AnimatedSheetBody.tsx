import React,{useLayoutEffect,useRef,type ReactNode} from 'react';
import {useReducedMotion} from 'motion/react';
export default function AnimatedSheetBody({children,open,inactive=false}:{children:ReactNode,open:boolean,inactive?:boolean}){
 const outer=useRef<HTMLDivElement>(null),inner=useRef<HTMLDivElement>(null),last=useRef(children);
 const reduced=useReducedMotion();
 if(open)last.current=children;
 useLayoutEffect(()=>{
  const box=outer.current,content=inner.current;
  if(!box||!content)return;
  box.style.transition='none';
  if(!open){box.style.height=box.offsetHeight+'px';return}
  // Measure the natural content before paint, not the previous opening's height.
  box.style.height='auto';
  let target=content.offsetHeight;
  box.style.height=target+'px';
  const openedAt=performance.now();
  let frame=0;
  const observer=new ResizeObserver(()=>{
   cancelAnimationFrame(frame);
   frame=requestAnimationFrame(()=>{
    const next=content.offsetHeight;
    if(next<=0||Math.abs(next-target)<2)return;
    // The entrance transform owns opening motion. Never start a second entrance height tween.
    box.style.transition=reduced||performance.now()-openedAt<280?'none':'height 230ms cubic-bezier(.22,1,.36,1)';
    target=next;
    box.style.height=next+'px';
   });
  });
  observer.observe(content);
  return()=>{observer.disconnect();cancelAnimationFrame(frame)};
 },[open,reduced]);
 return <div ref={outer} className="game-sheet-size" style={{overflow:'hidden',flexShrink:0,maxHeight:'min(calc(100dvh - 32px), 760px)'}}><div ref={inner} inert={inactive||!open?true:undefined} className="game-sheet-inner">{open?children:last.current}</div></div>
}

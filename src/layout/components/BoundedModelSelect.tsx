import {useCallback,useEffect,useRef,useState} from 'react';
import {Select,type SelectProps} from 'antd';

export default function BoundedModelSelect(props:SelectProps<string>){
 const anchor=useRef<HTMLDivElement>(null);
 const [open,setOpen]=useState(false);
 const [bounds,setBounds]=useState({placement:'bottomLeft' as 'bottomLeft'|'topLeft',height:256,maxHeight:280});
 const measure=useCallback(()=>{
  if(!anchor.current)return false;
  const rect=anchor.current.getBoundingClientRect(),viewport=window.visualViewport;
  const top=viewport?.offsetTop||0,bottom=top+(viewport?.height||window.innerHeight);
  const below=bottom-8-rect.bottom-4,above=rect.top-top-8-4;
  const placement:'bottomLeft'|'topLeft'=below>=280||below>=above?'bottomLeft':'topLeft';
  const available=Math.max(0,placement==='bottomLeft'?below:above);
  if(rect.bottom<=top||rect.top>=bottom||available<48){setOpen(false);return false;}
  const next={placement,height:Math.min(256,available-12),maxHeight:Math.min(280,available)};
  setBounds(previous=>previous.placement===next.placement&&previous.height===next.height&&previous.maxHeight===next.maxHeight?previous:next);
  return true;
 },[]);
 useEffect(()=>{
  if(!open)return;
  const initial=anchor.current?.getBoundingClientRect();
  const initialHeight=window.visualViewport?.height||window.innerHeight;
  const initialOffset=window.visualViewport?.offsetTop||0;
  const close=()=>{const rect=anchor.current?.getBoundingClientRect();if(!rect||!initial||Math.abs(rect.top-initial.top)>1||Math.abs(rect.bottom-initial.bottom)>1||Math.abs((window.visualViewport?.height||window.innerHeight)-initialHeight)>1||Math.abs((window.visualViewport?.offsetTop||0)-initialOffset)>1)setOpen(false);};
  const onScroll=(event:Event)=>{if(event.target instanceof Element&&event.target.closest('.ant-select-dropdown'))return;close();};
  window.addEventListener('resize',close);window.addEventListener('scroll',onScroll,true);
  window.visualViewport?.addEventListener('resize',close);window.visualViewport?.addEventListener('scroll',close);
  return()=>{window.removeEventListener('resize',close);window.removeEventListener('scroll',onScroll,true);window.visualViewport?.removeEventListener('resize',close);window.visualViewport?.removeEventListener('scroll',close);};
 },[open,measure]);
 return <div ref={anchor} style={{minWidth:0}}><Select {...props} open={open} onOpenChange={next=>setOpen(next?measure():false)}
  getPopupContainer={()=>document.body} placement={bounds.placement} listHeight={bounds.height}
  styles={{popup:{root:{maxHeight:bounds.maxHeight,overflowY:'auto',maxWidth:'calc(100vw - 16px)'}}}}/></div>;
}

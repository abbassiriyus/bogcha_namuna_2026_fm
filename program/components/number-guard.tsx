'use client';
import {useEffect} from 'react';

/**
 * A sum changes only when it is typed. The browser also changes the number field the cursor stands in when the mouse
 * wheel turns over it or an up / down key is pressed, by one: the window was scrolled to its «Save» and 2 800 000 was
 * saved as 2 799 996 (15.12). The wheel now scrolls the window, the two keys do nothing, for every number field.
 */
export function NumberGuard() {
  useEffect(()=>{
    const field=(e:Event)=>e.target instanceof HTMLInputElement&&e.target.type==='number'?e.target:null;
    const wheel=(e:WheelEvent)=>{const input=field(e);if(input&&input===document.activeElement)input.blur();};
    const key=(e:KeyboardEvent)=>{if((e.key==='ArrowUp'||e.key==='ArrowDown')&&field(e))e.preventDefault();};
    document.addEventListener('wheel',wheel,{capture:true,passive:true});
    document.addEventListener('keydown',key,true);
    return ()=>{document.removeEventListener('wheel',wheel,true);document.removeEventListener('keydown',key,true);};
  },[]);
  return null;
}

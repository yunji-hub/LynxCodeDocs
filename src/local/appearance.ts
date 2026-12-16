import { useSyncExternalStore } from 'react';
export type ColorMode = 'light' | 'dark';
export const colorMode = ():ColorMode => localStorage.getItem('genrev-theme') === 'dark' ? 'dark' : 'light';
const subscribe = (callback:()=>void) => { window.addEventListener('genrev-theme-change',callback); return ()=>window.removeEventListener('genrev-theme-change',callback); };
export const useColorMode = () => useSyncExternalStore(subscribe,colorMode);
export function setColorMode(mode:ColorMode){localStorage.setItem('genrev-theme',mode);document.documentElement.dataset.theme=mode;window.dispatchEvent(new Event('genrev-theme-change'));}
document.documentElement.dataset.theme=colorMode();

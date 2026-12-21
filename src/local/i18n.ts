import dayjs from 'dayjs';
import 'dayjs/locale/zh-cn';
import 'dayjs/locale/en';
﻿import { useSyncExternalStore } from 'react';
import en from './en.json';
export const language = () => localStorage.getItem('genrev-language') === 'en' ? 'en' : 'zh';
const subscribe = (callback:()=>void) => {window.addEventListener('genrev-language-change',callback);return ()=>window.removeEventListener('genrev-language-change',callback);};
export const useLanguage = () => useSyncExternalStore(subscribe,language);
export function setLanguage(value:string){localStorage.setItem('genrev-language',value==='en'?'en':'zh');dayjs.locale(value==='en'?'en':'zh-cn');document.documentElement.lang=value==='en'?'en':'zh-CN';window.dispatchEvent(new Event('genrev-language-change'));}
export const t = (value:string):string => language()==='en' ? (en as Record<string,string>)[value] || value : value;
document.documentElement.lang=language()==='en'?'en':'zh-CN';

dayjs.locale(language()==='en'?'en':'zh-cn');

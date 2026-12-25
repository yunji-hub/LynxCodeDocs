// Cache only catalog IDs and labels. Provider credentials never enter this store.
const key='open-core-model-display-labels';
let cache:Record<string,string>={};
try{const value=JSON.parse(localStorage.getItem(key)||'{}');if(value&&typeof value==='object'&&!Array.isArray(value))cache=value;}catch{}
export function rememberModelLabels(models:Array<{provider?:string;name:string;label?:string}>){
 try{for(const model of models){const id=model.provider+'\0'+model.name;const label=model.label||model.name;if(typeof label==='string'&&label.trim()&&label.length<=160&&!/[\u0000-\u001f\u007f]|https?:\/\/|Bearer\s|sk-|ghp_|github_pat_/i.test(label)){delete cache[id];cache[id]=label.trim();}}const entries=Object.entries(cache).slice(-2000);cache=Object.fromEntries(entries);localStorage.setItem(key,JSON.stringify(cache));}catch{}
}
export function modelDisplayName(provider:string,model:string,fallback?:string):string{
 try{const label=cache[provider+'\0'+model];return typeof label==='string'&&label.trim()?label:(fallback||model);}catch{return fallback||model;}
}

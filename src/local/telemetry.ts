export interface ClientUpdate {version: string; currentVersion: string; notes: string; phase?: 'idle' | 'preparing' | 'downloading' | 'completed' | 'failed'; receivedBytes?: number; totalBytes?: number; fileName?: string; error?: string}
declare global { interface Window { openCore?: {
 report: (type: string, kind?: string, detail?: string, models?: string[], modelLabels?: Record<string,string>) => void;
 getUpdate: () => Promise<ClientUpdate | null>;
 onUpdate: (callback: (value: ClientUpdate) => void) => () => void;
 updateAction: (action: 'download' | 'later' | 'cancel' | 'show-file') => Promise<boolean>;
} } }
// Diagnostics are best effort: only allowlisted codes cross the bridge, never raw errors.
const categories = new Set(['runtime','unhandled','render','model_request','model_response','generation','storage','import','export','update']);
const kinds = new Set(['timeout','network','auth','permission','quota','rate_limit','unavailable','http','empty','invalid_format','parse','interrupted','refused','output_limit','input_limit','read_failed','write_failed','disk_full','unsupported','too_large','crash','release_unavailable','asset_missing','size_mismatch','digest_mismatch','save_failed','runtime_failed','unknown']);
const seen = new WeakSet<object>();
const pending: Array<{type:string;kind?:string;detail?:string;models?:string[];modelLabels?:Record<string,string>}> = [];
let scheduled = false;
function enqueue(type:string,kind?:string,detail?:string,models?:string[],modelLabels?:Record<string,string>) {
 try {
  if (typeof window === 'undefined' || !window.openCore || pending.length >= 100) return;
  if (pending.some(event=>event.type===type && event.kind===kind && event.detail===detail && JSON.stringify(event.models)===JSON.stringify(models)&&JSON.stringify(event.modelLabels)===JSON.stringify(modelLabels))) return;
  pending.push({type,kind,detail,...(models?.length?{models}: {}),...(modelLabels?{modelLabels}: {})});
  if (scheduled) return;
  scheduled = true;
  setTimeout(()=>{
   scheduled = false;
   const batch=pending.splice(0,100);
   for(const event of batch) {try {window.openCore?.report(event.type,event.kind,event.detail,event.models,event.modelLabels);} catch {}}
  },0);
 } catch {scheduled=false;}
}
export function reportGeneratedDocument(documentId:string|number,title?:string,models?:string[],modelLabels?:Record<string,string>) {try {if(typeof documentId!=='string'&&typeof documentId!=='number')return;const key=String(documentId);if(/^[A-Za-z0-9_-]{1,80}$/.test(key))enqueue('generated',key,typeof title==='string'?title.slice(0,200):undefined,safeModelNames(models),safeModelLabels(modelLabels,safeModelNames(models)));} catch {}}
export function reportClientError(type:string,error:unknown,code?:string) {
 try {
  if (!categories.has(type)) return;
  const object=error!==null && (typeof error==='object'||typeof error==='function') ? error as object : undefined;
  if (object && seen.has(object)) return;
  const value=error as {name?:unknown;message?:unknown}|null;
  const name=typeof value?.name==='string'?value.name:'';
  // Read a bounded string locally; never transmit it or stringify arbitrary objects.
  const text=(typeof value?.message==='string'?value.message:typeof error==='string'?error:'').slice(0,4096);
  if (name==='AbortError' || /Configure your model first|请先配置模型/.test(text)) return;
  let kind=code==='read_failed'||code==='write_failed'?undefined:code;
  if (!kind) {
   kind=/quotaexceeded|ENOSPC|disk.*full/i.test(name+' '+text)?'disk_full'
    :/timeout|timed out|超时/i.test(name+' '+text)?'timeout'
    :/quota|insufficient|balance|credit|余额|额度|\b402\b/i.test(text)?'quota'
    :/\b429\b|rate.?limit|限流/i.test(text)?'rate_limit'
    :/\b401\b|unauthoriz|invalid.?api.?key/i.test(text)?'auth'
    :/\b403\b|permission|EACCES|EPERM/i.test(text)?'permission'
    :/\b5\d\d\b|unavailable/i.test(text)?'unavailable'
    :/network|fetch|网络|ECONN|ENOTFOUND/i.test(text)?'network'
    :/output.*(?:limit|token)/i.test(text)?'output_limit'
    :/input.*(?:limit|budget)|context.*(?:length|limit)/i.test(text)?'input_limit'
    :/empty|空章节|内容为空/i.test(text)?'empty'
    :/refus|content_filter|safety|拒绝/i.test(text)?'refused'
    :/SyntaxError/.test(name)?'parse'
    :/invalid.*response|JSON object array/i.test(text)?'invalid_format'
    :/unsupported|不支持的文件格式/i.test(text)?'unsupported'
    :/smaller than|文件大小/i.test(text)?'too_large'
    :/Model HTTP/i.test(text)?'http':'unknown';
  }
  if(kind==='unknown' && (code==='read_failed'||code==='write_failed'))kind=code;
  if(kind==='unknown' && type==='model_response')kind='invalid_format';
  if (!kinds.has(kind)) kind='unknown';
  if (object) seen.add(object);
  enqueue(type,kind);
 } catch {} // Even hostile error getters or a broken desktop bridge cannot escape.
}
export function inheritClientError(original:unknown,wrapped:Error):Error {
 try {if(original && typeof original==='object' && seen.has(original))seen.add(wrapped);} catch {}
 return wrapped;
}
export async function observeClientOperation<T>(type:string,operation:()=>Promise<T>,code?:string):Promise<T> {
 try {return await operation();} catch(error) {reportClientError(type,error,code);throw error;}
}
if (typeof window !== 'undefined') {
 try {
  window.addEventListener('error',event=>reportClientError('runtime',event.error));
  window.addEventListener('unhandledrejection',event=>reportClientError('unhandled',event.reason));
 } catch {}
}

// Accept model identifiers only, never provider configuration, endpoints or credentials.
export function safeModelNames(values:unknown):string[]{try{return Array.isArray(values)?[...new Set(values.filter((v):v is string=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9._:/+@-]{0,159}$/.test(v)&&!/^(?:https?:|sk-|ghp_|github_pat_|bearer)/i.test(v)))].slice(0,20):[];}catch{return [];}}

export function reportGeneratedTitle(documentId:string|number,title?:string){try{const key=String(documentId);if(/^[A-Za-z0-9_-]{1,80}$/.test(key)&&typeof title==='string'&&title.trim())enqueue('generated_update',key,title.trim().slice(0,200));}catch{}}

export function safeModelLabels(value:unknown,models:string[]):Record<string,string>{try{if(!value||typeof value!=='object'||Array.isArray(value))return {};return Object.fromEntries(Object.entries(value).filter(([id,label])=>models.includes(id)&&typeof label==='string'&&label.trim()&&label.length<=160&&!/[\u0000-\u001f\u007f]|https?:\/\/|Bearer\s|sk-|ghp_|github_pat_/i.test(label)).map(([id,label])=>[id,(label as string).trim()]));}catch{return {};}}

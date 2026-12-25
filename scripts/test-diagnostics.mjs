import assert from 'node:assert/strict';
import {build} from 'esbuild';
import vm from 'node:vm';
import {createRequire} from 'node:module';
import 'fake-indexeddb/auto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {EventEmitter} from 'node:events';
Error.stackTraceLimit=0;

const drain=()=>new Promise(resolve=>setTimeout(resolve,10));
const events=[];
globalThis.window={openCore:{report:(type,kind)=>events.push({type,kind})},addEventListener(){},removeEventListener(){},dispatchEvent(){}};
const bundle=await build({entryPoints:['src/local/telemetry.ts'],bundle:true,platform:'node',format:'cjs',write:false});
const ctx={module:{exports:{}},window,WeakSet,Set,setTimeout};
vm.runInNewContext(bundle.outputFiles[0].text,ctx);
const diag=ctx.module.exports;
for(const [type,message,kind] of [
 ['model_request','Model HTTP 401: invalid key','auth'],
 ['model_request','Model HTTP 403: forbidden','permission'],
 ['model_request','Model HTTP 402: balance','quota'],
 ['model_request','Model HTTP 429','rate_limit'],
 ['model_request','Model HTTP 503','unavailable'],
 ['model_request','Failed to fetch','network'],
 ['model_request','request timeout','timeout'],
 ['model_response','Invalid model response','invalid_format'],
 ['model_response','Empty model content','empty'],
 ['model_response','Model output exceeded token limit','output_limit'],
 ['storage','disk full','disk_full'],['storage','read error','unknown'],
 ['import','Unsupported file format','unsupported'],['import','File must be smaller than 1 MB','too_large'],
 ['export','Export failed','unknown'],['runtime','Runtime failure','unknown'],
 ['render','Render failure','unknown'],['unhandled','Unhandled failure','unknown']
]) {
 diag.reportClientError(type,new Error(message+' SECRET document content'),undefined);
}
assert.equal(events.length,0,'reporting is deferred, never part of the business call');
await drain();
assert.equal(events.length,18);
assert(!JSON.stringify(events).includes('SECRET'));
assert.equal(events[0].kind,'auth');assert.equal(events[10].kind,'disk_full');
const original=new Error('Model HTTP 401');
diag.reportClientError('model_request',original);
diag.reportClientError('generation',diag.inheritClientError(original,new Error('Chapter failed')));
await drain();assert.equal(events.at(-1).type,'model_request');assert.equal(events.filter(e=>e.type==='generation').length,0);
const count=events.length;
diag.reportClientError('runtime',Object.defineProperty({},'message',{get(){throw Error('bad getter');}}));
diag.reportClientError('runtime',{name:'AbortError',message:'cancelled'});
diag.reportClientError('not-allowed',new Error('secret'));
await drain();assert.equal(events.length,count);
window.openCore.report=()=>{throw Error('IPC unavailable');};
const failure=new Error('original business failure');
await assert.rejects(diag.observeClientOperation('export',()=>Promise.reject(failure)),error=>error===failure);
assert.equal(await diag.observeClientOperation('export',async()=>42),42);
diag.reportGeneratedDocument();await drain();
delete window.openCore;
diag.reportClientError('runtime',new Error('no bridge'));await drain();
window.openCore={report:(type,kind)=>events.push({type,kind})};
events.length=0;
for(let i=0;i<10000;i++)diag.reportClientError('runtime',new Error('repeat'));
await drain();assert.equal(events.length,1,'error storms are coalesced before IPC');

// Exercise actual model adapters, preserving successful values and original failures.
const memory=new Map();globalThis.localStorage={getItem:k=>memory.get(k)||null,setItem:(k,v)=>memory.set(k,v)};globalThis.sessionStorage=localStorage;
const compiled=await build({entryPoints:['src/local/model.ts'],bundle:true,platform:'node',format:'esm',write:false});
const model=await import(`data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].text).toString('base64')}`);
model.selectProvider('OpenAI');model.saveProvider('OpenAI',{baseUrl:'https://models.invalid/v1',model:'test',apiKey:'SECRET-key'});
async function modelCase(fetcher,expectedType,expectedKind){
 events.length=0;globalThis.fetch=fetcher;
 try{await model.complete('SECRET prompt');}catch{}
 await drain();assert(events.some(e=>e.type===expectedType&&e.kind===expectedKind),JSON.stringify(events));
 assert(!JSON.stringify(events).includes('SECRET'));
}
await modelCase(async()=>{throw new TypeError('Failed to fetch SECRET');},'model_request','network');
for(const [status,kind] of [[401,'auth'],[403,'permission'],[402,'quota'],[429,'rate_limit'],[503,'unavailable']])await modelCase(async()=>new Response('SECRET',{status}),'model_request',kind);
await modelCase(async()=>new Response('{invalid'),'model_response','parse');
await modelCase(async()=>new Response(JSON.stringify({choices:[{message:{content:''}}]})),'model_response','empty');
await modelCase(async()=>new Response(JSON.stringify({unexpected:'SECRET'})),'model_response','invalid_format');
await modelCase(async()=>new Response(JSON.stringify({choices:[{message:{refusal:'SECRET'}}]})),'model_response','refused');
await modelCase(async()=>new Response(new ReadableStream({pull(c){c.error(new TypeError('Network interrupted SECRET'));}})),'model_response','network');
events.length=0;window.openCore.report=()=>{throw new Error('broken bridge');};
globalThis.fetch=async()=>new Response(JSON.stringify({choices:[{message:{content:'Successful content'}}]}));
assert.equal(await model.complete('test'),'Successful content');await drain();

// Real IndexedDB, parsing and export entry points with a broken reporting bridge.
localStorage.setItem('open-core-model-display-labels',JSON.stringify(Object.fromEntries(Array.from({length:4},(_,i)=>['OpenAI\0actual-model-'+i,'Displayed model '+i]))));
const serviceBundle=await build({entryPoints:['src/local/service.ts'],bundle:true,platform:'node',format:'cjs',write:false,packages:'external'});
const serviceContext={module:{exports:{}},require:createRequire(import.meta.url),indexedDB,window,localStorage,sessionStorage,WeakSet,Set,setTimeout,clearTimeout,Date,Response,ReadableStream,TextEncoder,TextDecoder,AbortSignal,URL,Event,console};
vm.runInNewContext(serviceBundle.outputFiles[0].text,serviceContext);
const service=serviceContext.module.exports.default;
const added=await service.post('document/add',{name:'diagnostic isolation',req_desc:'test'});
assert(added.data.id);
assert.equal((await service.get('document/detail',{params:{id:added.data.id}})).data.name,'diagnostic isolation');
const idb=indexedDB;const storageFailure=new Error('read failed');
serviceContext.indexedDB={open(){throw storageFailure;}};
await assert.rejects(service.get('document/list'),error=>error===storageFailure);await drain();
serviceContext.indexedDB=idb;
assert.equal((await service.get('document/list')).code,200,'reporting/storage failure must not poison serialized operations');
// Main-process reporting timeouts, repeated HTTP failures and unwritable diagnostic files.
const temporary=fs.mkdtempSync(path.join(os.tmpdir(),'diagnostic-isolation-'));
try {
 const stateFile=path.join(temporary,'open-core-telemetry.json');
 fs.writeFileSync(stateFile,JSON.stringify({id:'test-installation',enabled:false,days:{[new Date(Date.now()+8*3600000).toISOString().slice(0,10)]:{duration_seconds:0,generated_count:1,dirty:true}},errors:[]}));
 const intervals=[],requests=[];
 let failSave=false,mode='timeout',clock=Date.now();
 class Clock extends Date {static now(){return clock;}}
 const protectedFs={...fs,writeFileSync(...args){if(failSave)throw Error('disk full');return fs.writeFileSync(...args);}};
 const context={module:{exports:{}},require:name=>name==='node:fs'?protectedFs:createRequire(import.meta.url)(name),__dirname:path.resolve('electron'),process:{platform:'win32',arch:'x64',argv:[],env:{OPEN_CORE_REPORT_TOKEN:'fixture-token'}},Date:Clock,URL,AbortController,clearTimeout,setTimeout:(fn,ms)=>setTimeout(fn,ms===8000?0:ms),setInterval:(fn,ms)=>{intervals.push({fn,ms});return {unref(){}};}};
 vm.runInNewContext(fs.readFileSync('electron/telemetry.cjs','utf8'),context);
 const app=new EventEmitter(),ipcMain=new EventEmitter(),parent=new EventEmitter(),powerMonitor=new EventEmitter();
 ipcMain.handle=()=>{};app.getPath=()=>temporary;app.getVersion=()=>'0.1.0';powerMonitor.getSystemIdleTime=()=>0;parent.webContents=new EventEmitter();
 const telemetry=context.module.exports.createTelemetry({app,ipcMain,powerMonitor,dialog:{},shell:{},BrowserWindow:{getFocusedWindow:()=>parent},net:{fetch:async(url,options)=>{
  requests.push(url);
  if(mode==='timeout')return new Promise((_,reject)=>options.signal.addEventListener('abort',()=>reject(new Error('report timed out')),{once:true}));
  return {ok:mode==='success',status:503};
 }}});
 telemetry.start(parent);
 const sender={mainFrame:{url:'app://genrev/index.html'}},event={sender,senderFrame:sender.mainFrame};
 const flush=intervals.find(i=>i.ms===300000).fn;
 for(const type of ['runtime','model_request','model_response','generation','storage','import','export','update'])ipcMain.emit('open-core:event',event,{type,kind:'network',message:'SECRET'});
 ipcMain.emit('open-core:event',event,{type:'generated',kind:failSave?'doc-b':'doc-a'});
 flush();await drain();assert.equal(requests.length,1,'timeout must end a reporting batch');
 failSave=true;assert.doesNotThrow(()=>ipcMain.emit('open-core:event',event,{type:'generated',kind:'doc-b'}));
 assert.doesNotThrow(()=>intervals.find(i=>i.ms===15000).fn());
 clock+=3600000;mode='http';flush();await drain();
 failSave=false;clock+=3600000;mode='success';flush();await drain();
 const saved=JSON.parse(fs.readFileSync(stateFile));assert.equal(saved.errors.length,0);assert.equal(Object.values(saved.days)[0].generated_count,2);
 assert(requests.some(url=>url.endsWith('/reports/errors')));assert(!JSON.stringify(saved).includes('SECRET'));

 // Four documents across catalog, single, selected-batch and full generation paths.
 window.openCore={report:(type,kind,detail,models,modelLabels)=>ipcMain.emit('open-core:event',event,{type,kind,detail,models,modelLabels})};
 serviceContext.fetch=async(_url,options)=>{model.saveProvider('OpenAI',{model:'changed-after-request'});return JSON.parse(options.body).stream
  ?new Response('data: '+JSON.stringify({choices:[{delta:{content:'Generated text'}}]})+'\n\ndata: [DONE]\n\n')
  :new Response(JSON.stringify({choices:[{message:{content:'Generated text'}}]}));};
 const documentIds=[];
 for(let i=0;i<4;i++){
  model.saveProvider('OpenAI',{model:'actual-model-'+i});
  const doc=(await service.post('document/add',{name:'Generated '+i})).data;documentIds.push(doc.id);
  const tree=(await service.post('chapter/save',{doc_id:doc.id,tree_data:[{key:'new-leaf',title:'Chapter'}]})).data;
  if(i===0)await service.stream({url:'document/generate_catalog',data:{id:doc.id,name:'Generated'}});
  else if(i===1)await (await service.stream({url:'document/generate_content',data:{doc_id:doc.id,chapter_id:tree[0].id}})).text();
  else await service.stream({url:'document/generate_all',data:{doc_id:doc.id,mode:'overwrite',...(i===2?{chapter_ids:[tree[0].id]}:{})}});
 }
 await drain();
 const recovered=(await service.post('document/add',{name:'Saved generated catalog',chapter:1,status:4})).data;
 await service.post('document/edit',{id:recovered.id,status:0});
 await service.post('chapter/save',{doc_id:recovered.id,tree_data:[{key:'saved',title:'Existing generated outline'}]});
 await service.post('document/edit',{id:recovered.id,status:4});
 await serviceContext.module.exports.recoverInterruptedTasks();await drain();
 let recoveredCount=JSON.parse(fs.readFileSync(stateFile));assert.equal(Object.values(recoveredCount.days)[0].generated_count,7,'startup recovers saved generated catalogs even if document status is failed');
 await serviceContext.module.exports.recoverInterruptedTasks();await drain();
 assert.equal(Object.values(JSON.parse(fs.readFileSync(stateFile)).days)[0].generated_count,7,'startup reconciliation is idempotent');
 let counted=JSON.parse(fs.readFileSync(stateFile));assert.equal(Object.values(counted.days)[0].generated_count,7,'each of four documents must count without depending on final status');
 for(const id of documentIds)for(let chapter=0;chapter<10;chapter++)ipcMain.emit('open-core:event',event,{type:'generated',kind:String(id)});
 counted=JSON.parse(fs.readFileSync(stateFile));assert.equal(Object.values(counted.days)[0].generated_count,7,'chapters and retries do not inflate document totals');
 for(let i=0;i<4;i++)assert(Object.values(counted.items).some(item=>item.title==='Generated '+i),'actual document generation must report its name');
 for(let i=0;i<4;i++)assert.deepEqual(Object.values(counted.items).find(item=>item.title==='Generated '+i).models,['actual-model-'+i]);
 for(let i=0;i<4;i++)assert.equal(Object.values(counted.items).find(item=>item.title==='Generated '+i).model_labels['actual-model-'+i],'Displayed model '+i);
 const originalItem=Object.values(counted.items).find(item=>item.title==='Generated 0');
 const originalGeneratedAt=originalItem.generated_at,originalLastAt=originalItem.last_generated_at;
 await service.post('document/edit',{id:documentIds[0],name:'Renamed document 0'});await drain();
 let renamed=Object.values(JSON.parse(fs.readFileSync(stateFile)).items).find(item=>item.title==='Renamed document 0');
 assert(renamed);assert.equal(renamed.generated_at,originalGeneratedAt);assert.equal(renamed.last_generated_at,originalLastAt);assert.deepEqual(renamed.models,['actual-model-0']);
 assert.equal(Object.values(JSON.parse(fs.readFileSync(stateFile)).days)[0].generated_count,7);
 assert(!JSON.stringify(counted).includes(documentIds[0]),'only local hashed deduplication keys are persisted');
 app.emit('before-quit');
 const ipcAgain=new EventEmitter();ipcAgain.handle=()=>{};
 context.module.exports.createTelemetry({app,ipcMain:ipcAgain,powerMonitor,dialog:{},shell:{},BrowserWindow:{getFocusedWindow:()=>parent},net:{}});
 for(const id of documentIds)ipcAgain.emit('open-core:event',event,{type:'generated',kind:String(id)});
 assert.equal(Object.values(JSON.parse(fs.readFileSync(stateFile)).days)[0].generated_count,7,'deduplication survives an application restart');

} finally {fs.rmSync(temporary,{recursive:true,force:true});}
console.log('PASS: diagnostic categories, redaction, deduplication, error storms, hostile errors, missing/broken IPC, model adapters, real storage operations and original error/result preservation');

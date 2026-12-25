const assert = require('node:assert/strict');
const {EventEmitter}=require('node:events');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const crypto=require('node:crypto');
const root=path.resolve(__dirname,'..');
async function scenario(options={}){
 let cleanup=()=>{};
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'docs-update-'));
 try {
 const file=path.join(dir,'installer.exe'), payload=Buffer.from('test installer bytes, not executable');
 const assetName='LynxCodeDocs-windows-x64-setup-0.2.0.exe';
 const tag=options.bareTag?'0.2.0':'v0.2.0';
 const assetUrl=`https://github.com/yunji-hub/LynxCodeDocs/releases/download/${tag}/${assetName}`;
 const asset={name:assetName,state:'uploaded',size:payload.length,digest:'sha256:'+crypto.createHash('sha256').update(payload).digest('hex'),browser_download_url:assetUrl,...options.asset};
 const source=fs.readFileSync(path.join(root,'electron/telemetry.cjs'),'utf8');
 fs.writeFileSync(path.join(dir,'open-core-telemetry.json'),JSON.stringify({id:'test-instance',enabled:false,days:{},errors:[]}));
 const c={module:{exports:{}},require,__dirname:path.join(root,'electron'),process:{platform:'win32',arch:'x64',env:{},argv:[]},Date,URL,AbortController,setTimeout,clearTimeout,setInterval:()=>({unref(){}})};
 vm.runInNewContext(source,c);
 const app=new EventEmitter();app.getPath=()=>dir;app.getVersion=()=>'0.1.0';
 const ipcMain=new EventEmitter(),powerMonitor=new EventEmitter(),parent=new EventEmitter();parent.webContents=new EventEmitter();
 const handlers=new Map();ipcMain.handle=(name,fn)=>handlers.set(name,fn);
 const dialogs=[],calls=[],notifications=[],folders=[];
 parent.webContents.send=(channel,payload)=>notifications.push({channel,payload});
 const telemetry=c.module.exports.createTelemetry({app,ipcMain,powerMonitor,net:{fetch:async endpoint=>{
  calls.push(endpoint);
  if(options.offline)throw new Error('offline');
  if(endpoint.includes('/api/v1/versions/check'))return {ok:true,json:async()=>({update_available:true,latest:{version:'0.2.0',notes:'New version\n<script>untrusted notes</script>',releases_url:options.url||'https://github.com/yunji-hub/LynxCodeDocs/releases'}})};
  if(endpoint.startsWith('https://api.github.com/')){
   if(options.missingRelease || (options.bareTag && endpoint.endsWith('/v0.2.0')))return {ok:false,status:404};
   return {ok:true,json:async()=>({tag_name:tag,assets:[{...asset,name:'LynxCodeDocs-mac-arm64-0.2.0.dmg'},asset]})};
  }
  assert.equal(endpoint,assetUrl,'only the validated installer URL may be requested');
  if(options.interrupt)return new Response(new ReadableStream({start(controller){controller.enqueue(payload.subarray(0,2));}}));
  return new Response(options.short?payload.subarray(0,2):payload);
 }},dialog:{showMessageBox:async()=>{throw Error('Updates must not use native message boxes');},showSaveDialog:async(_parent,settings)=>{dialogs.push(settings);return {canceled:!!options.cancelSave,filePath:file};}},shell:{showItemInFolder:f=>folders.push(f)},BrowserWindow:{getFocusedWindow:()=>parent}});
 cleanup=()=>app.emit('before-quit');
 const sender={mainFrame:{url:'app://genrev/index.html'}},event={sender,senderFrame:sender.mainFrame};
 const get=()=>handlers.get('open-core:update:get')(event);
 const act=(action,e=event)=>handlers.get('open-core:update:action')(e,action);
 assert.equal(get(),null,'subscribing before the startup check is safe');
 telemetry.start(parent);parent.webContents.emit('did-finish-load');
 for(let i=0;i<5;i++)await new Promise(r=>setImmediate(r));
 if(options.offline||options.url){assert.equal(get(),null);assert.equal(notifications.length,0);assert.equal(await act('download'),false);return;}
 assert.equal(calls.length,1);assert.equal(notifications.length,1);assert.equal(notifications[0].channel,'open-core:update');
 assert.equal(get().version,'0.2.0');assert.equal(get().currentVersion,'0.1.0');
 assert(!JSON.stringify(get()).includes('releases_url'));
 assert.equal(await act('download',{sender,senderFrame:{}}),false);
 assert.equal(await act('https://example.com'),false);assert.equal(dialogs.length,0);
 const pending=act('download');
 if(options.interrupt){
  for(let i=0;i<100&&get().phase!=='downloading';i++)await new Promise(r=>setImmediate(r));
  assert.equal(await act('download'),false,'concurrent download must be rejected');
  assert.equal(await act('cancel'),true);
 }
 const result=await pending;
 if(options.expectedError || options.interrupt){
  assert.equal(result,false);assert.equal(get().phase,'failed');assert.equal(get().error,options.expectedError||'download_stopped');assert(!fs.existsSync(file));
 } else if(options.cancelSave){assert.equal(result,false);assert.equal(get().phase,'idle');assert(!fs.existsSync(file));}
 else {
  assert.equal(result,true);assert.deepEqual(fs.readFileSync(file),payload);assert.equal(get().phase,'completed');
  assert.equal(get().receivedBytes,payload.length);assert.equal(get().fileName,assetName);
  assert.equal(await act('show-file'),true);assert.deepEqual(folders,[file]);
 }
 assert(!fs.readdirSync(dir).some(f=>f.endsWith('.part')),'partial downloads must be removed');
 assert.equal(await act('later'),true);assert.equal(get(),null);
 } finally {cleanup();fs.rmSync(dir,{recursive:true,force:true});}
}
(async()=>{
 await scenario();await scenario({bareTag:true});
 await scenario({offline:true});await scenario({url:'https://example.com/download'});
 await scenario({cancelSave:true});await scenario({interrupt:true});
 await scenario({missingRelease:true,expectedError:'release_unavailable'});
 await scenario({asset:{browser_download_url:'https://example.com/installer.exe'},expectedError:'asset_missing'});
 await scenario({asset:{name:'LynxCodeDocs-windows-arm64-setup-0.2.0.exe'},expectedError:'asset_missing'});
 await scenario({short:true,expectedError:'size_mismatch'});
 await scenario({asset:{digest:'sha256:'+'0'.repeat(64)},expectedError:'digest_mismatch'});
 console.log('PASS: in-app updates, direct GitHub download, platform asset selection, trusted IPC, progress, cancellation, incomplete-file cleanup, SHA256, silent offline checks');
})().catch(e=>{console.error(e);process.exitCode=1;});

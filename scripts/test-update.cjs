const assert = require('node:assert/strict');
const {EventEmitter}=require('node:events');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const root=path.resolve(__dirname,'..');
async function scenario(url,offline=false){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'docs-update-'));
 const source=fs.readFileSync(path.join(root,'electron/telemetry.cjs'),'utf8');
 fs.writeFileSync(path.join(dir,'open-core-telemetry.json'),JSON.stringify({id:'test-instance',enabled:false,days:{},errors:[]}));
 const c={module:{exports:{}},require,__dirname:path.join(root,'electron'),process:{platform:'win32',env:{},argv:[]},Date,URL,AbortController,setTimeout,clearTimeout,setInterval:()=>({unref(){}})};
 vm.runInNewContext(source,c);
 const app=new EventEmitter();app.getPath=()=>dir;app.getVersion=()=>'0.1.0';
 const ipcMain=new EventEmitter(),powerMonitor=new EventEmitter(),parent=new EventEmitter();parent.webContents=new EventEmitter();
 const opened=[],dialogs=[],calls=[];
 const telemetry=c.module.exports.createTelemetry({app,ipcMain,powerMonitor,net:{fetch:async endpoint=>{calls.push(endpoint);if(offline)throw new Error('offline');return {ok:true,json:async()=>({update_available:true,latest:{version:'0.2.0',notes:'New version',releases_url:url}})};}},dialog:{showMessageBox:async(p,options)=>{dialogs.push(options);return {response:0};}},shell:{openExternal:async u=>opened.push(u)},Menu:{setApplicationMenu(){},buildFromTemplate(x){return x;}},BrowserWindow:{getFocusedWindow:()=>parent}});
 telemetry.start(parent);parent.webContents.emit('did-finish-load');
 for(let i=0;i<5;i++)await new Promise(r=>setImmediate(r));
 fs.rmSync(dir,{recursive:true,force:true});
 return {opened,dialogs,calls};
}
(async()=>{
 const url='https://github.com/yunji-hub/LynxCodeDocs/releases/tag/v0.2.0';
 const good=await scenario(url);assert.deepEqual(good.opened,[url]);assert.equal(good.dialogs.length,1);assert.equal(good.calls.length,1);
 const bad=await scenario('https://example.com/download');assert.equal(bad.opened.length,0);assert.equal(bad.dialogs.length,0);
 const offline=await scenario(url,true);assert.equal(offline.opened.length,0);assert.equal(offline.dialogs.length,0);
 console.log('PASS: startup version prompt, trusted Releases link, silent offline failure, checks independent of telemetry consent');
})().catch(e=>{console.error(e);process.exitCode=1;});

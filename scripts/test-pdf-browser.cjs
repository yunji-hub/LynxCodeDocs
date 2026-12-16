// Run after npm run build: electron scripts/test-pdf-browser.cjs
const {app,BrowserWindow,protocol,net}=require('electron');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const http=require('node:http');
const {pathToFileURL}=require('node:url');
const root=path.resolve('dist');
const cache=path.resolve('node_modules/.cache/pdf-browser');
fs.mkdirSync(cache,{recursive:true});
app.setPath('userData',path.join(cache,'profile'));
app.on('window-all-closed',()=>{});
protocol.registerSchemesAsPrivileged([{scheme:'app',privileges:{standard:true,secure:true,supportFetchAPI:true,corsEnabled:true}}]);
const timer=setTimeout(()=>{console.error('PDF browser test timed out');app.exit(1);},120000);
const server=http.createServer((request,response)=>{
    const file=path.resolve(root,'.'+decodeURIComponent(new URL(request.url,'http://localhost').pathname));
    if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||fs.statSync(file).isDirectory()){response.writeHead(404);response.end();return;}
    response.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.html')?'text/html':file.endsWith('.css')?'text/css':'application/octet-stream');
    fs.createReadStream(file).pipe(response);
});
app.whenReady().then(async()=>{
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    protocol.handle('app',request=>{
        const url=new URL(request.url);const file=path.resolve(root,'.'+decodeURIComponent(url.pathname));
        if(url.host!=='genrev'||!file.startsWith(root+path.sep))return new Response('Forbidden',{status:403});
        return net.fetch(pathToFileURL(file).href);
    });
    const chunk=fs.readdirSync(path.join(root,'assets')).find(name=>/^pdf-[\w-]+\.js$/.test(name));
    assert.ok(chunk);
    for(const base of [`http://127.0.0.1:${server.address().port}`,'app://genrev']){
        const win=new BrowserWindow({show:false,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false}});
        win.webContents.setWindowOpenHandler(()=>{throw new Error('PDF export must not open a window');});
        await win.loadURL(base+'/index.html');
        const saved=path.join(cache,base.startsWith('app:')?'electron.pdf':'browser.pdf');
        const downloaded=new Promise((resolve,reject)=>win.webContents.session.once('will-download',(_event,item)=>{
            assert.equal(item.getFilename(),'中文导出.pdf');item.setSavePath(saved);
            item.once('done',(_event,state)=>state==='completed'?resolve():reject(new Error(state)));
        }));
        const result=await win.webContents.executeJavaScript(`(async()=>{
            window.print=window.open=()=>{throw new Error('Unexpected print/popup');};
            const {buildPdfBlob}=await import('/assets/${chunk}');
            const blob=await buildPdfBlob('中文导出','<article><h1 data-chapter-level="1">第一章</h1><p>中文正文 English</p></article>');
            const url=URL.createObjectURL(blob);const link=document.createElement('a');link.href=url;link.download='中文导出.pdf';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
            return {size:blob.size,type:blob.type};
        })()`);
        await downloaded;assert.equal(result.type,'application/pdf');assert.ok(result.size>1000);assert.equal(fs.readFileSync(saved).subarray(0,5).toString(),'%PDF-');
        win.destroy();console.log('Passed: production PDF worker and direct download via '+base);
    }
    clearTimeout(timer);server.close();app.exit(0);
}).catch(error=>{console.error(error);clearTimeout(timer);server.close();app.exit(1);});

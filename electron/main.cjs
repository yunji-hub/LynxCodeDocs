const { app, BrowserWindow, protocol, net, shell, ipcMain, nativeTheme, powerMonitor, dialog, Menu } = require('electron');
const { createTelemetry } = require('./telemetry.cjs');
let telemetry;
const path = require('node:path');
const smoke=app.commandLine.hasSwitch('smoke-test');
const { pathToFileURL } = require('node:url');
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } }]);
function createWindow(){
 const window=new BrowserWindow({title:'LynxCodeDocs',icon:path.join(__dirname,process.platform==='win32'?'build/icon.ico':'build/icon.png'),show:!smoke,width:1440,height:940,minWidth:1000,minHeight:700,webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true}});
 window.webContents.setWindowOpenHandler(({url})=>{if(url.startsWith('https://'))void shell.openExternal(url);return url==='about:blank'?({action:'allow',overrideBrowserWindowOptions:{webPreferences:{contextIsolation:true,nodeIntegration:false,sandbox:true}}}):({action:'deny'});});
 window.webContents.on('will-navigate',(event,url)=>{if(!url.startsWith('app://genrev/')&&!url.startsWith('http://localhost:5189/'))event.preventDefault()});
 if(smoke && process.platform === 'win32' && (Menu.getApplicationMenu() !== null || window.isMenuBarVisible())) throw new Error('Unexpected application menu');
 if(smoke){const timer=setTimeout(()=>{console.error('Electron load timeout');app.exit(1)},30000);window.webContents.once('did-finish-load',async()=>{try{await window.webContents.executeJavaScript(`(async()=>{for(let i=0;i<100;i++){if(document.querySelector('#root .settings-trigger'))return true;await new Promise(resolve=>setTimeout(resolve,100));}throw new Error('Application UI did not render');})()`);clearTimeout(timer);console.log('Electron production page loaded');app.exit(0)}catch(error){console.error(error);app.exit(1)}});window.webContents.once('did-fail-load',(_event,code,message)=>{console.error(code,message);app.exit(1)});}
 try { telemetry?.start(window); } catch {}
 window.loadURL(process.env.VITE_DEV_SERVER_URL||'app://genrev/index.html');
}
ipcMain.on('appearance:theme', (event, mode) => {
 const window = BrowserWindow.fromWebContents(event.sender);
 if (!window || event.senderFrame !== event.sender.mainFrame || !['light', 'dark'].includes(mode)) return;
 nativeTheme.themeSource = mode;
});
app.whenReady().then(()=>{
 Menu.setApplicationMenu(null);
 protocol.handle('app',request=>{const url=new URL(request.url);const root=path.resolve(__dirname,'../dist');const file=path.resolve(root,'.'+decodeURIComponent(url.pathname));if(url.host!=='genrev'||!file.startsWith(root+path.sep))return new Response('Forbidden',{status:403});return net.fetch(pathToFileURL(file).toString())});
 try { telemetry = createTelemetry({app, net, powerMonitor, dialog, shell, ipcMain, BrowserWindow}); } catch {}
 createWindow();app.on('activate',()=>{if(!BrowserWindow.getAllWindows().length)createWindow()});
});
app.on('window-all-closed',()=>{if(process.platform!=='darwin')app.quit()});

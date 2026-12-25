const fs = require('node:fs/promises');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const {build, Platform, Arch} = require('electron-builder');
const root = path.resolve(__dirname, '..');
const platform = process.argv[2] || 'win';
const arch = process.argv[3] || 'x64';
if (!['win','mac'].includes(platform) || !['x64','arm64'].includes(arch)) throw new Error('Usage: package-desktop.cjs win|mac x64|arm64');
if (platform === 'mac' && process.platform !== 'darwin') throw new Error('DMG packaging requires macOS. Run npm run package:mac:arm64 and package:mac:x64 on a Mac.');
if (platform === 'win' && process.platform !== 'win32') throw new Error('Build and test the Windows installer on Windows.');
(async()=>{
 const pkg = require('../package.json');
 const npmCli = process.env.npm_execpath;
 if (!npmCli) throw new Error('Run through npm run package:*');
 const result = spawnSync(process.execPath, [npmCli, 'run', 'build'], {cwd:root,stdio:'inherit'});
 if (result.status !== 0) throw new Error('Production build failed');
 const stage = path.join(root, '.release', 'stage', `${platform}-${arch}`);
 // Only replace the known staging directory; application data is never touched.
 await fs.rm(stage,{recursive:true,force:true}); await fs.mkdir(stage,{recursive:true});
 for(const dir of ['dist','electron']) await fs.cp(path.join(root,dir),path.join(stage,dir),{recursive:true});
 for(const file of ['LICENSE','NOTICE','TRADEMARKS.md']) await fs.copyFile(path.join(root,file),path.join(stage,file));
 await fs.writeFile(path.join(stage,'package.json'),JSON.stringify({name:pkg.name,version:pkg.version,main:pkg.main,description:pkg.description,author:pkg.author,license:pkg.license},null,2));
 const config = {
  appId:'org.genrev.desktop',productName:'LynxCodeDocs',electronVersion:require('electron/package.json').version,
  asar:true,npmRebuild:false,directories:{app:stage,output:path.join(root,'.release',platform+'-'+arch),buildResources:path.join(root,'electron/build')},
  files:['dist/**/*','electron/main.cjs','electron/preload.cjs','electron/telemetry.cjs','electron/release-download.cjs','electron/report-config.local.json','electron/build/icon.png','electron/build/icon.ico','package.json','LICENSE','NOTICE','TRADEMARKS.md'],
  artifactName:'LynxCodeDocs-'+(platform==='win'?'windows':'mac')+'-${arch}-setup-${version}.${ext}',
  win:{icon:path.join(root,'electron/build/icon.ico'),target:[{target:'nsis',arch:[arch]}]},
  nsis:{oneClick:false,perMachine:false,allowToChangeInstallationDirectory:true,createDesktopShortcut:true,createStartMenuShortcut:true,deleteAppDataOnUninstall:false},
  mac:{icon:path.join(root,'electron/build/icon.png'),target:[{target:'dmg',arch:[arch]}],category:'public.app-category.productivity',hardenedRuntime:true,notarize:!!process.env.APPLE_ID || !!process.env.APPLE_API_KEY},
 };
 // Explicit local test packages are unsigned; release signing uses standard builder credentials.
 if(process.argv.includes('--test-package')) {config.mac.identity=null;config.mac.notarize=false;config.mac.hardenedRuntime=false;}
 if(platform==='win') config.electronDist=path.join(root,'node_modules/electron/dist');
 const files=await build({config,targets:(platform==='win'?Platform.WINDOWS:Platform.MAC).createTarget(undefined,arch==='x64'?Arch.x64:Arch.arm64),publish:'never'});
 const crypto=require('node:crypto');const sums=[];
 for(const file of files){sums.push(crypto.createHash('sha256').update(await fs.readFile(file)).digest('hex')+'  '+path.basename(file));}
 await fs.writeFile(path.join(root,'.release',platform+'-'+arch,'SHA256SUMS.txt'),sums.join('\n')+'\n');
 console.log('Created packages:',files);
})().catch(error=>{console.error(error);process.exitCode=1});

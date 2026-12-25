const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {Readable, Transform} = require('node:stream');
const {pipeline} = require('node:stream/promises');
const REPOSITORY = 'yunji-hub/LynxCodeDocs';
const LIMIT = 2 * 1024 * 1024 * 1024;

function createReleaseDownloader({app, net, dialog, shell, platform, arch, onProgress}) {
 let controller, savedFile = '';
 async function download({version, releasesUrl}, parent) {
  if (controller) throw new Error('download_busy');
  if (!/^\d+\.\d+\.\d+$/.test(version) || !['x64','arm64'].includes(arch)) throw new Error('asset_missing');
  const releasePage = new URL(releasesUrl);
  const prefix = `https://github.com/${REPOSITORY}/releases`;
  if (!releasesUrl.startsWith(prefix) || releasePage.origin !== 'https://github.com' || releasePage.username || releasePage.password || releasePage.search || releasePage.hash) throw new Error('release_unavailable');
  controller = new AbortController();
  const signal = controller.signal;
  let timer, partial = '', total = 0, received = 0, lastProgress = 0;
  const resetTimeout = (ms = 60000) => { clearTimeout(timer); timer = setTimeout(() => controller?.abort(), ms); };
  try {
   resetTimeout(15000);
   const pinnedTag = releasePage.pathname.match(/^\/yunji-hub\/LynxCodeDocs\/releases\/tag\/([^/]+)\/?$/)?.[1];
   const tags = pinnedTag ? [decodeURIComponent(pinnedTag)] : ['v' + version, version];
   let release;
   for (const tag of tags) {
    const response = await net.fetch(`https://api.github.com/repos/${REPOSITORY}/releases/tags/${encodeURIComponent(tag)}`, {signal, headers:{Accept:'application/vnd.github+json','User-Agent':'LynxCodeDocs'}});
    if (response.status === 404) continue;
    if (!response.ok) throw new Error('release_unavailable');
    release = await response.json(); break;
   }
   if (!release || release.draft || release.prerelease || String(release.tag_name).replace(/^v/,'') !== version) throw new Error('release_unavailable');
   const names = platform === 'windows' ? [`LynxCodeDocs-windows-${arch}-setup-${version}.exe`] : platform === 'macos' ? [`LynxCodeDocs-mac-${arch}-${version}.dmg`, `LynxCodeDocs-mac-${arch}-setup-${version}.dmg`] : [];
   const asset = (Array.isArray(release.assets) ? release.assets : []).find(a => names.includes(a.name) && a.state === 'uploaded');
   if (!asset || !Number.isSafeInteger(asset.size) || asset.size <= 0 || asset.size > LIMIT) throw new Error('asset_missing');
   const url = new URL(asset.browser_download_url);
   const expectedPath = `/${REPOSITORY}/releases/download/${encodeURIComponent(release.tag_name)}/${encodeURIComponent(asset.name)}`;
   if (url.origin !== 'https://github.com' || url.username || url.password || url.search || url.hash || url.pathname !== expectedPath) throw new Error('asset_missing');
   clearTimeout(timer);
   const selection = await dialog.showSaveDialog(parent, {title: '保存安装包', defaultPath: path.join(app.getPath('downloads'), asset.name), filters:[{name: platform === 'windows' ? 'Windows 安装包' : 'macOS 安装包', extensions:[platform === 'windows' ? 'exe' : 'dmg']}]});
   if (selection.canceled || !selection.filePath || signal.aborted) return 'cancelled';
   partial = selection.filePath + '.' + crypto.randomUUID() + '.part';
   total = asset.size;
   onProgress({phase:'downloading',fileName:asset.name,receivedBytes:0,totalBytes:total,error:''});
   resetTimeout();
   const response = await net.fetch(url.href, {signal});
   if (!response.ok || !response.body) throw new Error('network');
   const hash = crypto.createHash('sha256');
   const meter = new Transform({transform(chunk, _encoding, callback) {
    received += chunk.length;
    if (received > total || received > LIMIT) { callback(new Error('size_mismatch')); return; }
    hash.update(chunk); resetTimeout();
    if (Date.now() - lastProgress >= 200) { lastProgress = Date.now(); onProgress({phase:'downloading',receivedBytes:received,totalBytes:total}); }
    callback(null,chunk);
   }});
   await pipeline(Readable.fromWeb(response.body), meter, fs.createWriteStream(partial,{flags:'wx',mode:0o600}), {signal});
   if (received !== total) throw new Error('size_mismatch');
   const digest = hash.digest('hex');
   if (typeof asset.digest === 'string' && asset.digest.startsWith('sha256:') && asset.digest.slice(7).toLowerCase() !== digest) throw new Error('digest_mismatch');
   await fs.promises.rename(partial, selection.filePath); partial = '';
   savedFile = selection.filePath;
   onProgress({phase:'completed',fileName:asset.name,receivedBytes:received,totalBytes:total,error:''});
   return 'completed';
  } catch (error) {
   if (signal.aborted) throw new Error('download_stopped');
   const allowed = ['release_unavailable','asset_missing','network','size_mismatch','digest_mismatch'];
   throw new Error(allowed.includes(error?.message) ? error.message : error?.code?.startsWith('E') ? 'save_failed' : 'network');
  } finally {
   clearTimeout(timer); controller = null;
   if (partial) await fs.promises.unlink(partial).catch(()=>{});
  }
 }
 return {download, cancel(){controller?.abort();}, showFile(){if(!savedFile || !fs.existsSync(savedFile))return false;shell.showItemInFolder(savedFile);return true;}};
}
module.exports = {createReleaseDownloader};

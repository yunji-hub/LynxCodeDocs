const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const os = require('node:os');
const PROJECT = 'lynxcodedocs';
const BASE = process.env.OPEN_CORE_API_URL || 'http://127.0.0.1:3080';
function beijingDay(time = Date.now()) { return new Date(time + 8 * 3600000).toISOString().slice(0, 10); }
function createTelemetry({ app, net, powerMonitor, dialog, shell, ipcMain, BrowserWindow }) {
 const platform = process.platform === 'win32' ? 'windows' : process.platform === 'darwin' ? 'macos' : null;
 const file = path.join(app.getPath('userData'), 'open-core-telemetry.json');
 let config = {};
 try { config = JSON.parse(fs.readFileSync(path.join(__dirname, 'report-config.local.json'), 'utf8')); } catch {}
 const token = process.env.OPEN_CORE_REPORT_TOKEN || config.reportToken || '';
 let state;
 try { state = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
 if (!state || typeof state.id !== 'string' || !state.days || !Array.isArray(state.errors)) state = { id: crypto.randomUUID(), enabled: null, days: {}, errors: [] };
 let updateInfo = null, releaseUrl = '', updateWindow, downloadBusy = false;
 function updateStatus(patch) { if (!updateInfo) return; updateInfo = {...updateInfo, ...patch}; try {updateWindow?.webContents.send('open-core:update', updateInfo);} catch {} }
 const downloader = require(path.join(__dirname, 'release-download.cjs')).createReleaseDownloader({app, net, dialog, shell, platform, arch:process.arch, onProgress:updateStatus});
 let busy = false, nextAttempt = 0, failures = 0, lastTick = Date.now(), suspended = false, started = false;
 function save() { try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file + '.tmp', JSON.stringify(state), { mode: 0o600 }); fs.renameSync(file + '.tmp', file); } catch {} }
 function prune() { const cutoff = beijingDay(Date.now() - 89 * 86400000); for (const day of Object.keys(state.days)) if (day < cutoff) delete state.days[day]; state.errors = state.errors.filter(e => e.occurred_at.slice(0,10) >= cutoff).slice(-100); }
 function common() { return { project: PROJECT, instance_id: state.id, os: platform, app_version: app.getVersion() }; }
 function daily(day) { return state.days[day] ||= { duration_seconds: 0, generated_count: 0, dirty: true }; }
 function tickUnsafe() {
  const now = Date.now(), start = lastTick; lastTick = now;
  if (!state.enabled || !platform || suspended || now - start > 30000 || !BrowserWindow.getFocusedWindow() || powerMonitor.getSystemIdleTime() > 60) return;
  let from = start;
  while (from < now) { const day = beijingDay(from); const midnight = Date.parse(day + 'T00:00:00+08:00') + 86400000; const end = Math.min(now, midnight); const d = daily(day); d.duration_seconds = Math.min(86400, d.duration_seconds + (end-from)/1000); d.dirty = true; from = end; }
  prune(); save();
 }
 function tick() { try { tickUnsafe(); } catch {} }
 async function request(route, body) {
  const controller = new AbortController(); const timer = setTimeout(() => controller.abort(), 8000);
  try { return await net.fetch(BASE.replace(/\/$/, '') + route, { method: body ? 'POST' : 'GET', headers: body ? { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token } : {}, ...(body ? {body: JSON.stringify(body)} : {}), signal: controller.signal, credentials: 'omit' }); } finally { clearTimeout(timer); }
 }
 async function flush() {
  if (busy || !state.enabled || !platform || !token || Date.now() < nextAttempt) return;
  busy = true;
  try {
   prune();
   for (const [usage_date, d] of Object.entries(state.days)) {
    if (!d.dirty) continue;
    const duration_seconds = Math.floor(d.duration_seconds), generated_count = d.generated_count;
    const response = await request('/api/v1/reports/daily', {...common(), os_version: os.release(), usage_date, duration_seconds, generated_count});
    if (!state.enabled) break;
    if (!response.ok) throw new Error(String(response.status));
    if (Math.floor(d.duration_seconds) === duration_seconds && d.generated_count === generated_count) d.dirty = false;
    save();
   }
   for (const event of [...state.errors]) {
    if (!state.enabled) break;
    const response = await request('/api/v1/reports/errors', {...common(), ...event});
    if (!response.ok) throw new Error(String(response.status));
    state.errors = state.errors.filter(e => e.event_id !== event.event_id); save();
   }
   failures = 0; nextAttempt = 0;
  } catch { nextAttempt = Date.now() + Math.min(3600000, 60000 * 2 ** Math.min(failures++, 6)) + Math.random()*10000; }
  finally { busy = false; }
 }
 function error(category, kind = 'unknown') {
  if (!state.enabled || !platform) return;
  const message = `${category}: ${kind}`;
  if (state.errors.some(e => e.message === message && Date.now() - Date.parse(e.occurred_at) < 60000)) return;
  state.errors.push({event_id: crypto.randomUUID(), occurred_at: new Date().toISOString(), message}); prune(); save();
 }
 function trusted(event) { const url = event.senderFrame?.url || ''; return event.senderFrame === event.sender.mainFrame && (url.startsWith('app://genrev/') || url.startsWith('http://localhost:5189/')); }
 ipcMain.handle('open-core:update:get', event => trusted(event) ? updateInfo : null);
 ipcMain.handle('open-core:update:action', async (event, action) => {
  if (!trusted(event) || !updateInfo) return false;
  if (action === 'cancel' && downloadBusy) {downloader.cancel(); return true;}
  if (downloadBusy) return false;
  if (action === 'later') {updateInfo = null; return true;}
  if (action === 'show-file' && updateInfo.phase === 'completed') {try {return downloader.showFile();} catch {return false;}}
  if (action !== 'download') return false;
  downloadBusy = true; updateStatus({phase:'preparing',receivedBytes:0,totalBytes:0,error:''});
  try {
   const result = await downloader.download({version:updateInfo.version,releasesUrl:releaseUrl}, updateWindow);
   if (result === 'cancelled') updateStatus({phase:'idle',error:''});
   return result === 'completed';
  } catch (error) {updateStatus({phase:'failed',error:error.message});return false;}
  finally {downloadBusy = false;}
 });
 ipcMain.on('open-core:event', (event, value) => {
  try {
  if (!trusted(event) || !value || !state.enabled) return;
  if (value.type === 'generated') { const d = daily(beijingDay()); d.generated_count = Math.min(1000000, d.generated_count + 1); d.dirty = true; save(); }
  else if (['generation', 'runtime', 'unhandled', 'render'].includes(value.type)) error(value.type, ['timeout','network','auth','unknown'].includes(value.kind) ? value.kind : 'unknown');
  } catch {}
 });
 async function preference(parent) {
  const result = await dialog.showMessageBox(parent, {type:'question', title:'\u533f\u540d\u4f7f\u7528\u7edf\u8ba1', message:'\u662f\u5426\u5141\u8bb8\u53d1\u9001\u533f\u540d\u4f7f\u7528\u7edf\u8ba1\u548c\u9519\u8bef\u8bca\u65ad\uff1f', detail:'\u53d1\u9001\u533f\u540d\u5b89\u88c5\u7f16\u53f7\u3001\u64cd\u4f5c\u7cfb\u7edf\u3001\u5e94\u7528\u7248\u672c\u3001\u6bcf\u5929\u524d\u53f0\u6d3b\u8dc3\u65f6\u957f\u3001\u6210\u529f\u751f\u6210\u6587\u6863\u6570\u53ca\u9519\u8bef\u7c7b\u522b\u3002\u4e0d\u4f1a\u53d1\u9001\u6587\u6863\u3001\u63d0\u793a\u8bcd\u3001\u6a21\u578b\u5bc6\u94a5\u6216\u539f\u59cb\u9519\u8bef\u6587\u672c\u3002\u670d\u52a1\u7aef\u4f1a\u8bb0\u5f55\u8fde\u63a5 IP\u3002\u542f\u52a8\u7248\u672c\u68c0\u67e5\u4f1a\u5355\u72ec\u8bbf\u95ee\u66f4\u65b0\u670d\u52a1\u3002', buttons:['\u5141\u8bb8','\u5173\u95ed\u7edf\u8ba1'], defaultId:1, cancelId:1});
  state.enabled = result.response === 0;
  if (!state.enabled) {state.days = {}; state.errors = [];}
  lastTick = Date.now(); save();
 }
 async function checkVersion(parent) {
  if (!platform) return;
  try {
   const response = await request(`/api/v1/versions/check?project=${PROJECT}&current_version=${encodeURIComponent(app.getVersion())}&os=${platform}`);
   if (!response.ok) return;
   const data = await response.json();
   if (data.update_available !== true || !data.latest) return;
   const url = new URL(data.latest.releases_url);
   if (url.protocol !== 'https:' || url.host !== 'github.com' || url.username || url.password || url.search || url.hash || !/^\/yunji-hub\/LynxCodeDocs\/releases(?:\/tag\/[^/]+)?\/?$/.test(url.pathname)) return;
   releaseUrl = url.href; updateWindow = parent;
   updateInfo = {phase:'idle', receivedBytes:0, totalBytes:0, version: String(data.latest.version).slice(0,32), currentVersion: app.getVersion(), notes: String(data.latest.notes || '').slice(0,6000)};
   parent.webContents.send('open-core:update', updateInfo);
  } catch {}
 }
 function start(parent) {
  if (process.argv.includes('--smoke-test') || started) return;
  started = true;
  parent.webContents.once('did-finish-load', async () => {try {if (state.enabled === null) await preference(parent); void checkVersion(parent);} catch {}});
  setInterval(tick, 15000).unref(); setInterval(()=>void flush(), 300000).unref();
  powerMonitor.on('suspend', () => {tick(); suspended = true;}); powerMonitor.on('resume', () => {suspended = false; lastTick = Date.now();});
  parent.on('blur',()=>{tick(); save();});
  parent.webContents.on('render-process-gone',()=>error('runtime','unknown'));
  app.on('before-quit',()=>{downloader.cancel(); tick(); save();});
 }
 return {start};
}
module.exports = {createTelemetry, beijingDay};

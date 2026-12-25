const { ipcRenderer, contextBridge } = require('electron');
contextBridge.exposeInMainWorld('openCore', { report: (type, kind) => ipcRenderer.send('open-core:event', {type, kind}) });
// Only synchronize the local appearance preference; expose no Node APIs to the page.
window.addEventListener('DOMContentLoaded', () => {
 const syncTheme = () => ipcRenderer.send('appearance:theme', document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');
 new MutationObserver(syncTheme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
 syncTheme();
});

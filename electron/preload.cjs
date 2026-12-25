const { ipcRenderer, contextBridge } = require('electron');
contextBridge.exposeInMainWorld('openCore', {
 report: (type, kind, detail, models, modelLabels) => ipcRenderer.send('open-core:event', {type, kind, detail, models, modelLabels}),
 getUpdate: () => ipcRenderer.invoke('open-core:update:get'),
 onUpdate: callback => { const listener = (_event, value) => callback(value); ipcRenderer.on('open-core:update', listener); return () => ipcRenderer.removeListener('open-core:update', listener); },
 updateAction: action => ipcRenderer.invoke('open-core:update:action', action),
});
// Only synchronize the local appearance preference; expose no Node APIs to the page.
window.addEventListener('DOMContentLoaded', () => {
 const syncTheme = () => ipcRenderer.send('appearance:theme', document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');
 new MutationObserver(syncTheme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
 syncTheme();
});

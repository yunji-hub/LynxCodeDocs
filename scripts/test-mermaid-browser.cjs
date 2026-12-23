// Run with: npm run test:mermaid:browser
const { app, BrowserWindow } = require('electron');
const { build } = require('esbuild');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const cache = path.resolve(__dirname, '../node_modules/.cache/mermaid-browser');
const timer = setTimeout(() => app.exit(1), 60000);
app.whenReady().then(async () => {
    await fs.mkdir(cache, { recursive: true });
    await build({
        entryPoints: [path.resolve(__dirname, '../src/utils/mermaid.ts')],
        bundle: true, format: 'iife', globalName: 'mermaidTest',
        outfile: path.join(cache, 'bundle.js'),
        plugins: [{ name: 'translation-stub', setup(builder) {
            builder.onResolve({ filter: /^@\/local\/i18n$/ }, () => ({ path: 'i18n', namespace: 'test' }));
            builder.onLoad({ filter: /.*/, namespace: 'test' }, () => ({ contents: 'export const t = text => text;' }));
        } }],
    });
    await fs.writeFile(path.join(cache, 'index.html'), '<!doctype html><meta charset="utf-8"><script src="bundle.js"></script>');
    const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } });
    await win.loadFile(path.join(cache, 'index.html'));
    const result = await win.webContents.executeJavaScript(`(async () => {
        const load = src => new Promise(resolve => {
            const image = new Image();
            const timer = setTimeout(() => resolve(false), 5000);
            image.onload = () => { clearTimeout(timer); resolve(image.naturalWidth > 0 && image.naturalHeight > 0); };
            image.onerror = () => { clearTimeout(timer); resolve(false); };
            image.src = src;
        });
        const cases = [
            'flowchart TD\\n A["开始"] --> B["发布任务"]',
            'flowchart TD\\n A["标题<br/>第二行"] --> B["结束"]',
            'flowchart TD\\n A["标题<br>第二行 & 权限"] --> B["结束"]',
            'flowchart TD\\n A["<b>任务</b><br/>审核"] --> B["结束"]',
            'sequenceDiagram\\n participant A as 用户\\n participant B as 服务\\n A->>B: 提交任务',
        ];
        const diagrams = [];
        for (const source of cases) {
            const svg = await mermaidTest.renderMermaidDiagram(source);
            const xml = new DOMParser().parseFromString(decodeURIComponent(escape(atob(svg.split(',')[1]))), 'image/svg+xml');
            const png = await mermaidTest.renderMermaidDiagram(source, 'png');
            diagrams.push({ loaded: await load(svg), validXml: !xml.querySelector('parsererror'),
                text: xml.documentElement.textContent, png: png.startsWith('data:image/png;') && await load(png) });
        }
        const old = document.createElement('img');
        old.src = 'data:image/svg+xml;base64,' + btoa('<html><parsererror>old broken conversion</parsererror></html>');
        old.setAttribute('data-mermaid', 'true');
        old.setAttribute('data-mermaid-source', mermaidTest.encodeMermaidSource(cases[1]));
        const repaired = await mermaidTest.renderMermaidBlocksInHtml('<p>' + old.outerHTML + '</p>');
        const image = new DOMParser().parseFromString(repaired, 'text/html').querySelector('img');
        const invalid = await mermaidTest.renderMermaidBlocksInHtml('<pre><code class="language-mermaid">not a diagram</code></pre>');
        return { diagrams, repaired: await load(image.src), sourcePreserved: !!image.getAttribute('data-mermaid-source'),
            invalidPreserved: invalid.includes('<code') && !invalid.includes('<img') };
    })()`);
    for (const diagram of result.diagrams) {
        assert.equal(diagram.loaded, true, 'SVG must decode as an actual image');
        assert.equal(diagram.validXml, true);
        assert.equal(diagram.png, true, 'export must produce a loadable PNG');
    }
    assert.match(result.diagrams[1].text, /第二行/, 'XML repair must preserve text after the line break');
    assert.equal(result.repaired, true, 'previously saved broken images must recover from their source');
    assert.equal(result.sourcePreserved, true);
    assert.equal(result.invalidPreserved, true);
    win.destroy(); clearTimeout(timer);
    console.log('Passed: 5 SVG/PNG diagrams, multiline labels, saved-image recovery and invalid-source fallback');
    app.exit(0);
}).catch(error => { console.error(error); clearTimeout(timer); app.exit(1); });

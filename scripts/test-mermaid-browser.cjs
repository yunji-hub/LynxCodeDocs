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
    const editorSource = await fs.readFile(path.resolve(__dirname, '../src/components/RichTextEditor/index.tsx'), 'utf8');
    const imageExtension = editorSource.match(/const CustomImage = Image.extend\([\s\S]*?\n\}\);/);
    assert.ok(imageExtension, 'test must use the production image extension');
    await build({
        stdin: { resolveDir: path.resolve(__dirname, '..'), loader: 'ts', contents: `
            export * from './src/utils/mermaid';
            import { addDocumentImageRules } from './src/utils/documentImages';
            import TurndownService from 'turndown';
            import { gfm } from 'turndown-plugin-gfm';
            import { Editor } from '@tiptap/core';
            import { StarterKit } from '@tiptap/starter-kit';
            import { Image } from '@tiptap/extension-image';
            import { TextAlign } from '@tiptap/extension-text-align';
            ${imageExtension[0]}
            export const saveImage = (html, align) => {
                const editor = new Editor({ extensions: [StarterKit, TextAlign.configure({types:['image']}), CustomImage.configure({allowBase64:true})], content: html });
                if (align) {
                    let imagePosition = null;
                    editor.state.doc.descendants((node, position) => { if (node.type.name === 'image' && imagePosition === null) imagePosition = position; });
                    if (imagePosition !== null) { editor.commands.setNodeSelection(imagePosition); editor.commands.updateAttributes('image', {textAlign:align}); }
                }
                const service = new TurndownService({codeBlockStyle:'fenced'});
                service.use(gfm); addDocumentImageRules(service);
                const saved = service.turndown(editor.getHTML()); editor.destroy(); return saved;
            };
        ` },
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
        const roundTrips = [];
        for (const align of ['left', 'center', 'right']) {
            let html = await mermaidTest.renderMarkdownToHtml('正文保留\\n\\n' + '\`\`\`mermaid\\n' + cases[1] + '\\n\`\`\`');
            for (let pass = 0; pass < 3; pass++) {
                const saved = mermaidTest.saveImage(html, align);
                html = await mermaidTest.renderMarkdownToHtml(saved);
                const reopened = new DOMParser().parseFromString(html, 'text/html');
                const img = reopened.querySelector('img');
                roundTrips.push({align, pass, source: mermaidTest.decodeMermaidSource(img?.getAttribute('data-mermaid-source')),
                    alignment: img?.style.textAlign, loaded: img ? await load(img.src) : false,
                    bodyPreserved: reopened.body.textContent.includes('正文保留')});
            }
        }
        const legacyHtml = '<img data-mermaid="true" src="data:image/svg+xml;base64,broken" style="text-align:center">';
        const legacyPreserved = mermaidTest.saveImage(legacyHtml, '').includes('data:image/svg+xml;base64,broken');
        const ordinary = mermaidTest.saveImage('<img src="https://example.invalid/image.png" alt="A &amp; B" style="text-align: right">', '');
        return { diagrams, repaired: await load(image.src), sourcePreserved: !!image.getAttribute('data-mermaid-source'),
            invalidPreserved: invalid.includes('<code') && !invalid.includes('<img'), roundTrips, legacyPreserved,
            ordinaryPreserved: ordinary.includes('A &amp; B') && ordinary.includes('text-align: right') };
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
    for (const roundTrip of result.roundTrips) {
        assert.match(roundTrip.source, /标题<br\/>第二行/, 'save must retain the full diagram source');
        assert.equal(roundTrip.alignment, roundTrip.align);
        assert.equal(roundTrip.loaded, true);
        assert.equal(roundTrip.bodyPreserved, true);
    }
    assert.equal(result.legacyPreserved, true, 'source-less legacy images must not be deleted');
    assert.equal(result.ordinaryPreserved, true, 'ordinary aligned images must preserve escaped attributes');
    win.destroy(); clearTimeout(timer);
    console.log('Passed: 5 SVG/PNG diagrams, saved-image recovery, 9 editor save/reopen cycles across all alignments, legacy and ordinary images');
    app.exit(0);
}).catch(error => { console.error(error); clearTimeout(timer); app.exit(1); });

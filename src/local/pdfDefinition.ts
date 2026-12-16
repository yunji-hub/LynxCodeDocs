import htmlToPdfmake from 'html-to-pdfmake';
import type { Content, TDocumentDefinitions } from 'pdfmake/interfaces';

// Page geometry matches the bundled Word template: A4, 1-inch vertical and
// 1.25-inch horizontal margins. Pagination is performed by the PDF renderer.
export function buildPdfDefinition(name: string, html: string, english = false): TDocumentDefinitions {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    doc.querySelector('[data-document-title]')?.remove();
    for (const el of Array.from(doc.body.querySelectorAll<HTMLElement>('*'))) {
        el.style.fontFamily = '';
        el.removeAttribute('data-pdfmake');
        if (/^H[1-6]$/.test(el.tagName) && !el.hasAttribute('data-chapter-level')) {
            const p = doc.createElement('p');
            p.innerHTML = el.innerHTML;
            el.replaceWith(p);
        }
    }
    for (const heading of Array.from(doc.querySelectorAll<HTMLElement>('[data-chapter-level]'))) {
        const level = Number(heading.dataset.chapterLevel);
        heading.dataset.pdfmake = JSON.stringify({tocItem: true, tocStyle: 'tocEntry', tocMargin: [(level - 1) * 10, 2, 0, 2], headlineLevel: level, fontSize: Math.max(11, 20 - level * 2), bold: true, margin: [0, 12, 0, 8]});
    }
    for (const image of Array.from(doc.querySelectorAll<HTMLImageElement>('img'))) {
        image.src = image.getAttribute('data-export-src') || image.getAttribute('src') || '';
        image.removeAttribute('width'); image.removeAttribute('height'); image.removeAttribute('style');
        if (!/^data:image\/(png|jpeg);base64,/i.test(image.src)) {
            image.replaceWith(doc.createTextNode(`[${image.alt || (english ? 'Image' : '图片')}]`));
            continue;
        }
        image.dataset.pdfmake = JSON.stringify({fit: [415, 680], alignment: 'center', margin: [0, 6, 0, 6]});
    }
    const content = htmlToPdfmake(doc.body.innerHTML, {
        window,
        defaultStyles: {p: {margin: [0, 0, 0, 7]}, h1: {color: '#111111'}, h2: {color: '#111111'}, h3: {color: '#111111'}, a: {color: '#2563eb'}, pre: {fontSize: 9, margin: [0, 4, 0, 8]}},
    });
    // Fixed equal-width columns keep wide tables inside the page. The renderer
    // handles row/column spans and splits long tables across page breaks.
    function fitTables(value: unknown): void {
        if (!value || typeof value !== 'object') return;
        if (Array.isArray(value)) {value.forEach(fitTables); return;}
        const node = value as Record<string, any>;
        if (node.table?.body?.length) {
            node.table.widths = Array(Math.max(...node.table.body.map((row: unknown[]) => row.length))).fill('*');
            delete node.table.heights;
            node.fontSize = 9;
            node.layout = 'lightHorizontalLines';
        }
        Object.values(node).forEach(fitTables);
    }
    fitTables(content);
    return {
        info: {title: name, creator: 'Yunjian Docs'},
        pageSize: 'A4', pageMargins: [90, 72, 90, 72],
        defaultStyle: {font: 'NotoSC', fontSize: 11, lineHeight: 1.5, color: '#111111'},
        styles: {tocEntry: {fontSize: 10}},
        content: [
            {text: name, fontSize: 26, bold: true, alignment: 'center', margin: [0, 140, 0, 0], pageBreak: 'after'},
            {toc: {title: {text: english ? 'Contents' : '目录', fontSize: 18, bold: true, alignment: 'center', margin: [0, 0, 0, 20]}}, pageBreak: 'after'},
            content as Content,
        ],
    };
}

import { buildPdfDefinition } from './pdfDefinition';
import { language } from './i18n';

export async function buildPdfBlob(name: string, html: string): Promise<Blob> {
    const definition = buildPdfDefinition(name, html, language() === 'en');
    const worker = new Worker(new URL('./pdf.worker.ts', import.meta.url), {type: 'module'});
    return new Promise((resolve, reject) => {
        const finish = () => {clearTimeout(timer); worker.terminate();};
        const timer = setTimeout(() => {finish(); reject(new Error('PDF export timed out'));}, 300000);
        worker.onerror = event => {finish(); reject(new Error(event.message || 'PDF export failed'));};
        worker.onmessage = event => {
            finish();
            if (event.data.error) reject(new Error(event.data.error));
            else resolve(new Blob([event.data.bytes], {type: 'application/pdf'}));
        };
        worker.postMessage({definition, fontUrls: ['NotoSansSC-Regular.otf', 'NotoSansSC-Bold.otf'].map(font => new URL(`fonts/${font}`, document.baseURI).href)});
    });
}

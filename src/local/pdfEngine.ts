import pdfMake from 'pdfmake/build/pdfmake';
import type { TDocumentDefinitions } from 'pdfmake/interfaces';

function base64(bytes: Uint8Array): string {
    const parts: string[] = [];
    for (let i = 0; i < bytes.length; i += 32768) parts.push(String.fromCharCode(...bytes.subarray(i, i + 32768)));
    return btoa(parts.join(''));
}

export function renderPdf(definition: TDocumentDefinitions, regular: Uint8Array, bold: Uint8Array): Promise<Uint8Array> {
    const vfs = {'regular.otf': base64(regular), 'bold.otf': base64(bold)};
    const fonts = {NotoSC: {normal: 'regular.otf', bold: 'bold.otf', italics: 'regular.otf', bolditalics: 'bold.otf'}};
    definition.footer = (page, pages) => ({text: `${page} / ${pages}`, fontSize: 9, alignment: 'center', margin: [0, 20, 0, 0]});
    return new Promise((resolve, reject) => {
        try {
            // All resources are bundled, so the synchronous stream path avoids
            // the callback API's unhandled asynchronous font/layout errors.
            const stream = pdfMake.createPdf(definition, undefined, fonts, vfs).getStream();
            const chunks: Uint8Array[] = [];
            stream.on('data', chunk => chunks.push(Uint8Array.from(chunk)));
            stream.on('error', reject);
            stream.on('end', () => {
                const output = new Uint8Array(chunks.reduce((size, chunk) => size + chunk.length, 0));
                let offset = 0;
                for (const chunk of chunks) {output.set(chunk, offset); offset += chunk.length;}
                resolve(output);
            });
            stream.end();
        }
        catch (error) {reject(error);}
    });
}

import { renderPdf } from './pdfEngine';

const fail = (error: unknown) => self.postMessage({error: error instanceof Error ? error.message : String(error)});
self.addEventListener('unhandledrejection', event => {event.preventDefault(); fail(event.reason);});
self.onmessage = async event => {
    try {
        const fonts = await Promise.all(event.data.fontUrls.map(async (url: string) => {
            const response = await fetch(url);
            if (!response.ok) throw new Error('PDF font could not be loaded');
            return new Uint8Array(await response.arrayBuffer());
        }));
        const bytes = await renderPdf(event.data.definition, fonts[0], fonts[1]);
        self.postMessage({bytes}, {transfer: [bytes.buffer]});
    } catch (error) {fail(error);}
};

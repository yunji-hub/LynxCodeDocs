import type TurndownService from 'turndown';
import { decodeMermaidSource } from './mermaid';

// Register after other plugins: Turndown checks the newest rule first.
export const addDocumentImageRules = (service: TurndownService) => {
    service.addRule('image-align', {
        filter: node => node.nodeName === 'IMG' && (node.getAttribute('style') || '').includes('text-align'),
        replacement: (_content, node) => (node as HTMLElement).outerHTML,
    });
    service.addRule('mermaid-image', {
        filter: node => node.nodeName === 'IMG'
            && (node.getAttribute('data-mermaid') === 'true' || node.hasAttribute('data-mermaid-source')),
        replacement: (_content, node) => {
            const image = node as HTMLElement;
            const source = decodeMermaidSource(image.getAttribute('data-mermaid-source'));
            // Keep alignment and all diagram metadata together. Also preserve
            // source-less legacy images rather than silently deleting them.
            if (!source || image.style.textAlign) return image.outerHTML;
            return `\n\n\`\`\`mermaid\n${source}\n\`\`\`\n\n`;
        },
    });
};

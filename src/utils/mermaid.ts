import { t } from '@/local/i18n';
import { marked } from 'marked';
import mermaid from 'mermaid';
let mermaidInitialized = false;
let mermaidRenderCount = 0;
const MERMAID_LANGUAGES = [
    'mermaid',
    'mmd',
    'diagram',
    'gantt',
    'pie',
    'bar',
    'erdiagram',
    'classdiagram',
    'flowchart',
    'graph',
    'sequence',
    'sequencediagram',
    'journey',
    'gitgraph',
    'mindmap',
    'timeline',
    'state',
    'statediagram',
    'requirement',
    'quadrantchart',
    'sankey',
    'xychart',
    'block',
    'architecture',
] as const;
const MERMAID_SELECTOR = MERMAID_LANGUAGES
    .flatMap((language) => [`pre > code.language-${language}`, `pre > code.lang-${language}`])
    .join(', ');
type MermaidImageFormat = 'svg' | 'png';
const MERMAID_EXPORT_MAX_EDGE = 4096;
const MERMAID_EXPORT_SCALE = 3;
const MERMAID_EXPORT_CACHE_SIZE = 32;
const exportPngCache = new Map<string, string>();
const MERMAID_QUOTE_REPLACEMENTS: Record<string, string> = {
    '“': '"',
    '”': '"',
    '„': '"',
    '‟': '"',
    '＂': '"',
    '‘': '\'',
    '’': '\'',
    '‚': '\'',
    '‛': '\'',
    '＇': '\'',
};
const XYCHART_DIRECTIVE_PATTERN = /\s+(?=(title|x-axis|y-axis|bar|line)\b)/g;
const MERMAID_BLOCK_PATTERN = new RegExp(`(?:language|lang)-(${MERMAID_LANGUAGES.join('|')})\\b`, 'i');
const MERMAID_ALIAS_PREFIX: Partial<Record<(typeof MERMAID_LANGUAGES)[number], string>> = {
    gantt: 'gantt',
    pie: 'pie',
    bar: 'xychart-beta',
    erdiagram: 'erDiagram',
    classdiagram: 'classDiagram',
    flowchart: 'flowchart TD',
    graph: 'graph TD',
    sequence: 'sequenceDiagram',
    sequencediagram: 'sequenceDiagram',
    journey: 'journey',
    gitgraph: 'gitGraph',
    mindmap: 'mindmap',
    timeline: 'timeline',
    state: 'stateDiagram-v2',
    statediagram: 'stateDiagram-v2',
    requirement: 'requirementDiagram',
    quadrantchart: 'quadrantChart',
    sankey: 'sankey-beta',
    xychart: 'xychart-beta',
    block: 'block-beta',
    architecture: 'architecture-beta',
};
const GANTT_MULTI_AFTER_PATTERN = /^\s*.+?:\s*[^,\n]+,\s*after\s*\[[^\]]+\]\s*,/m;
const MERMAID_DIRECTIVE_PATTERN = /^(?:flowchart|graph|sequenceDiagram|classDiagram|stateDiagram(?:-v2)?|erDiagram|journey|gantt|pie|gitGraph|mindmap|timeline|quadrantChart|requirementDiagram|sankey-beta|xychart-beta|block-beta|architecture-beta)\b/i;
const ER_RELATION_PATTERN = /^\s*["`\w一-龥]+\s+[|}o]{1,2}--[|{o]{1,2}\s+["`\w一-龥]+\s*:/m;
const ER_ENTITY_BLOCK_PATTERN = /^\s*["`\w一-龥]+\s*\{\s*$/m;
const ensureMermaidInitialized = () => {
    if (mermaidInitialized) {
        return;
    }
    mermaid.initialize({
        startOnLoad: false,
        securityLevel: 'strict',
        theme: 'default',
    });
    mermaidInitialized = true;
};
export const encodeMermaidSource = (source: string) => encodeURIComponent(source);
export const decodeMermaidSource = (source?: string | null) => {
    if (!source) {
        return '';
    }
    try {
        return normalizeMermaidSource(decodeURIComponent(source));
    }
    catch (_error) {
        return normalizeMermaidSource(source);
    }
};
export const normalizeMermaidSource = (source: string) => {
    if (!source) {
        return '';
    }
    let normalized = source
        .replace(/\r\n?/g, '\n')
        .replace(/[​-‍﻿]/g, '')
        .replace(/ /g, ' ')
        .replace(/[“”„‟＂‘’‚‛＇]/g, (match) => MERMAID_QUOTE_REPLACEMENTS[match] || match);
    const lines = normalized
        .split('\n')
        .map((line) => line.replace(/[ \t]+$/g, ''));
    normalized = lines.join('\n').trim();
    if (normalized.startsWith('xychart-beta')) {
        normalized = normalized
            .replace(/^(xychart-beta)\s+(?=(title|x-axis|y-axis|bar|line)\b)/m, '$1\n')
            .replace(XYCHART_DIRECTIVE_PATTERN, '\n');
    }
    if (/^\s*gantt\b/im.test(normalized)) {
        // Mermaid 会把 `:20d, 60d` 中的 20d 当作开始日期，并在渲染阶段
        // 抛出 Invalid date。模型生成的这种写法实际表示顺序执行 60 天。
        normalized = normalized.replace(/^(\s*[^:\n]+:\s*)\d+(?:\.\d+)?(?:ms|s|m|h|d|w)\s*,\s*(\d+(?:\.\d+)?(?:ms|s|m|h|d|w))\s*$/gim, '$1$2');
    }
    return normalized;
};
const validateMermaidSource = (source: string) => {
    if (!source.startsWith('gantt')) {
        return;
    }
    if (GANTT_MULTI_AFTER_PATTERN.test(source)) {
        throw new Error(t("Mermaid gantt 不支持 `after [a, b, c]` 这种多依赖写法，请改为单个 `after taskId`，或直接写显式开始日期。"));
    }
};
const extractMermaidSourceFromTextBlock = (element: Element) => {
    const chunks: string[] = [];
    for (const node of Array.from(element.childNodes)) {
        if (node.nodeType === Node.TEXT_NODE) {
            chunks.push(node.textContent || '');
            continue;
        }
        if (node.nodeType === Node.ELEMENT_NODE && (node as Element).tagName.toLowerCase() === 'br') {
            chunks.push('\n');
            continue;
        }
        return null;
    }
    const source = normalizeMermaidSource(chunks.join('')).trim();
    return MERMAID_DIRECTIVE_PATTERN.test(source.split('\n')[0]) ? source : null;
};
const createMermaidImageWrapper = (doc: Document, source: string, imageSrc: string) => {
    const img = doc.createElement('img');
    img.setAttribute('src', imageSrc);
    img.setAttribute('alt', t("Mermaid 图表"));
    img.setAttribute('data-mermaid', 'true');
    img.setAttribute('data-mermaid-source', encodeMermaidSource(source));
    const wrapper = doc.createElement('p');
    wrapper.appendChild(img);
    return wrapper;
};
const getMermaidBlockLanguage = (block: Element) => {
    const className = block.getAttribute('class') || '';
    const match = className.match(MERMAID_BLOCK_PATTERN);
    return (match?.[1]?.toLowerCase() as (typeof MERMAID_LANGUAGES)[number] | undefined) || null;
};
const inferMermaidPrefix = (source: string, language: (typeof MERMAID_LANGUAGES)[number] | null) => {
    if (MERMAID_DIRECTIVE_PATTERN.test(source)) {
        return '';
    }
    if (language) {
        return MERMAID_ALIAS_PREFIX[language] || '';
    }
    if (ER_RELATION_PATTERN.test(source) || ER_ENTITY_BLOCK_PATTERN.test(source)) {
        return 'erDiagram';
    }
    return '';
};
const buildMermaidSourceFromBlock = (block: Element) => {
    const rawSource = (block.textContent || '').trim();
    if (!rawSource) {
        return '';
    }
    const language = getMermaidBlockLanguage(block);
    const inferredPrefix = inferMermaidPrefix(rawSource, language);
    const sourceWithPrefix = inferredPrefix
        ? `${inferredPrefix}\n${rawSource}`
        : rawSource;
    return normalizeMermaidSource(sourceWithPrefix);
};
const svgToDataUrl = (svg: string) => {
    const encodedSvg = typeof window !== 'undefined'
        ? window.btoa(unescape(encodeURIComponent(svg)))
        : '';
    return `data:image/svg+xml;base64,${encodedSvg}`;
};
const parseSvgSize = (value?: string | null) => {
    if (!value || value.includes('%')) {
        return null;
    }
    const match = value.match(/([\d.]+)/);
    if (!match) {
        return null;
    }
    const size = Number(match[1]);
    return Number.isFinite(size) && size > 0 ? size : null;
};
const clampNegativeRectSizes = (svgElement: Element) => {
    for (const rect of Array.from(svgElement.querySelectorAll('rect'))) {
        for (const attribute of ['width', 'height']) {
            const rawValue = rect.getAttribute(attribute);
            if (rawValue === null) {
                continue;
            }
            const numericValue = Number(rawValue);
            if (Number.isFinite(numericValue) && numericValue < 0) {
                rect.setAttribute(attribute, '0');
            }
        }
    }
};
const getMermaidSvgPadding = (svgElement: Element) => {
    const isXYChart = !!svgElement.querySelector('.main .plot, .left-axis, .bottom-axis, .top-axis');
    if (isXYChart) {
        return {
            top: 16,
            right: 16,
            bottom: 24,
            left: 64,
        };
    }
    return {
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
    };
};
const normalizeSvgMarkup = (svg: string) => {
    if (typeof window === 'undefined') {
        return { svg, width: 1200, height: 800 };
    }
    try {
        const parser = new DOMParser();
        let doc = parser.parseFromString(svg, 'image/svg+xml');
        if (doc.querySelector('parsererror')) {
            // Mermaid HTML labels may contain HTML void tags such as <br>.
            // Parse those as HTML, then serialize them as well-formed XML.
            // DOMParser reports XML errors in the returned document; it does
            // not throw, so never serialize its parser-error page as an image.
            const htmlDoc = parser.parseFromString(svg, 'text/html');
            const htmlSvg = htmlDoc.body.firstElementChild;
            if (htmlSvg?.localName !== 'svg') {
                throw new Error('Invalid Mermaid SVG root');
            }
            doc = parser.parseFromString(new XMLSerializer().serializeToString(htmlSvg), 'image/svg+xml');
        }
        const svgElement = doc.documentElement;
        if (doc.querySelector('parsererror') || svgElement.localName !== 'svg'
            || svgElement.namespaceURI !== 'http://www.w3.org/2000/svg') {
            throw new Error('Invalid Mermaid SVG image');
        }
        clampNegativeRectSizes(svgElement);
        const widthAttr = parseSvgSize(svgElement.getAttribute('width'));
        const heightAttr = parseSvgSize(svgElement.getAttribute('height'));
        const maxWidthMatch = (svgElement.getAttribute('style') || '').match(/max-width:\s*([\d.]+)px/i);
        const maxWidth = maxWidthMatch ? Number(maxWidthMatch[1]) : null;
        const viewBox = (svgElement.getAttribute('viewBox') || '')
            .split(/[\s,]+/)
            .map((item) => Number(item))
            .filter((item) => Number.isFinite(item));
        const viewBoxWidth = viewBox.length === 4 ? viewBox[2] : null;
        const viewBoxHeight = viewBox.length === 4 ? viewBox[3] : null;
        let width = widthAttr || maxWidth || viewBoxWidth || 1200;
        let height = heightAttr || viewBoxHeight || 800;
        if (!height && viewBoxWidth && viewBoxHeight) {
            height = width * (viewBoxHeight / viewBoxWidth);
        }
        if (!width && height && viewBoxWidth && viewBoxHeight) {
            width = height * (viewBoxWidth / viewBoxHeight);
        }
        const [viewBoxX = 0, viewBoxY = 0] = viewBox.length === 4 ? viewBox : [0, 0];
        if (!svgElement.hasAttribute('data-mermaid-padded')) {
            const padding = getMermaidSvgPadding(svgElement);
            if (padding.left || padding.top || padding.right || padding.bottom) {
                svgElement.setAttribute('data-mermaid-padded', 'true');
            }
            svgElement.setAttribute('viewBox', [
                viewBoxX - padding.left,
                viewBoxY - padding.top,
                width + padding.left + padding.right,
                height + padding.top + padding.bottom,
            ].join(' '));
        }
        svgElement.setAttribute('width', String(width));
        svgElement.setAttribute('height', String(height));
        return {
            svg: new XMLSerializer().serializeToString(svgElement),
            width,
            height,
        };
    }
    catch (error) {
        console.error('Mermaid SVG normalize error:', error);
        throw error;
    }
};
const normalizeSvgDataUrl = (svgUrl: string) => {
    if (typeof window === 'undefined' || !svgUrl.startsWith('data:image/svg+xml')) {
        return svgUrl;
    }
    try {
        const [, encoded = ''] = svgUrl.split(',', 2);
        const svgMarkup = svgUrl.includes(';base64')
            ? decodeURIComponent(escape(window.atob(encoded)))
            : decodeURIComponent(encoded);
        return svgToDataUrl(normalizeSvgMarkup(svgMarkup).svg);
    }
    catch (error) {
        return svgUrl;
    }
};
const svgMarkupToPngDataUrl = async (svg: string) => {
    if (typeof window === 'undefined') {
        return null;
    }
    return new Promise<string | null>((resolve) => {
        const image = new Image();
        const normalized = normalizeSvgMarkup(svg);
        const svgUrl = svgToDataUrl(normalized.svg);
        image.onload = () => {
            try {
                const canvas = document.createElement('canvas');
                const baseWidth = normalized.width || image.naturalWidth || image.width || 1;
                const baseHeight = normalized.height || image.naturalHeight || image.height || 1;
                const maxBaseEdge = Math.max(baseWidth, baseHeight);
                const exportScale = Math.min(MERMAID_EXPORT_SCALE, MERMAID_EXPORT_MAX_EDGE / maxBaseEdge);
                const safeScale = Math.max(1, exportScale);
                canvas.width = Math.max(1, Math.round(baseWidth * safeScale));
                canvas.height = Math.max(1, Math.round(baseHeight * safeScale));
                const context = canvas.getContext('2d');
                if (!context) {
                    resolve(null);
                    return;
                }
                context.scale(safeScale, safeScale);
                context.imageSmoothingEnabled = true;
                context.imageSmoothingQuality = 'high';
                context.drawImage(image, 0, 0, baseWidth, baseHeight);
                resolve(canvas.toDataURL('image/png'));
            }
            catch (error) {
                resolve(null);
            }
        };
        image.onerror = () => resolve(null);
        image.src = svgUrl;
    });
};
const svgDataUrlToPngDataUrl = async (svgUrl: string) => {
  if (!svgUrl.startsWith('data:image/svg+xml')) {
    return null;
  }
  const cached = exportPngCache.get(svgUrl);
  if (cached) return cached;

  try {
    const [, encoded = ''] = svgUrl.split(',', 2);
    const svgMarkup = svgUrl.includes(';base64')
      ? decodeURIComponent(escape(window.atob(encoded)))
      : decodeURIComponent(encoded);
    const png = await svgMarkupToPngDataUrl(svgMarkup);
    if (png) {
      const oldestKey = exportPngCache.keys().next().value;
      if (exportPngCache.size >= MERMAID_EXPORT_CACHE_SIZE && oldestKey !== undefined) {
        exportPngCache.delete(oldestKey);
      }
      exportPngCache.set(svgUrl, png);
    }
    return png;
  } catch (error) {
    return null;
  }
};
const createHiddenMermaidContainer = () => {
    const container = document.createElement('div');
    container.setAttribute('aria-hidden', 'true');
    container.style.position = 'fixed';
    container.style.left = '-99999px';
    container.style.top = '-99999px';
    // Mermaid (especially xychart) uses the host element's dimensions while
    // calculating plot and axis sizes. A 1px host makes the drawable area
    // negative after the axis margins are deducted.
    container.style.width = '1200px';
    container.style.height = '800px';
    container.style.opacity = '0';
    container.style.pointerEvents = 'none';
    container.style.overflow = 'hidden';
    document.body.appendChild(container);
    return container;
};
export const renderMermaidDiagram = async (source: string, imageFormat: MermaidImageFormat = 'svg') => {
    const normalizedSource = normalizeMermaidSource(source);
    if (!normalizedSource.trim() || typeof window === 'undefined') {
        return null;
    }
    ensureMermaidInitialized();
    try {
        validateMermaidSource(normalizedSource);
        if (!(await mermaid.parse(normalizedSource, { suppressErrors: true })))
            return null;
        const container = createHiddenMermaidContainer();
        try {
            const { svg } = await mermaid.render(`mermaid-diagram-${Date.now()}-${mermaidRenderCount++}`, normalizedSource, container);
            const normalizedSvg = normalizeSvgMarkup(svg).svg;
            if (imageFormat === 'png') {
                return (await svgMarkupToPngDataUrl(normalizedSvg)) || svgToDataUrl(normalizedSvg);
            }
            return svgToDataUrl(normalizedSvg);
        }
        finally {
            container.remove();
        }
    }
    catch (error) {
        return null;
    }
};
export const renderMermaidBlocksInHtml = async (html: string, options: {
    imageFormat?: MermaidImageFormat;
} = {}) => {
    if (!html || typeof window === 'undefined') {
        return html;
    }
    // Saved editor HTML retains the diagram source, allowing older broken
    // images to be repaired when the chapter is opened again.
    if (html.includes('data-mermaid-source')) {
        html = await normalizeMermaidImagesInHtml(html);
    }
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, 'text/html');
    const mermaidBlocks = Array.from(doc.querySelectorAll(MERMAID_SELECTOR));
    const imageFormat = options.imageFormat || 'svg';
    for (const block of mermaidBlocks) {
        const source = buildMermaidSourceFromBlock(block);
        if (!source) {
            continue;
        }
        const imageSrc = await renderMermaidDiagram(source, imageFormat);
        if (!imageSrc) {
            continue;
        }
        block.parentElement?.replaceWith(createMermaidImageWrapper(doc, source, imageSrc));
    }
    const textBlocks = Array.from(doc.querySelectorAll('p, div, section, article, blockquote, li'));
    for (const block of textBlocks) {
        if (block.querySelector('pre, code, img[data-mermaid="true"]')
            || block.closest('pre, code')) {
            continue;
        }
        const source = extractMermaidSourceFromTextBlock(block);
        if (!source) {
            continue;
        }
        const imageSrc = await renderMermaidDiagram(source, imageFormat);
        if (!imageSrc) {
            continue;
        }
        block.replaceWith(createMermaidImageWrapper(doc, source, imageSrc));
    }
    return doc.body.innerHTML;
};
export const convertMermaidImagesToPngInHtml = async (html: string) => {
    if (!html || typeof window === 'undefined' || !html.includes('<img')) {
        return html;
    }
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, 'text/html');
    const imageNodes = Array.from(doc.querySelectorAll('img'));
    for (const imageNode of imageNodes) {
        const source = decodeMermaidSource(imageNode.getAttribute('data-mermaid-source'));
        const src = imageNode.getAttribute('src') || '';
        if (source) {
            imageNode.setAttribute('data-mermaid-source', encodeMermaidSource(source));
            const pngSrc = await renderMermaidDiagram(source, 'png');
            if (pngSrc) {
                imageNode.setAttribute('src', pngSrc);
            }
            continue;
        }
        if (src.startsWith('data:image/svg+xml')) {
            const pngSrc = await svgDataUrlToPngDataUrl(src);
            if (pngSrc) {
                imageNode.setAttribute('src', pngSrc);
            }
        }
    }
    return doc.body.innerHTML;
};
export const normalizeMermaidImagesInHtml = async (html: string) => {
    if (!html || typeof window === 'undefined' || !html.includes('<img')) {
        return html;
    }
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, 'text/html');
    const imageNodes = Array.from(doc.querySelectorAll('img'));
    for (const imageNode of imageNodes) {
        const source = decodeMermaidSource(imageNode.getAttribute('data-mermaid-source'));
        const src = imageNode.getAttribute('src') || '';
        if (source) {
            imageNode.setAttribute('data-mermaid-source', encodeMermaidSource(source));
            const svgSrc = await renderMermaidDiagram(source, 'svg');
            if (svgSrc) {
                imageNode.setAttribute('src', svgSrc);
            }
            continue;
        }
        if (src.startsWith('data:image/svg+xml')) {
            imageNode.setAttribute('src', normalizeSvgDataUrl(src));
        }
    }
    return doc.body.innerHTML;
};
export const addExportImageSourcesToMermaidHtml = async (html: string) => {
    if (!html || typeof window === 'undefined' || !html.includes('<img')) {
        return html;
    }
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, 'text/html');
    const imageNodes = Array.from(doc.querySelectorAll('img'));
    for (const imageNode of imageNodes) {
        const source = decodeMermaidSource(imageNode.getAttribute('data-mermaid-source'));
        const src = imageNode.getAttribute('src') || '';
        if (source) {
            imageNode.setAttribute('data-mermaid-source', encodeMermaidSource(source));
            const svgSrc = src.startsWith('data:image/svg+xml') ? normalizeSvgDataUrl(src) : await renderMermaidDiagram(source, 'svg');
            const existingPng = imageNode.getAttribute('data-export-src') || '';
            const pngSrc = /^data:image\/png;base64,/.test(existingPng) ? existingPng : (svgSrc ? await svgDataUrlToPngDataUrl(svgSrc) : await renderMermaidDiagram(source, 'png'));
            if (svgSrc) {
                imageNode.setAttribute('src', svgSrc);
            }
            if (pngSrc) {
                imageNode.setAttribute('data-export-src', pngSrc);
            }
            continue;
        }
        if (src.startsWith('data:image/svg+xml')) {
            imageNode.setAttribute('src', normalizeSvgDataUrl(src));
            const pngSrc = await svgDataUrlToPngDataUrl(src);
            if (pngSrc) {
                imageNode.setAttribute('data-export-src', pngSrc);
            }
        }
    }
    return doc.body.innerHTML;
};
export const renderMarkdownToHtml = async (content: string, options: {
    imageFormat?: MermaidImageFormat;
} = {}) => {
    if (!content) {
        return '';
    }
    try {
        const html = await marked.parse(content, {
            gfm: true,
            breaks: true,
        });
        return renderMermaidBlocksInHtml(typeof html === 'string' ? html : content, options);
    }
    catch (error) {
        return content;
    }
};

import { t, useLanguage } from '@/local/i18n';
import React, { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate, useSearchParams, useLocation } from 'react-router-dom';
import { App, Layout, Tree, Input, Button, Space, Modal, Dropdown, Select } from 'antd';
import { LeftOutlined, PlusOutlined, DeleteOutlined, EditOutlined, ExclamationCircleOutlined, EditFilled, UploadOutlined, UnorderedListOutlined } from '@ant-design/icons';
import { Helmet } from 'react-helmet-async';
import { marked } from 'marked';
import TurndownService from 'turndown';
import { gfm } from 'turndown-plugin-gfm';
import type { MenuProps } from 'antd';
import CatalogModal, { TreeNodeData, applyNumbering, getNodeDepth, getMaxDepth, syncLeafFlag } from './components/catalogModal';
import ReferenceModal from './components/referenceModal';
import RichTextEditor from '@/components/RichTextEditor';
import { editDocument, exportDocument, generateAllDocument, generateDocumentContent, getDocumentDetail, getDocumentReference, saveReference, } from '@/api/document';
import { saveChapter, getChapterTree, saveChapterContent, getChapterDetail } from '@/api/chapter';
import { DOCUMENT_NAME_MAX_LENGTH, normalizeDocumentName } from '@/constants/document';
import { addExportImageSourcesToMermaidHtml, decodeMermaidSource, normalizeMermaidImagesInHtml, renderMarkdownToHtml, renderMermaidBlocksInHtml, } from '@/utils/mermaid';
const { Sider, Content } = Layout;
const APP_HEADER_HEIGHT = 0;
const APP_SIDER_WIDTH = 180;
const extractChapterContent = (res: any): string => {
    return res?.data?.content ?? res?.data?.data?.content ?? '';
};
const normalizeErrorMessage = (error: any): string => {
    const rawMessage = error?.message || String(error || '');
    return rawMessage.replace(/^Error:\s*/, '').trim();
};
const ensureHtml = async (content: string) => {
    if (!content) {
        return '';
    }
    let html = content;
    try {
        const result = await marked.parse(content, {
            gfm: true,
            breaks: true,
        });
        if (typeof result === 'string') {
            html = result;
        }
    }
    catch (e) {
        return content;
    }
    if (!/(\*\*|__|~~|`|~[^~]+~|(^|[^\w])_[^_]+_([^\w]|$))/.test(html)) {
        return await renderMermaidBlocksInHtml(html);
    }
    try {
        const parser = new DOMParser();
        const doc = parser.parseFromString(html, 'text/html');
        let hasChange = false;
        const processNode = async (node: Node) => {
            if (node.nodeType === Node.TEXT_NODE && node.textContent) {
                const text = node.textContent;
                if (text.includes('**') ||
                    text.includes('__') ||
                    text.includes('~~') ||
                    /(^|[^\w])_[^_]+_([^\w]|$)/.test(text) ||
                    text.match(/~[^~]+~/)) {
                    const processedText = text.replace(/~([^~]+)~/g, '~~$1~~');
                    const parsed = await marked.parseInline(processedText, {
                        gfm: true,
                        breaks: true,
                    });
                    if (parsed !== text) {
                        const span = document.createElement('span');
                        span.innerHTML = parsed;
                        if (span.innerHTML !== text) {
                            node.parentNode?.replaceChild(span, node);
                            hasChange = true;
                        }
                    }
                }
            }
            else if (node.nodeType === Node.ELEMENT_NODE) {
                const tagName = (node as Element).tagName.toLowerCase();
                if (tagName !== 'pre' &&
                    tagName !== 'code' &&
                    tagName !== 'script' &&
                    tagName !== 'style') {
                    const childNodes = Array.from(node.childNodes);
                    for (const child of childNodes) {
                        await processNode(child);
                    }
                }
            }
        };
        await processNode(doc.body);
        if (hasChange) {
            return await renderMermaidBlocksInHtml(doc.body.innerHTML);
        }
        return await renderMermaidBlocksInHtml(html);
    }
    catch (e) {
        return await renderMermaidBlocksInHtml(html);
    }
};
const DocumentEdit: React.FC = () => {
    useLanguage();
    const { message, modal } = App.useApp();
    const { id } = useParams<{
        id: string;
    }>();
    const navigate = useNavigate();
    const location = useLocation();
    const [searchParams] = useSearchParams();
    const isViewMode = searchParams.get('mode') === 'view';
    const listState = location.state as {
        page?: number;
        pageSize?: number;
        filterObj?: any;
        viewMode?: string;
    } | null;
    const [siderWidth, setSiderWidth] = useState<number>(300);
    const isResizing = React.useRef(false);
    const [documentStatus, setDocumentStatus] = useState<number>();
    const [documentName, setDocumentName] = useState<string>('');
    const [hasCatalog, setHasCatalog] = useState<boolean>(false);
    const [treeData, setTreeData] = useState<TreeNodeData[]>([]);
    const [selectedKey, setSelectedKey] = useState<string>('');
    const [currentContent, setCurrentContent] = useState<string>('');
    const [expandedKeys, setExpandedKeys] = useState<string[]>([]);
    const [editingKey, setEditingKey] = useState<string>('');
    const [editingTitle, setEditingTitle] = useState<string>('');
    const [addingKey, setAddingKey] = useState<string>('');
    const [isEditingDocName, setIsEditingDocName] = useState<boolean>(false);
    const [editingDocName, setEditingDocName] = useState<string>('');
    const [catalogModalOpen, setCatalogModalOpen] = useState<boolean>(false);
    const [referenceModalOpen, setReferenceModalOpen] = useState<boolean>(false);
    const lastSavedContentRef = React.useRef<string>('');
    const contentRef = React.useRef<string>('');
    const editingContainerRef = useRef<HTMLDivElement>(null);
    const [selectedReferenceId, setSelectedReferenceId] = useState<string | undefined>(undefined);
    const [isGenerating, setIsGenerating] = useState<boolean>(false);
    const [isWaitingForFirstChunk, setIsWaitingForFirstChunk] = useState<boolean>(false);
    const [instruction, setInstruction] = useState<string>('');
    const [chapterModalOpen, setChapterModalOpen] = useState<boolean>(false);
    const [selectedChapterKeys, setSelectedChapterKeys] = useState<string[]>([]);
    const editorScrollAreaRef = useRef<HTMLDivElement>(null);
    const wasGeneratingRef = useRef(false);
    const streamRenderFrameRef = useRef<number | null>(null);
    const pendingStreamHtmlRef = useRef<string>('');
    const [wordCountStats, setWordCountStats] = useState({
        words: 0,
        characters: 0,
        charactersNoSpace: 0,
        paragraphs: 0
    });
    const turndownService = React.useMemo(() => {
        const td = new TurndownService({
            headingStyle: 'atx',
            codeBlockStyle: 'fenced',
            emDelimiter: '_',
            strongDelimiter: '**'
        });
        td.addRule('underline', {
            filter: ['u'],
            replacement: (content) => `<u>${content}</u>`
        });
        td.addRule('span-and-mark', {
            filter: (node) => {
                const tag = node.nodeName.toUpperCase();
                const style = node.getAttribute('style') || '';
                const hasColorOrBg = /color|background/.test(style);
                const hasDataColor = node.getAttribute('data-color');
                return (tag === 'SPAN' || tag === 'MARK') && (hasColorOrBg || !!hasDataColor);
            },
            replacement: (content, node) => {
                const tag = node.nodeName.toLowerCase();
                const style = (node as HTMLElement).getAttribute('style');
                const dataColor = (node as HTMLElement).getAttribute('data-color');
                let attrs = '';
                if (style)
                    attrs += ` style="${style}"`;
                if (dataColor)
                    attrs += ` data-color="${dataColor}"`;
                return `<${tag}${attrs}>${content}</${tag}>`;
            }
        });
        td.addRule('block-styles', {
            filter: (node) => {
                const tag = node.nodeName.toUpperCase();
                if (!['P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'DIV'].includes(tag))
                    return false;
                const style = node.getAttribute('style') || '';
                const hasStyle = /text-align|color|background|text-indent/.test(style);
                const hasDataIndent = node.hasAttribute('data-indent');
                const className = node.getAttribute('class') || '';
                const hasAlignClass = className.includes('has-text-align-');
                const hasIndentClass = className.includes('indent-2em');
                return hasStyle || hasAlignClass || hasDataIndent || hasIndentClass;
            },
            replacement: (content, node) => {
                const tag = node.nodeName.toLowerCase();
                const el = node as HTMLElement;
                const attrs: string[] = [];
                const style = el.getAttribute('style');
                if (style)
                    attrs.push(`style="${style}"`);
                const className = el.getAttribute('class');
                if (className)
                    attrs.push(`class="${className}"`);
                const dataIndent = el.getAttribute('data-indent');
                if (dataIndent)
                    attrs.push(`data-indent="${dataIndent}"`);
                const attrStr = attrs.length > 0 ? ' ' + attrs.join(' ') : '';
                return `\n\n<${tag}${attrStr}>${content}</${tag}>\n\n`;
            }
        });
        td.addRule('mermaid-image', {
            filter: (node) => {
                return node.nodeName === 'IMG' && node.getAttribute('data-mermaid') === 'true';
            },
            replacement: (_content, node) => {
                const mermaidSource = decodeMermaidSource((node as HTMLElement).getAttribute('data-mermaid-source'));
                if (!mermaidSource) {
                    return '';
                }
                return `\n\n\`\`\`mermaid\n${mermaidSource}\n\`\`\`\n\n`;
            }
        });
        td.addRule('image-align', {
            filter: (node) => {
                return node.nodeName === 'IMG' && (node.getAttribute('style') || '').includes('text-align');
            },
            replacement: (content, node) => {
                const style = (node as HTMLElement).getAttribute('style');
                const src = (node as HTMLElement).getAttribute('src');
                const alt = (node as HTMLElement).getAttribute('alt');
                return `<img src="${src}" alt="${alt || ''}" style="${style}">`;
            }
        });
        td.use(gfm);
        td.addRule('merged-table', {
            filter: node => node.nodeName === 'TABLE' && node.querySelector('[rowspan]:not([rowspan="1"]), [colspan]:not([colspan="1"])') !== null,
            replacement: (_content, node) => '\n\n' + (node as HTMLElement).outerHTML + '\n\n',
        });
        return td;
    }, []);
    const chapterTreeSaveInProgress = useRef(false);
    const pendingChapterSave = React.useRef<Promise<unknown> | null>(null);
    const autoSaveRef = React.useRef({ selectedKey: '', currentContent: '', isGenerating: false });
    useEffect(() => {
        autoSaveRef.current = { selectedKey, currentContent, isGenerating };
    }, [selectedKey, currentContent, isGenerating]);
    useEffect(() => {
        const timer = setInterval(async () => {
            const { selectedKey, currentContent, isGenerating } = autoSaveRef.current;
            if (isGenerating || isViewMode || documentStatus !== 0 || pendingChapterSave.current)
                return;
            if (selectedKey && currentContent !== lastSavedContentRef.current) {
                if (selectedKey.startsWith('chapter-') || selectedKey.startsWith('sub-'))
                    return;
                try {
                    const markdownContent = turndownService.turndown(currentContent);
                    const saving = saveChapterContent({ chapter_id: selectedKey, content: markdownContent });
                    pendingChapterSave.current = saving;
                    const res = await saving;
                    if (res) {
                        lastSavedContentRef.current = currentContent;
                        setTreeData(prev => updateNodeContent(prev, selectedKey, markdownContent));
                    }
                }
                catch (e) {
                }
                finally {
                    pendingChapterSave.current = null;
                }
            }
        }, 5000);
        return () => clearInterval(timer);
    }, [turndownService, isViewMode, documentStatus]);
    useEffect(() => {
        const handleMouseMove = (e: MouseEvent) => {
            if (!isResizing.current)
                return;
            const offsetLeft = APP_SIDER_WIDTH;
            let newWidth = e.clientX - offsetLeft;
            if (newWidth < 200)
                newWidth = 200;
            if (newWidth > 600)
                newWidth = 600;
            setSiderWidth(newWidth);
        };
        const handleMouseUp = () => {
            isResizing.current = false;
            document.body.style.cursor = 'default';
            document.body.style.userSelect = 'auto';
        };
        document.addEventListener('mousemove', handleMouseMove);
        document.addEventListener('mouseup', handleMouseUp);
        return () => {
            document.removeEventListener('mousemove', handleMouseMove);
            document.removeEventListener('mouseup', handleMouseUp);
        };
    }, []);
    useEffect(() => {
        if (!isEditingDocName && !editingKey)
            return;
        const handleClickOutside = (e: MouseEvent) => {
            const target = e.target as HTMLElement;
            if (editingContainerRef.current && editingContainerRef.current.contains(target))
                return;
            if (target.closest('[data-editing="chapter"]'))
                return;
            if (isEditingDocName) {
                setIsEditingDocName(false);
                setEditingDocName('');
            }
            if (editingKey) {
                handleCancelEdit();
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, [isEditingDocName, editingKey]);
    const flushStreamingContent = React.useCallback((html: string) => {
        setCurrentContent((prev) => (prev === html ? prev : html));
        contentRef.current = html;
    }, []);
    const cancelPendingStreamRender = React.useCallback(() => {
        if (streamRenderFrameRef.current !== null) {
            window.cancelAnimationFrame(streamRenderFrameRef.current);
            streamRenderFrameRef.current = null;
        }
    }, []);
    const scheduleStreamingContentUpdate = React.useCallback((html: string) => {
        pendingStreamHtmlRef.current = html;
        if (streamRenderFrameRef.current !== null) {
            return;
        }
        streamRenderFrameRef.current = window.requestAnimationFrame(() => {
            streamRenderFrameRef.current = null;
            flushStreamingContent(pendingStreamHtmlRef.current);
        });
    }, [flushStreamingContent]);
    useEffect(() => {
        return () => cancelPendingStreamRender();
    }, [cancelPendingStreamRender]);
    useEffect(() => {
        if (!isGenerating)
            return;
        const scrollToLatest = () => {
            const scrollArea = editorScrollAreaRef.current;
            if (!scrollArea)
                return;
            scrollArea.scrollTop = scrollArea.scrollHeight;
            const innerScrollContainer = scrollArea.querySelector('.editor-content-wrapper');
            if (innerScrollContainer instanceof HTMLElement) {
                innerScrollContainer.scrollTop = innerScrollContainer.scrollHeight;
            }
        };
        const rafId = window.requestAnimationFrame(() => {
            window.requestAnimationFrame(scrollToLatest);
        });
        return () => window.cancelAnimationFrame(rafId);
    }, [currentContent, isGenerating]);
    useEffect(() => {
        if (isGenerating) {
            wasGeneratingRef.current = true;
            return;
        }
        if (!wasGeneratingRef.current)
            return;
        wasGeneratingRef.current = false;
        const scrollArea = editorScrollAreaRef.current;
        if (!scrollArea)
            return;
        scrollArea.scrollTop = 0;
        const innerScrollContainer = scrollArea.querySelector('.editor-content-wrapper');
        if (innerScrollContainer instanceof HTMLElement) {
            innerScrollContainer.scrollTop = 0;
        }
    }, [isGenerating]);
    const handleMouseDown = () => {
        if (isGenerating)
            return;
        isResizing.current = true;
        document.body.style.cursor = 'col-resize';
        document.body.style.userSelect = 'none';
    };
    useEffect(() => {
        const fetchDocumentDetail = async () => {
            if (!id)
                return;
            const res = await getDocumentDetail({ id });
            if (isViewMode) {
                const status = Number(res?.data?.status);
                if (!res?.data || status === 1 || status === 3) {
                    if (status === 1) message.warning(t("文档生成中，请稍后再试"));
                    if (status === 3) message.warning(t("文档同步中，请稍后再试"));
                    navigate('/document', { state: listState });
                    return;
                }
            }
            if (res && res.data) {
                setDocumentName(res.data.name || `${t("文档")} #${id}`);
                setDocumentStatus(Number(res.data.status));
                const treeRes = await getChapterTree({ doc_id: id });
                if (treeRes && treeRes.data && treeRes.data.length > 0) {
                    const numberedTree = applyNumbering(treeRes.data);
                    setTreeData(numberedTree);
                    setHasCatalog(true);
                    if (numberedTree.length > 0) {
                        const getAllKeys = (nodes: TreeNodeData[]): string[] => {
                            let keys: string[] = [];
                            nodes.forEach(node => {
                                keys.push(node.key);
                                if (node.children) {
                                    keys = keys.concat(getAllKeys(node.children));
                                }
                            });
                            return keys;
                        };
                        setExpandedKeys(getAllKeys(numberedTree));
                        let targetNode = numberedTree[0];
                        if (targetNode) {
                            while (targetNode.children && targetNode.children.length > 0) {
                                targetNode = targetNode.children[0];
                            }
                            let finalInitialContent = '';
                            if (targetNode.key && !targetNode.key.startsWith('chapter-') && !targetNode.key.startsWith('sub-')) {
                                try {
                                    const detailRes = await getChapterDetail({ chapter_id: targetNode.key });
                                    if (detailRes) {
                                        const rawContent = extractChapterContent(detailRes);
                                        finalInitialContent = await ensureHtml(rawContent);
                                        const updatedTree = updateNodeContent(numberedTree, targetNode.key, rawContent);
                                        setTreeData(updatedTree);
                                    }
                                }
                                catch (e) {
                                    finalInitialContent = await ensureHtml(targetNode.content || '');
                                }
                            }
                            else {
                                finalInitialContent = await ensureHtml(targetNode.content || '');
                            }
                            setCurrentContent(finalInitialContent);
                            contentRef.current = finalInitialContent;
                            lastSavedContentRef.current = finalInitialContent;
                            setSelectedKey(targetNode.key);
                        }
                    }
                    else {
                        setHasCatalog(false);
                        setTreeData([]);
                    }
                }
            }
        };
        fetchDocumentDetail();
    }, [id, isViewMode]);
    const refreshTree = async () => {
        if (!id) return false;
        const treeRes = await getChapterTree({ doc_id: id });
        if (!treeRes?.data) return false;

        const numberedTree = applyNumbering(treeRes.data);
        setTreeData(numberedTree);
        setHasCatalog(numberedTree.length > 0);
        return true;
    };
    const findNodeByKey = (nodes: TreeNodeData[], key: string): TreeNodeData | null => {
        for (const node of nodes) {
            if (node.key === key) {
                return node;
            }
            if (node.children) {
                const found = findNodeByKey(node.children, key);
                if (found)
                    return found;
            }
        }
        return null;
    };
    const updateNodeContent = (nodes: TreeNodeData[], key: string, content: string): TreeNodeData[] => {
        return nodes.map(node => {
            if (node.key === key) {
                return { ...node, content };
            }
            if (node.children) {
                return { ...node, children: updateNodeContent(node.children, key, content) };
            }
            return node;
        });
    };
    const updateNodeTitle = (nodes: TreeNodeData[], key: string, title: string): TreeNodeData[] => {
        return nodes.map(node => {
            if (node.key === key) {
                return { ...node, title, originalTitle: title };
            }
            if (node.children) {
                return { ...node, children: updateNodeTitle(node.children, key, title) };
            }
            return node;
        });
    };
    const deleteNode = (nodes: TreeNodeData[], key: string): TreeNodeData[] => {
        return nodes.filter(node => node.key !== key).map(node =>
            node.children ? { ...node, children: deleteNode(node.children, key) } : node,
        );
    };
    const onSelect = async (selectedKeys: React.Key[]) => {
        if (selectedKeys.length > 0) {
            const key = selectedKeys[0] as string;
            if (isGenerating || key === selectedKey || !(await saveBeforeSwitch()))
                return;
            if (key && !key.startsWith('chapter-') && !key.startsWith('sub-')) {
                try {
                    const res = await getChapterDetail({ chapter_id: key, _t: Date.now() } as any);
                    if (res) {
                        const rawContent = extractChapterContent(res);
                        const htmlContent = await ensureHtml(rawContent);
                        setCurrentContent(htmlContent);
                        lastSavedContentRef.current = htmlContent;
                        setSelectedKey(key);
                        contentRef.current = htmlContent;
                        setTreeData(prev => updateNodeContent(prev, key, rawContent));
                        return;
                    }
                }
                catch (e) {
                }
            }
            const node = findNodeByKey(treeData, key);
            if (node) {
                const content = node.content || '';
                const htmlContent = await ensureHtml(content);
                setCurrentContent(htmlContent);
                contentRef.current = htmlContent;
                lastSavedContentRef.current = htmlContent;
                setSelectedKey(key);
            }
        }
    };
    const onExpand = (expandedKeys: React.Key[]) => {
        setExpandedKeys(expandedKeys as string[]);
    };
    const onDrop = (info: any) => {
        const dropKey = info.node.key;
        const dragKey = info.dragNode.key;
        const dropPos = info.node.pos.split('-');
        const dropPosition = info.dropPosition - Number(dropPos[dropPos.length - 1]);
        const loop = (data: TreeNodeData[], key: string, callback: (node: TreeNodeData, i: number, data: TreeNodeData[]) => void) => {
            for (let i = 0; i < data.length; i++) {
                if (data[i].key === key) {
                    return callback(data[i], i, data);
                }
                if (data[i].children) {
                    loop(data[i].children!, key, callback);
                }
            }
        };
        const data = JSON.parse(JSON.stringify(treeData));
        let dragObj: TreeNodeData | undefined;
        loop(data, dragKey, (item, index, arr) => {
            arr.splice(index, 1);
            dragObj = item;
        });
        if (!dragObj)
            return;
        if (!info.dropToGap) {
            loop(data, dropKey, (item) => {
                item.children = item.children || [];
                delete item.isLeaf;
                item.children.unshift(dragObj!);
            });
        }
        else if ((info.node.children || []).length > 0 &&
            info.node.expanded &&
            dropPosition === 1) {
            loop(data, dropKey, (item) => {
                item.children = item.children || [];
                delete item.isLeaf;
                item.children.unshift(dragObj!);
            });
        }
        else {
            let ar: TreeNodeData[] = [];
            let i: number;
            loop(data, dropKey, (_item, index, arr) => {
                ar = arr;
                i = index;
            });
            if (dropPosition === -1) {
                ar.splice(i!, 0, dragObj!);
            }
            else {
                ar.splice(i! + 1, 0, dragObj!);
            }
        }
        if (getMaxDepth(data) > 9) {
            message.warning(t("目录层级最多支持9级"));
            return;
        }
        const numberedTree = applyNumbering(syncLeafFlag(data));
        setTreeData(numberedTree);
        if (id) {
            saveChapter({ doc_id: id, tree_data: numberedTree }).then(() => refreshTree());
        }
        message.success(t("目录结构已调整"));
    };
    const handleContentChange = (html: string) => {
        setCurrentContent(html);
        contentRef.current = html;
    };
    const saveBeforeSwitch = async (): Promise<boolean> => {
        if (pendingChapterSave.current) {
            await pendingChapterSave.current.catch(() => undefined);
            return saveBeforeSwitch();
        }
        const contentToSave = contentRef.current;
        if (isViewMode || documentStatus === 2 || !selectedKey || contentToSave === lastSavedContentRef.current)
            return true;
        if (documentStatus !== 0 || isGenerating || !id)
            return false;
        try {
            const markdown = turndownService.turndown(contentToSave);
            const updatedTree = updateNodeContent(treeData, selectedKey, markdown);
            const saving = /^\d+$/.test(selectedKey)
                ? saveChapterContent({ chapter_id: selectedKey, content: markdown })
                : saveChapter({ doc_id: id, tree_data: updatedTree });
            pendingChapterSave.current = saving;
            const saved = await saving;
            if (!saved)
                return false;
            setTreeData(updatedTree);
            lastSavedContentRef.current = contentToSave;
            return true;
        }
        catch {
            message.error(t("保存失败，请重试"));
            return false;
        }
        finally {
            pendingChapterSave.current = null;
        }
    };
    const handleSave = async () => {
        if (await saveBeforeSwitch()) {
            message.success(t("保存成功！"));
            if (selectedKey && !/^\d+$/.test(selectedKey))
                await refreshTree();
        }
    };
    const handleBack = async () => {
        if (!(await saveBeforeSwitch()))
            return;
        navigate('/document', { state: listState });
    };
    const checkDocumentAlive = async (requireEditable = true) => {
        if (!id)
            return false;
        const detail = await getDocumentDetail({ id });
        if (!detail?.data)
            return false;
        const status = Number(detail.data.status);
        setDocumentStatus(status);
        if (requireEditable && status !== 0) {
            message.warning(t("文档状态不允许编辑"));
            return false;
        }
        return true;
    };
    const getCurrentNodeTitle = () => {
        const node = findNodeByKey(treeData, selectedKey);
        return node ? node.title : '';
    };
    const handleEditNode = (key: string, title: string) => {
        setEditingKey(key);
        setEditingTitle(title);
        setIsEditingDocName(false);
        setEditingDocName('');
    };
    const saveChapterTree = async (updatedTree: TreeNodeData[], newChapterKey?: string) => {
        if (!id || isViewMode || isGenerating || chapterTreeSaveInProgress.current) return false;

        chapterTreeSaveInProgress.current = true;
        try {
            if (!(await checkDocumentAlive())) return false;
            if (!(await saveChapter({ doc_id: id, tree_data: updatedTree }))) return false;

            if (newChapterKey) {
                const refreshed = await refreshTree().catch(() => false);
                if (!refreshed) {
                    // The chapter exists on the server. Discard the temporary key so it cannot be submitted again.
                    setTreeData(syncLeafFlag(deleteNode(updatedTree, newChapterKey)));
                    message.warning(t("章节已保存，目录刷新失败，请重新打开文档"));
                }
            } else {
                setTreeData(updatedTree);
                setHasCatalog(updatedTree.length > 0);
            }
            return true;
        } catch {
            message.error(t("保存目录失败，请重试"));
            return false;
        } finally {
            chapterTreeSaveInProgress.current = false;
        }
    };

    const handleConfirmEdit = async () => {
        if (!editingTitle.trim()) {
            message.warning(t("目录名称不能为空"));
            return;
        }
        const newChapterKey = addingKey === editingKey ? addingKey : undefined;
        const updatedTree = applyNumbering(updateNodeTitle(treeData, editingKey, editingTitle));
        if (!(await saveChapterTree(updatedTree, newChapterKey))) return;

        if (newChapterKey) setAddingKey('');
        setEditingKey('');
        setEditingTitle('');
        message.success(newChapterKey ? t("创建成功") : t("修改成功"));
    };
    const handleCancelEdit = () => {
        if (addingKey && addingKey === editingKey) {
            const updatedTree = syncLeafFlag(deleteNode(treeData, addingKey));
            setTreeData(updatedTree);
            setAddingKey('');
        }
        setEditingKey('');
        setEditingTitle('');
    };
    const handleDeleteNode = (key: string, title: string) => {
        modal.confirm({
            title: t("确认删除"),
            icon: <ExclamationCircleOutlined />,
            content: `${t("确认删除")} "${title}"?`,
            okText: t("确定"),
            cancelText: t("取消"),
            maskClosable: false,
            onOk: async () => {
                const updatedTree = applyNumbering(syncLeafFlag(deleteNode(treeData, key)));
                if (!(await saveChapterTree(updatedTree))) return;

                if (selectedKey && !findNodeByKey(updatedTree, selectedKey)) {
                    setSelectedKey('');
                    setCurrentContent('');
                    contentRef.current = '';
                    lastSavedContentRef.current = '';
                }
                message.success(t("删除成功"));
            },
        });
    };
    const handleExport = async (format: 'word' | 'pdf') => {
        if (!(await checkDocumentAlive(false))) return;
        const hide = message.loading(`${t("导出")} ${format === 'pdf' ? 'PDF' : 'Word'}...`, 0);
        try {
            if (id) {
                setIsGenerating(true);
                const chapterHtmlMap: Record<string, string> = {};
                const collectChapterHtml = async (nodes: TreeNodeData[]) => {
                    for (const node of nodes) {
                        if (/^\d+$/.test(String(node.key))) {
                            if (String(node.key) === selectedKey && currentContent) {
                                chapterHtmlMap[String(node.key)] = await addExportImageSourcesToMermaidHtml(currentContent);
                            }
                            else {
                                const renderedHtml = await renderMarkdownToHtml(node.content || '');
                                chapterHtmlMap[String(node.key)] = await addExportImageSourcesToMermaidHtml(renderedHtml);
                            }
                        }
                        if (node.children?.length) {
                            await collectChapterHtml(node.children);
                        }
                    }
                };
                await collectChapterHtml(treeData);
                const res = await exportDocument(id, format, chapterHtmlMap);
                if (res && res.blob) {
                    const url = window.URL.createObjectURL(res.blob);
                    const link = document.createElement('a');
                    link.href = url;
                    const fileExtension = format === 'pdf' ? '.pdf' : '.docx';
                    link.download = res.fileName || `${documentName}${fileExtension}`;
                    document.body.appendChild(link);
                    link.click();
                    document.body.removeChild(link);
                    setTimeout(() => window.URL.revokeObjectURL(url), 60000);
                    hide();
                    message.success(t("导出成功"));
                }
                else {
                    hide();
                }
            }
        }
        catch (error) {
            hide();
            message.error(t("导出失败"));
        }
        finally {
            setIsGenerating(false);
            setIsWaitingForFirstChunk(false);
        }
    };
    const exportMenuItems: MenuProps['items'] = [
        {
            key: 'word',
            label: t("导出为 Word"),
            onClick: () => handleExport('word'),
        },
        {
            key: 'pdf',
            label: t("导出为 PDF"),
            onClick: () => handleExport('pdf'),
        },
    ];
    const handleEditDocName = () => {
        setIsEditingDocName(true);
        setEditingDocName(documentName);
        setEditingKey('');
        setEditingTitle('');
        setAddingKey('');
    };
    const handleConfirmDocNameEdit = async () => {
        const nextName = normalizeDocumentName(editingDocName);
        if (!nextName.trim()) {
            message.warning(t("文档名称不能为空"));
            return;
        }
        if (id) {
            try {
                const res = await editDocument({
                    id,
                    name: nextName
                });
                if (res) {
                    setDocumentName(nextName);
                    setIsEditingDocName(false);
                    message.success(t("修改成功"));
                }
            }
            catch (error) {
            }
        }
        else {
            setDocumentName(nextName);
            setIsEditingDocName(false);
            message.success(t("修改成功"));
        }
    };
    const handleCancelDocNameEdit = () => {
        setIsEditingDocName(false);
        setEditingDocName('');
    };
    const handleUploadReference = async () => {
        if (!(await checkDocumentAlive()))
            return;
        setReferenceModalOpen(true);
    };
    const handleReferenceSave = async (references: any[]) => {
        if (!id)
            return;
        const res = await saveReference(id, references, 1);
        if (res && res.code === 200) {
            message.success(`${t("保存成功！")} (${references.length})`);
        }
    };
    const handleGenerateCatalog = async () => {
        if (!(await checkDocumentAlive()))
            return;
        setCatalogModalOpen(true);
    };
    const handleCatalogSave = async (newTreeData: TreeNodeData[], referenceId?: string) => {
        if (!id || !(await checkDocumentAlive()) || !(await saveBeforeSwitch()))
            return;
        const res = await saveChapter({ doc_id: id, tree_data: newTreeData });
        if (res) {
            const treeRes = await getChapterTree({ doc_id: id });
            if (treeRes && treeRes.data) {
                const numberedTree = applyNumbering(treeRes.data);
                setTreeData(numberedTree);
                setHasCatalog(numberedTree.length > 0);
                setSelectedReferenceId(referenceId);
                setCatalogModalOpen(false);
                message.success(t("目录已保存！"));
                const getAllKeys = (nodes: TreeNodeData[]): string[] => {
                    let keys: string[] = [];
                    nodes.forEach(node => {
                        keys.push(node.key);
                        if (node.children) {
                            keys = keys.concat(getAllKeys(node.children));
                        }
                    });
                    return keys;
                };
                setExpandedKeys(getAllKeys(numberedTree));
                if (numberedTree.length > 0 && !selectedKey) {
                    const firstNode = numberedTree[0];
                    if (firstNode) {
                        setSelectedKey(firstNode.key);
                        setCurrentContent(await ensureHtml(firstNode.content || ''));
                    }
                }
            }
        }
    };
    const startGeneration = async (targetChapterId?: string, forceIsCurrent: boolean = false) => {
        if (!id) {
            message.error(t("文档ID不存在"));
            return;
        }
        const chapterId = Number(targetChapterId || selectedKey);
        const isCurrentChapter = forceIsCurrent || String(chapterId) === selectedKey;
        const previousContent = isCurrentChapter ? currentContent : '';
        setIsGenerating(true);
        setIsWaitingForFirstChunk(true);
        message.loading({ content: t("内容创作中.."), key: 'generating', duration: 0 });
        try {
            const paramsToSign = {
                doc_id: id,
                chapter_id: chapterId,
                instruction: instruction.trim()
            };
            const runGenerateContent = async () => {
                let newContent = '';
                let hasDestroyedLoading = false;
                await generateDocumentContent(paramsToSign, async (chunk) => {
                    if (chunk.startsWith('Error:')) {
                        throw new Error(chunk.replace(/^Error:\s*/, '').trim());
                    }
                    newContent += chunk;
                    const resetMarker='\u001eGENREV_RESET\u001e';
                    if(newContent.includes(resetMarker))newContent=newContent.slice(newContent.lastIndexOf(resetMarker)+resetMarker.length);
                    let displayContent = newContent.replace(/<think>[\s\S]*?<\/think>/g, '');
                    displayContent = displayContent.replace(/<think>[\s\S]*/g, '');
                    displayContent = displayContent.trimStart();
                    if (displayContent && isCurrentChapter) {
                        if (!hasDestroyedLoading) {
                            hasDestroyedLoading = true;
                            setIsWaitingForFirstChunk(false);
                            message.destroy('generating');
                        }
                        const html = await marked.parse(displayContent);
                        scheduleStreamingContentUpdate(html);
                    }
                });
                let finalContent = newContent.replace(/<think>[\s\S]*?<\/think>/g, '');
                finalContent = finalContent.replace(/<think>[\s\S]*/g, '');
                finalContent = finalContent.trimStart();
                if (isCurrentChapter) {
                    const finalHtml = await ensureHtml(finalContent);
                    cancelPendingStreamRender();
                    flushStreamingContent(finalHtml);
                    lastSavedContentRef.current = finalHtml;
                }
                setTreeData(prev => updateNodeContent(prev, String(chapterId), finalContent));
                await saveChapterContent({ chapter_id: String(chapterId), content: finalContent });
            };
            await runGenerateContent();
            message.success({ content: t("生成完成"), key: 'generating' });
        }
        catch (error: any) {
            const normalizedMessage = normalizeErrorMessage(error);
            {
                message.error({ content: normalizedMessage || t("生成失败..."), key: 'generating' });
            }
            if (isCurrentChapter) {
                cancelPendingStreamRender();
                flushStreamingContent(previousContent);
            }
        }
        finally {
            setIsGenerating(false);
            setIsWaitingForFirstChunk(false);
        }
    };
    const getFlatSelectOptions = (nodes: TreeNodeData[]): any[] => {
        let options: any[] = [];
        nodes.forEach(node => {
            options.push({
                label: node.title,
                value: node.key,
                disabled: !String(node.key).match(/^\d+$/)
            });
            if (node.children && node.children.length > 0) {
                options = options.concat(getFlatSelectOptions(node.children));
            }
        });
        return options;
    };
    const handleStartCreating = async () => {
        if (!hasCatalog || treeData.length === 0) {
            message.warning(t("请先生成目录后再开始创作！"));
            return;
        }
        if (!selectedKey) {
            message.warning(t("请先选择一个章节"));
            return;
        }
        const validChapters = [];
        const collectValidChapters = (nodes: TreeNodeData[]) => {
            nodes.forEach(node => {
                if (String(node.key).match(/^\d+$/)) {
                    validChapters.push(node.key);
                }
                if (node.children)
                    collectValidChapters(node.children);
            });
        };
        collectValidChapters(treeData);
        if (validChapters.length === 0) {
            message.warning(t("请先保存章节再开始创作"));
            return;
        }
        setSelectedChapterKeys([selectedKey]);
        setChapterModalOpen(true);
    };
    const handleBatchGenerate = async () => {
        if (!(await checkDocumentAlive()))
            return;
        if (selectedChapterKeys.length === 0) {
            message.warning(t("请至少选择一个章节"));
            return;
        }
        const validSelectedKeys = selectedChapterKeys.filter(key => String(key).match(/^\d+$/));
        if (validSelectedKeys.length === 0) {
            message.warning(t("请选择已保存的章节进行创作"));
            return;
        }
        const leafChapterKeys = validSelectedKeys.filter(key => !findNodeByKey(treeData, key)?.children?.length);
        const includesParent = leafChapterKeys.length !== validSelectedKeys.length;
        if (!leafChapterKeys.length) {
            message.warning(t("所选章节均包含子章节，无法生成内容"));
            return;
        }
        try {
            const res = await getDocumentReference(id!, 1);
            if (res && res.code === 200 && Array.isArray(res.data)) {
                const processingDocs = res.data.filter((item: any) => {
                    if (item.rag_result === 0) {
                        if (item.reference_scope === '0')
                            return true;
                        const scopeChapters = item.reference_scope.split(',');
                        return leafChapterKeys.some(key => scopeChapters.includes(String(key)));
                    }
                    return false;
                });
                if (processingDocs.length > 0) {
                    message.loading(t("参考资料正在处理中，请稍后再试"), 2);
                    return;
                }
            }
        }
        catch (error) {
        }
        const chaptersWithContent = leafChapterKeys.filter(key => {
            const node = findNodeByKey(treeData, key);
            const plainContent = node?.content ? node.content.replace(/<[^>]*>/g, '').trim() : '';
            return !!plainContent;
        });
        const runGeneration = async () => {
            setChapterModalOpen(false);
            if (leafChapterKeys.length === 1) {
                const targetKey = leafChapterKeys[0];
                if (targetKey !== selectedKey) {
                    setSelectedKey(targetKey);
                    try {
                        const res = await getChapterDetail({ chapter_id: targetKey });
                        const content = extractChapterContent(res);
                        const html = await ensureHtml(content);
                        setCurrentContent(html);
                        lastSavedContentRef.current = html;
                    }
                    catch (e) {
                    }
                }
                await startGeneration(targetKey, true);
                setInstruction('');
            }
            else {
                const hideLoading = message.loading(t("正在启动批量生成任务..."), 0);
                try {
                    const statusResult = await editDocument({ id: Number(id), status: 1 });
                    if (!statusResult) throw new Error(t("启动批量生成失败"));
                    hideLoading();
                    message.info(t("批量生成已启动，完成后可在列表查看"));
                    navigate('/document');
                    void generateAllDocument(id!, 'overwrite', leafChapterKeys, instruction.trim()).catch(() => {
                        message.error(t("文档生成失败，请在列表中重试"));
                    });
                }
                catch (error) {
                    hideLoading();
                    message.error(t("启动批量生成失败"));
                }
            }
        };
        if (includesParent || chaptersWithContent.length > 0) {
            const confirmModal = modal.confirm({
                title: t("确认开始创作？"),
                content: [
                    includesParent ? t("包含子章节的章节将跳过，仅生成末级章节。") : '',
                    chaptersWithContent.length
                        ? t("有 ") + chaptersWithContent.length + t(" 个末级章节已有内容，继续将覆盖现有内容。")
                        : '',
                ].filter(Boolean).join(' '),
                maskClosable: false,
                onOk: () => {
                    confirmModal.destroy();
                    runGeneration();
                },
            });
        }
        else {
            runGeneration();
        }
    };
    const handleCatalogRegenerate = () => {
        message.info(t("正在重新生成目录..."));
    };
    const handleAddChapter = () => {
        if (addingKey) {
            message.warning(t("请先完成当前章节的创建"));
            return;
        }
        const timestamp = Date.now();
        const newKeyStr = `chapter-${timestamp}`;
        const newNode: TreeNodeData = {
            key: newKeyStr,
            title: '',
            children: [],
            content: ''
        };
        setTreeData([...treeData, newNode]);
        setAddingKey(newKeyStr);
        setEditingKey(newKeyStr);
        setEditingTitle('');
    };
    const handleAddSubChapter = (parentKey: string) => {
        if (getNodeDepth(treeData, parentKey) >= 9) {
            message.warning(t("目录层级最多支持9级"));
            return;
        }
        if (addingKey) {
            message.warning(t("请先完成当前章节的创建"));
            return;
        }
        const timestamp = Date.now();
        const newKeyStr = `sub-${timestamp}`;
        const newNode: TreeNodeData = {
            key: newKeyStr,
            title: '',
            isLeaf: true,
            content: ''
        };
        const addNode = (nodes: TreeNodeData[], key: string): TreeNodeData[] => {
            return nodes.map(node => {
                if (node.key === key) {
                    const newChildren = [...(node.children || []), newNode];
                    return { ...node, children: newChildren, isLeaf: false };
                }
                if (node.children) {
                    return { ...node, children: addNode(node.children, key) };
                }
                return node;
            });
        };
        setTreeData(addNode(treeData, parentKey));
        if (!expandedKeys.includes(parentKey)) {
            setExpandedKeys([...expandedKeys, parentKey]);
        }
        setAddingKey(newKeyStr);
        setEditingKey(newKeyStr);
        setEditingTitle('');
    };
    return (<>
      <Helmet>
        <title>{t("编辑文档 -")}{documentName}</title>
      </Helmet>

      <style>{`
        .custom-tree .ant-tree-treenode {
          width: 100%;
          padding: 2px 0;
          margin-bottom: 1px;
          display: flex;
          align-items: center;
        }
        .custom-tree.view-mode-tree .ant-tree-node-content-wrapper {
          cursor: default !important;
        }
        .custom-tree .ant-tree-node-content-wrapper {
          flex: 1;
          min-width: 0;
          display: flex;
          align-items: center;
          transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);
          border-radius: 8px;
          padding: 6px 10px 6px 8px !important;
          margin: 0 8px 0 0;
          border: 1px solid transparent;
          position: relative;
        }
        .custom-tree .ant-tree-node-content-wrapper::before {
          content: '';
          position: absolute;
          left: 0;
          top: 50%;
          transform: translateY(-50%);
          width: 3px;
          height: 0;
          border-radius: 0 3px 3px 0;
          background: #1677ff;
          transition: height 0.25s cubic-bezier(0.4, 0, 0.2, 1);
        }
        .custom-tree .ant-tree-node-content-wrapper:hover {
          background-color: rgba(22, 119, 255, 0.04);
          border-color: rgba(22, 119, 255, 0.08);
        }
        .custom-tree .ant-tree-node-content-wrapper:hover::before {
          height: 50%;
        }
        .custom-tree .ant-tree-node-selected .ant-tree-node-content-wrapper {
          background: linear-gradient(135deg, rgba(22, 119, 255, 0.08) 0%, rgba(22, 119, 255, 0.04) 100%) !important;
          border-color: rgba(22, 119, 255, 0.12) !important;
          font-weight: 500;
        }
        .custom-tree .ant-tree-node-selected .ant-tree-node-content-wrapper::before {
          height: 70%;
        }
        .custom-tree .ant-tree-title {
          width: 100%;
        }
        .custom-tree .ant-tree-switcher {
          width: 20px !important;
          height: 20px !important;
          line-height: 1 !important;
          justify-content: center !important;
          display: inline-flex !important;
          align-items: center;
          align-self: center;
          border-radius: 4px;
          transition: all 0.2s;
          margin-right: 2px;
          flex-shrink: 0;
        }
        .custom-tree .ant-tree-switcher:hover {
          background: rgba(22, 119, 255, 0.06);
        }
        .custom-tree .ant-tree-switcher .anticon {
          font-size: 14px;
          color: #8c8c8c;
          transition: color 0.2s;
        }
        .custom-tree .ant-tree-switcher:hover .anticon {
          color: #1677ff;
        }
        .custom-tree .ant-tree-indent-unit {
          width: 20px;
          align-self: stretch;
        }
        .custom-tree .ant-tree-indent {
          display: flex;
          align-items: center;
          flex-shrink: 0;
        }
        .doc-edit-sider .ant-layout-sider-children {
          height: 100% !important;
          display: flex;
          flex-direction: column;
        }
        .doc-edit-sider {
          position: relative;
          height: 100% !important;
          background: transparent !important;
        }
        .doc-edit-sider > .ant-layout-sider-children {
          height: 100% !important;
        }
        .resize-handle {
          position: absolute;
          top: 0;
          right: -5px;
          width: 10px;
          height: 100%;
          cursor: col-resize;
          z-index: 10;
          transition: background 0.2s;
        }
        .resize-handle:hover, .resize-handle.resizing {
          background: rgba(22, 119, 255, 0.08);
        }
        .resize-handle::after {
          content: '';
          position: absolute;
          top: 50%;
          right: 4px;
          transform: translateY(-50%);
          width: 3px;
          height: 32px;
          border-radius: 2px;
          background: #e8ecf1;
          transition: background 0.2s;
        }
        .resize-handle:hover::after, .resize-handle.resizing::after {
          background: #1677ff;
        }
        .document-edit-container {
          position: fixed;
          top: ${APP_HEADER_HEIGHT}px;
          left: ${APP_SIDER_WIDTH}px;
          right: 0;
          bottom: 0;
          display: flex;
          flex-direction: column;
          overflow: hidden;
          background: var(--color-page-bg, #f2f4f8);
          z-index: 100;
          padding-top: 18px;
        }
        .document-edit-card {
          margin: 0 18px 18px 18px;
          background: rgba(255, 255, 255, 0.88);
          border: 1px solid rgba(229, 231, 235, 0.82);
          border-radius: 14px;
          box-shadow: 0 8px 28px rgba(99, 102, 241, 0.06);
          backdrop-filter: blur(8px);
          flex: 1;
          display: flex;
          flex-direction: column;
          overflow: hidden;
        }
        .document-edit-container > .document-edit-card > .ant-layout {
          height: 100% !important;
          background: transparent !important;
        }
        .document-edit-container .ant-layout-has-sider {
          height: 100% !important;
          background: transparent !important;
        }
        .document-edit-container .ant-layout-sider {
          background: transparent !important;
          border-right: 1px solid #e8ecf1 !important;
        }
        .document-edit-container .ant-layout-content {
          background: #f5f5f5 !important;
          border-top-left-radius: 8px;
        }
        .document-edit-toolbar {
          border-bottom: 1px solid #e8ecf1;
        }
        .tree-node-actions {
          display: none;
        }
        .ant-tree-treenode:hover .tree-node-actions {
          display: flex;
        }
        .editor-paper {
          background: #fff;
          width: 100%;
          margin: 0 auto;
          padding: 20px 24px;
          height: 100%;
          box-shadow: 0 1px 2px 0 rgba(0, 0, 0, 0.03), 0 1px 6px -1px rgba(0, 0, 0, 0.02), 0 2px 4px 0 rgba(0, 0, 0, 0.02);
          display: flex;
          flex-direction: column;
          position: relative;
          overflow: hidden;
        }
        .custom-scrollbar::-webkit-scrollbar {
          width: 5px;
          height: 5px;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb {
          background: #d9dde3;
          border-radius: 3px;
        }
        .custom-scrollbar::-webkit-scrollbar-track {
          background: transparent;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover {
          background: #bcc1ca;
        }
        .doc-name-card {
          background: #fff;
          border-radius: 10px;
          padding: 12px 14px;
          margin: 0 8px;
          box-shadow: 0 1px 3px rgba(0, 0, 0, 0.04), 0 2px 8px rgba(0, 0, 0, 0.02);
          border: 1px solid #edf0f4;
          transition: box-shadow 0.2s;
        }
        .doc-name-card:hover {
          box-shadow: 0 2px 6px rgba(0, 0, 0, 0.06), 0 4px 12px rgba(0, 0, 0, 0.03);
        }
        .tree-node-dot {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          width: 6px;
          height: 6px;
          min-width: 6px;
          border-radius: 50%;
          margin-right: 8px;
          background: #c1c9d4;
          transition: all 0.25s;
        }
        .ant-tree-node-selected .tree-node-dot {
          background: #1677ff;
          box-shadow: 0 0 0 3px rgba(22, 119, 255, 0.15);
        }
        .ant-tree-treenode:hover .tree-node-dot {
          background: #8eaed8;
        }
        .tree-node-title-text {
          font-size: 15px;
          color: #3a3f47;
          transition: color 0.25s;
        }
        .ant-tree-node-selected .tree-node-title-text {
          color: #1677ff;
        }
        .doc-edit-toolbar {
          border-bottom: 1px solid #e8ecf1;
          background: transparent;
          height: 1px;
          line-height: 0;
          font-size: 0;
        }
        .document-edit-header {
          display: flex;
          align-items: center;
          gap: 16px;
          padding: 14px 18px;
          background: rgba(255, 255, 255, 0.72);
          border-bottom: 1px solid #edf0f4;
          flex-shrink: 0;
          width: 100%;
          box-sizing: border-box;
        }
        .doc-edit-header-left {
          display: flex;
          align-items: center;
          gap: 10px;
          min-width: 0;
          flex: 1;
        }
        .doc-edit-header-actions {
          display: inline-flex;
          align-items: center;
          margin-left: auto;
          flex-shrink: 0;
        }
        .doc-edit-back-btn {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          width: 34px;
          height: 34px;
          min-width: 34px;
          padding: 0 !important;
          border-radius: 10px;
          color: #4b5563;
        }
        .doc-edit-back-btn:hover {
          color: #1677ff !important;
          background: rgba(22, 119, 255, 0.08) !important;
        }
        .doc-edit-page-title {
          display: flex;
          align-items: center;
          gap: 8px;
          min-width: 0;
        }
        .doc-edit-page-title-bar {
          width: 4px;
          height: 18px;
          border-radius: 999px;
          background: linear-gradient(180deg, #4da3ff 0%, #1677ff 100%);
          flex-shrink: 0;
        }
        .doc-edit-page-title-text {
          margin: 0;
          font-size: 18px;
          line-height: 1;
          font-weight: 700;
          color: #111827;
          white-space: nowrap;
        }
        .sider-header-label {
          font-size: 13px;
          font-weight: 600;
          color: #8c94a3;
          text-transform: uppercase;
          letter-spacing: 0.8px;
          padding: 12px 16px 8px;
        }
      `}</style>

      <div className="document-edit-container">
        <div className="document-edit-card">
          <div className="document-edit-header">
            <div className="doc-edit-header-left">
              <Button type="text" icon={<LeftOutlined />} onClick={handleBack} disabled={isGenerating} className="doc-edit-back-btn"/>
              <div className="doc-edit-page-title">
                <span className="doc-edit-page-title-bar"/>
                <h2 className="doc-edit-page-title-text">{isViewMode ? t("文档查看") : t("文档编辑")}</h2>
              </div>
            </div>
            <Space className="doc-edit-header-actions">
              {!isViewMode && (<Button type="primary" onClick={handleSave} style={{ borderRadius: '6px' }} disabled={isGenerating}>{t("保存")}</Button>)}
              <Dropdown menu={{ items: exportMenuItems }} placement="bottomRight" disabled={isGenerating}>
                <Button style={{ borderRadius: '6px' }} disabled={isGenerating}>{t("导出")}</Button>
              </Dropdown>
            </Space>
          </div>

          <Layout style={{ flex: 1, minHeight: 0 }}>
            {/* 左侧目录 Sider */}
            <Sider width={siderWidth} className="border-r doc-edit-sider" style={{ background: 'transparent', display: 'flex', flexDirection: 'column', height: '100%', position: 'relative' }}>
              <div className="resize-handle" onMouseDown={handleMouseDown}/>
              <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden', height: '100%', padding: '12px 0' }}>
                {/* 文档名称区域 */}
                <div style={{ flexShrink: 0, marginBottom: '16px' }}>
                  {isEditingDocName ? (<div className="flex items-center gap-2" ref={editingContainerRef}>
                      <Input size="small" value={editingDocName} onChange={(e) => setEditingDocName(normalizeDocumentName(e.target.value))} onPressEnter={handleConfirmDocNameEdit} autoFocus maxLength={DOCUMENT_NAME_MAX_LENGTH} showCount/>
                      <Button size="small" type="link" onClick={handleConfirmDocNameEdit}>{t("确定")}</Button>
                      <Button size="small" type="link" onClick={handleCancelDocNameEdit}>{t("取消")}</Button>
                    </div>) : (<div className="doc-name-card">
                      <div style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                width: '100%'
            }}>
                        <span style={{
                fontWeight: 600,
                fontSize: '14px',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
                marginRight: '8px',
                color: '#1f2937'
            }}>{documentName}</span>
                        {!isViewMode && (<Space size={2} style={{ flexShrink: 0 }}>
                            <Button size="small" type="text" icon={<EditOutlined />} onClick={handleEditDocName} disabled={isGenerating} style={{ color: '#94a3b8', borderRadius: '6px' }}/>
                            <Button size="small" type="text" icon={<PlusOutlined />} onClick={handleAddChapter} style={{ color: '#94a3b8', borderRadius: '6px' }} disabled={isGenerating}/>
                          </Space>)}
                      </div>
                    </div>)}
                </div>

                <div className="sider-header-label">{t("目录")}</div>

                {/* 目录树区域 */}
                <div className="custom-scrollbar" style={{ flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden' }}>
                  {treeData.length === 0 ? (<div style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                height: '100%',
                color: '#999',
                padding: '32px 24px'
            }}>
                      <div style={{
                width: '56px',
                height: '56px',
                borderRadius: '16px',
                background: 'linear-gradient(135deg, #edf0f4 0%, #e2e6ec 100%)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: '16px'
            }}>
                        <UnorderedListOutlined style={{ fontSize: '24px', color: '#94a3b8' }}/>
                      </div>
                      <div style={{ fontSize: '15px', fontWeight: 500, marginBottom: '6px', color: '#64748b' }}>{t("暂无目录")}</div>
                      <div style={{ fontSize: '14px', color: '#94a3b8', textAlign: 'center', lineHeight: '1.5' }}>{t("当前文档暂无目录")}<br />{t("请返回列表页重新发起创建流程")}</div>
                    </div>) : (<Tree draggable={!isGenerating} blockNode selectedKeys={[selectedKey]} expandedKeys={expandedKeys} onSelect={(keys) => {
                if (isGenerating) {
                    message.warning(t("生成内容时无法切换章节"));
                    return;
                }
                onSelect(keys);
            }} onExpand={onExpand} onDrop={(info) => {
                if (isViewMode)
                    return;
                onDrop(info);
            }} treeData={treeData} className={`custom-tree ${isViewMode ? 'view-mode-tree' : ''}`} allowDrop={() => !isGenerating && !isViewMode} titleRender={(node) => {
                const nodeData = node as TreeNodeData;
                if (!isViewMode && editingKey === nodeData.key) {
                    return (<div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()} data-editing="chapter">
                              <Input size="small" value={editingTitle} onChange={(e) => setEditingTitle(e.target.value.slice(0, 100))} onPressEnter={handleConfirmEdit} autoFocus style={{ width: '150px' }} placeholder={t("请输入名称")} maxLength={100} showCount/>
                              <Button size="small" type="link" onClick={handleConfirmEdit}>{t("确定")}</Button>
                              <Button size="small" type="link" onClick={handleCancelEdit}>{t("取消")}</Button>
                            </div>);
                }
                return (<div style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        width: '100%'
                    }}>
                            <span style={{
                        display: 'flex',
                        alignItems: 'center',
                        flex: 1,
                        minWidth: 0,
                        overflow: 'hidden',
                        marginRight: '8px'
                    }}>
                              <span className="tree-node-dot"/>
                              <span className="tree-node-title-text" style={{
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap'
                    }}>{nodeData.title}</span>
                            </span>

                            {!isViewMode && (<Space size={2} style={{ flexShrink: 0 }} className="tree-node-actions">
                                <Button size="small" type="text" icon={<EditOutlined />} onClick={(e) => {
                            e.stopPropagation();
                            handleEditNode(nodeData.key, (nodeData.originalTitle || nodeData.title) as string);
                        }} disabled={isGenerating} style={{ color: '#94a3b8', borderRadius: '4px' }}/>
                                <Button size="small" type="text" danger icon={<DeleteOutlined />} onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteNode(nodeData.key, nodeData.title as string);
                        }} disabled={isGenerating}/>
                                <Button size="small" type="text" icon={<PlusOutlined />} onClick={(e) => {
                            e.stopPropagation();
                            handleAddSubChapter(nodeData.key);
                        }} style={{ color: '#94a3b8', borderRadius: '4px' }} disabled={isGenerating}/>
                              </Space>)}
                          </div>);
            }}/>)}
                </div>
              </div>
            </Sider>

            {/* 右侧内容区域 */}
            <Content style={{ minHeight: 0, overflow: 'hidden', position: 'relative', display: 'flex', flexDirection: 'column' }}>
              {treeData.length === 0 ? (<div style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                flex: 1,
                color: '#999'
            }}>
                  <EditOutlined style={{ fontSize: '64px', marginBottom: '24px', color: '#d9d9d9' }}/>
                  <div style={{ fontSize: '18px', marginBottom: '12px' }}>{t("暂无内容")}</div>
                  <div style={{ fontSize: '16px', color: '#bfbfbf' }}>{t("请先生成文档目录后开始编辑")}</div>
                </div>) : selectedKey ? (<div style={{ padding: '16px 24px', flex: 1, display: 'flex', justifyContent: 'center', overflow: 'hidden' }}>
                  <div className="editor-paper">
                    {/* 章节标题栏 */}
                    <div style={{ flexShrink: 0, marginBottom: '16px', paddingBottom: '12px', borderBottom: '1px solid #f0f0f0' }}>
                      <div style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between'
            }}>
                        <h1 style={{ margin: 0, fontSize: '20px', fontWeight: 600, color: '#1f1f1f' }}>
                          {getCurrentNodeTitle()}
                        </h1>
                        {!isViewMode && (<Space size={4} style={{ flexShrink: 0 }}>
                            <Button size="small" type="text" icon={<EditOutlined />} onClick={() => handleEditNode(selectedKey, getCurrentNodeTitle())} disabled={isGenerating} style={{ color: '#8c8c8c' }}/>
                            <Button size="small" type="text" icon={<PlusOutlined />} onClick={() => handleAddSubChapter(selectedKey)} style={{ color: '#8c8c8c' }} disabled={isGenerating}/>
                          </Space>)}
                      </div>
                    </div>

                    <div ref={editorScrollAreaRef} className="custom-scrollbar" style={{ flex: 1, overflowY: 'auto', paddingBottom: '25px' }}>
                      <RichTextEditor key={selectedKey} value={currentContent} readOnly={isGenerating || isViewMode} onChange={handleContentChange} placeholder={t("请输入文档内容...")} height="100%" docId={id} chapterId={selectedKey} onWordCountChange={setWordCountStats}/>
                    </div>

                    <div style={{
                position: 'absolute',
                bottom: '12px',
                left: '24px',
                zIndex: 100,
                fontSize: '16px',
                color: '#666',
                userSelect: 'none'
            }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>{t("字数：")}{wordCountStats.words}
                      </div>
                    </div>

                    {!isViewMode && (<div style={{
                    position: 'absolute',
                    bottom: '12px',
                    right: '24px',
                    display: 'flex',
                    gap: '24px',
                    zIndex: 100
                }}>
                        <a onClick={(e) => {
                    if (isGenerating)
                        return;
                    e.preventDefault();
                    handleStartCreating();
                }} style={{
                    cursor: (!hasCatalog || treeData.length === 0 || isGenerating) ? 'not-allowed' : 'pointer',
                    color: (!hasCatalog || treeData.length === 0 || isGenerating) ? '#d9d9d9' : '#1890ff',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px',
                    fontSize: '16px',
                    opacity: (!hasCatalog || treeData.length === 0 || isGenerating) ? 0.5 : 1,
                    transition: 'all 0.3s'
                }}>
                          <EditFilled />{t("开始创作")}</a>
                        <a onClick={(e) => {
                    if (isGenerating)
                        return;
                    e.preventDefault();
                    handleUploadReference();
                }} style={{
                    cursor: isGenerating ? 'not-allowed' : 'pointer',
                    color: isGenerating ? '#d9d9d9' : '#1890ff',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px',
                    fontSize: '16px',
                    opacity: isGenerating ? 0.5 : 1,
                    transition: 'all 0.3s'
                }}>
                          <UploadOutlined />{t("上传参考资料")}</a>
                      </div>)}
                  </div>
                </div>) : (<div style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                flex: 1,
                color: '#999'
            }}>
                  <div style={{ fontSize: '16px', color: '#bfbfbf' }}>{t("正在加载内容...")}</div>
                </div>)}

            </Content>
          </Layout>
        </div>
      </div>
      {catalogModalOpen && (<CatalogModal open={catalogModalOpen} onCancel={() => setCatalogModalOpen(false)} onSave={handleCatalogSave} onRegenerate={handleCatalogRegenerate} existingTreeData={treeData} existingReferenceId={selectedReferenceId} documentName={documentName} onDocumentNameChange={setDocumentName} documentId={id}/>)}

      <ReferenceModal open={referenceModalOpen} onCancel={() => setReferenceModalOpen(false)} onOk={handleReferenceSave} treeData={treeData} docId={id}/>

      <Modal title={t("开始创作内容")} open={chapterModalOpen} onOk={handleBatchGenerate} onCancel={() => setChapterModalOpen(false)} okText={t("确认")} cancelText={t("取消")} width={640} centered destroyOnHidden maskClosable={false}>
        <div style={{ padding: '8px 0 20px 0' }}>
          <div style={{
            background: '#f9f9f9',
            padding: '16px',
            borderRadius: '8px',
            marginBottom: '24px',
            border: '1px solid #f0f0f0'
        }}>
            <div style={{
            marginBottom: 12,
            fontSize: '16px',
            fontWeight: 600,
            color: '#262626'
        }}>{t("选择目标章节")}</div>
            <Select mode="multiple" style={{ width: '100%' }} placeholder={t("请选择一个或多个章节")} value={selectedChapterKeys} onChange={(values) => setSelectedChapterKeys(values || [])} options={getFlatSelectOptions(treeData)} size="large" allowClear listHeight={400} tagRender={(props) => {
            const { label, closable, onClose } = props;
            const onPreventMouseDown = (event: React.MouseEvent<HTMLSpanElement>) => {
                event.preventDefault();
                event.stopPropagation();
            };
            const tagTitle = typeof label === 'string' || typeof label === 'number' ? String(label) : undefined;
            return (<span onMouseDown={onPreventMouseDown} style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    maxWidth: 260,
                    background: 'var(--color-surface-tint, #e6f7ff)',
                    color: 'var(--color-body, #1677ff)',
                    border: '1px solid var(--color-card-border, #91d5ff)',
                    borderRadius: '4px',
                    padding: '0 8px',
                    marginRight: '4px',
                    marginBottom: '4px',
                    fontSize: '14px',
                    lineHeight: '22px',
                    gap: 6
                }} title={tagTitle}>
                    <span style={{
                    flex: '1 1 auto',
                    minWidth: 0,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap'
                }}>
                      {label}
                    </span>
                    {closable && (<span onClick={onClose} style={{
                        flex: '0 0 16px',
                        width: 16,
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: 'pointer',
                        color: '#1890ff',
                        fontWeight: 'bold'
                    }}>
                        ×
                      </span>)}
                  </span>);
        }}/>
            <div style={{ marginTop: 8, fontSize: '14px', color: '#8c8c8c' }}>{t("提示：默认已选中当前正在编辑的章节，您可以增加其他章节进行批量生成。")}</div>
          </div>

          <div>
            <div style={{
            marginBottom: 12,
            fontSize: '16px',
            fontWeight: 600,
            color: '#262626'
        }}>{t("创作要求（可选）")}</div>
            <style>{`
              .custom-textarea.ant-input-textarea-show-count::after {
                display: none !important;
              }
              .custom-textarea .ant-input-data-count {
                position: absolute;
                bottom: 12px;
                right: 24px;
                transform: none;
                white-space: nowrap;
                line-height: 1;
                margin-bottom: 0;
                background: transparent;
                color: var(--color-secondary, #8c8c8c);
                padding: 0 4px;
                pointer-events: none;
                z-index: 2;
              }
              .custom-textarea textarea {
                padding-bottom: 24px !important;
              }
            `}</style>
            <Input.TextArea rows={5} placeholder={t("例如：请用更专业的口吻编写、增加实际案例、调整段落结构等...")} value={instruction} onChange={e => setInstruction(e.target.value)} maxLength={5000} showCount style={{
            borderRadius: '8px',
            padding: '12px',
            resize: 'vertical'
        }} className="custom-textarea"/>
          </div>
        </div>
      </Modal>
    </>);
};
export default DocumentEdit;

import DOMPurify from 'dompurify';
import { t, useLanguage } from '@/local/i18n';
import React, { useEffect, useState, useRef, useCallback } from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import { BubbleMenu } from '@tiptap/react/menus';
import { Extension } from '@tiptap/core';
import { TextSelection } from '@tiptap/pm/state';
import { StarterKit } from '@tiptap/starter-kit';
import { TextAlign } from '@tiptap/extension-text-align';
import { TextStyle } from '@tiptap/extension-text-style';
import { Color } from '@tiptap/extension-color';
import { Highlight } from '@tiptap/extension-highlight';
import { Image } from '@tiptap/extension-image';
import { Table } from '@tiptap/extension-table';
import { TableRow } from '@tiptap/extension-table-row';
import { TableCell } from '@tiptap/extension-table-cell';
import { TableHeader } from '@tiptap/extension-table-header';
import { Placeholder } from '@tiptap/extension-placeholder';
import { CharacterCount } from '@tiptap/extension-character-count';
import { CodeBlockLowlight } from '@tiptap/extension-code-block-lowlight';
import { common, createLowlight } from 'lowlight';
import { App, Button, Tooltip, Divider, Space, Popover, Input, Upload, Dropdown } from 'antd';
import { BoldOutlined, ItalicOutlined, UnderlineOutlined, StrikethroughOutlined, AlignCenterOutlined, AlignLeftOutlined, AlignRightOutlined, UnorderedListOutlined, OrderedListOutlined, UndoOutlined, RedoOutlined, FontColorsOutlined, BgColorsOutlined, TableOutlined, PictureOutlined, CodeOutlined, CommentOutlined, MinusOutlined, ClearOutlined, LoadingOutlined, CloseOutlined, CopyOutlined, CheckOutlined, ReloadOutlined, FullscreenOutlined, FullscreenExitOutlined, MoreOutlined, MenuUnfoldOutlined, BorderBottomOutlined, BorderTopOutlined, BorderLeftOutlined, BorderRightOutlined, InsertRowAboveOutlined, InsertRowBelowOutlined, InsertRowRightOutlined, InsertRowLeftOutlined, DeleteRowOutlined, DeleteColumnOutlined, MergeCellsOutlined, SplitCellsOutlined, DeleteOutlined } from '@ant-design/icons';
import { aiAssistant } from '@/api/document';
import { renderMarkdownToHtml } from '@/utils/mermaid';
import './styles.less';
interface RichTextEditorProps {
    value?: string;
    onChange?: (html: string) => void;
    placeholder?: string;
    disabled?: boolean;
    readOnly?: boolean;
    lockInteraction?: boolean;
    height?: string | number;
    docId?: string | number;
    chapterId?: string | number;
    onWordCountChange?: (stats: {
        words: number;
        characters: number;
        charactersNoSpace: number;
        paragraphs: number;
    }) => void;
}
const tabItems = [
    { key: 'rewrite', label: t("重写") },
    { key: 'expand', label: t("扩写") },
    { key: 'summarize', label: t("缩写") },
    { key: 'translate', label: t("翻译") },
    { key: 'explain', label: t("解释") },
];
const colors = ['#000000', '#262626', '#595959', '#8c8c8c', '#bfbfbf', '#f0f0f0', '#ffffff', '#f5222d', '#fa541c', '#fa8c16', '#fadb14', '#52c41a', '#13c2c2', '#1890ff', '#2f54eb', '#722ed1'];
const lowlight = createLowlight(common);
const countWords = (text: string) => {
    const cjkRegex = /[一-龥　-〿＀-￯]/g;
    const cjkCount = (text.match(cjkRegex) || []).length;
    const nonCjkText = text.replace(cjkRegex, ' ');
    const wordRegex = /[a-zA-Z0-9_À-ÿ]+/g;
    const wordCount = (nonCjkText.match(wordRegex) || []).length;
    const symbolText = nonCjkText.replace(wordRegex, '');
    const symbolCount = (symbolText.match(/[^\s]/g) || []).length;
    return cjkCount + wordCount + symbolCount;
};
const CustomImage = Image.extend({
    addAttributes() {
        return {
            ...this.parent?.(),
            textAlign: {
                default: 'left',
                parseHTML: element => {
                    const style = element.getAttribute('style') || '';
                    const match = style.match(/text-align:\s*([a-z]+)/);
                    return match ? match[1] : (element.style.textAlign || 'left');
                },
                renderHTML: attributes => {
                    if (!attributes.textAlign || attributes.textAlign === 'left') {
                        return {};
                    }
                    return {
                        style: `text-align: ${attributes.textAlign}`,
                    };
                },
            },
            isMermaid: {
                default: false,
                parseHTML: element => element.getAttribute('data-mermaid') === 'true',
                renderHTML: attributes => {
                    if (!attributes.isMermaid) {
                        return {};
                    }
                    return {
                        'data-mermaid': 'true',
                    };
                },
            },
            mermaidSource: {
                default: null,
                parseHTML: element => element.getAttribute('data-mermaid-source'),
                renderHTML: attributes => {
                    if (!attributes.mermaidSource) {
                        return {};
                    }
                    return {
                        'data-mermaid-source': attributes.mermaidSource,
                    };
                },
            },
        };
    },
});
const Indent = Extension.create({
    name: 'indent',
    addGlobalAttributes() {
        return [
            {
                types: ['paragraph', 'heading'],
                attributes: {
                    indent: {
                        default: null,
                        parseHTML: element => {
                            const hasDataIndent = element.hasAttribute('data-indent');
                            const style = element.getAttribute('style') || '';
                            const hasStyleIndent = /text-indent:\s*2em/.test(style) || element.style.textIndent === '2em';
                            return hasDataIndent || hasStyleIndent || null;
                        },
                        renderHTML: attributes => {
                            if (!attributes.indent) {
                                return {};
                            }
                            return {
                                'data-indent': 'true',
                                class: 'indent-2em',
                            };
                        },
                    },
                },
            },
        ];
    },
    addCommands() {
        return {
            toggleIndent: () => ({ chain, state }: {
                chain: any;
                state: any;
            }) => {
                const { selection } = state;
                let hasIndent = false;
                state.doc.nodesBetween(selection.from, selection.to, (node: any) => {
                    if (['paragraph', 'heading'].includes(node.type.name)) {
                        if (node.attrs.indent) {
                            hasIndent = true;
                        }
                    }
                });
                const nextIndent = hasIndent ? null : true;
                return chain()
                    .focus()
                    .updateAttributes('paragraph', { indent: nextIndent })
                    .updateAttributes('heading', { indent: nextIndent })
                    .run();
            },
        } as any;
    },
});
const TableSelector: React.FC<{
    onSelect: (rows: number, cols: number) => void;
}> = ({ onSelect }) => {
    useLanguage();
    const [hovered, setHovered] = useState({ rows: 0, cols: 0 });
    return (<div style={{ padding: '0 4px' }}>
      <div style={{ marginBottom: '8px', textAlign: 'center', color: '#666', fontSize: '12px' }}>
        {hovered.rows > 0 ? `${hovered.rows} x ${hovered.cols}` : t("选择表格大小")}
      </div>
      <div onMouseLeave={() => setHovered({ rows: 0, cols: 0 })} style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(10, 1fr)',
            gap: '2px'
        }}>
        {Array.from({ length: 100 }).map((_, i) => {
            const row = Math.floor(i / 10) + 1;
            const col = (i % 10) + 1;
            const isSelected = row <= hovered.rows && col <= hovered.cols;
            return (<div key={i} onMouseEnter={() => setHovered({ rows: row, cols: col })} onClick={() => onSelect(row, col)} style={{
                    width: '16px',
                    height: '16px',
                    border: `1px solid ${isSelected ? '#1890ff' : '#d9d9d9'}`,
                    backgroundColor: isSelected ? '#e6f7ff' : '#fff',
                    cursor: 'pointer',
                    borderRadius: '2px'
                }}/>);
        })}
      </div>
    </div>);
};
const RichTextEditor: React.FC<RichTextEditorProps> = ({ value = '', onChange, placeholder = t("请输入内容..."), disabled = false, readOnly = false, lockInteraction = false, height = '100%', docId, chapterId, onWordCountChange, }) => {
    useLanguage();
    const { message } = App.useApp();
    const [contextMenuVisible, setContextMenuVisible] = useState(false);
    const [selectedText, setSelectedText] = useState('');
    const [activeTab, setActiveTab] = useState('rewrite');
    const [aiInstruction, setAiInstruction] = useState('');
    const [isAiGenerating, setIsAiGenerating] = useState(false);
    const [generatedContent, setGeneratedContent] = useState('');
    const [generatedContentHtml, setGeneratedContentHtml] = useState('');
    const [isGenerated, setIsGenerated] = useState(false);
    const [isFullscreen, setIsFullscreen] = useState(false);
    const [tableContextMenuVisible, setTableContextMenuVisible] = useState(false);
    const [menuPosition, setMenuPosition] = useState({ x: 0, y: 0 });
    const [selectionUpdate, setSelectionUpdate] = useState(0);
    const [hideBubbleMenu, setHideBubbleMenu] = useState(false);
    const [tableSelectorVisible, setTableSelectorVisible] = useState(false);
    const editorContainerRef = useRef<HTMLDivElement>(null);
    useEffect(() => {
        const parseContent = async () => {
            if (!generatedContent) {
                setGeneratedContentHtml('');
                return;
            }
            try {
                setGeneratedContentHtml(await renderMarkdownToHtml(generatedContent));
            }
            catch (e) {
                setGeneratedContentHtml(generatedContent);
            }
        };
        parseContent();
    }, [generatedContent]);
    const editor = useEditor({
        extensions: [
            StarterKit.configure({
                heading: {
                    levels: [1, 2, 3],
                },
                codeBlock: false,
            }),
            CodeBlockLowlight.configure({
                lowlight,
            }),
            TextAlign.configure({
                types: ['heading', 'paragraph', 'image'],
            }),
            TextStyle,
            Color,
            Highlight.configure({ multicolor: true }),
            CustomImage.configure({
                allowBase64: true,
            }),
            Table.configure({
                resizable: false,
            }),
            TableRow,
            TableHeader,
            TableCell,
            Placeholder.configure({
                placeholder,
            }),
            Indent,
            CharacterCount,
        ],
        content: value,
        editable: !disabled && !readOnly && !lockInteraction,
        onUpdate: ({ editor }) => {
            const html = editor.getHTML();
            onChange?.(html);
            setSelectionUpdate(prev => prev + 1);
            if (onWordCountChange) {
                onWordCountChange({
                    words: countWords(editor.getText()),
                    characters: editor.storage.characterCount.characters(),
                    charactersNoSpace: editor.getText().replace(/\s/g, '').length,
                    paragraphs: editor.state.doc.childCount
                });
            }
        },
        onSelectionUpdate: () => {
            setSelectionUpdate(prev => prev + 1);
            setHideBubbleMenu(false);
        },
    });
    useEffect(() => {
        if (!editor)
            return;
        const html = value || '<p></p>';
        const currentHtml = editor.getHTML();
        if (html !== currentHtml) {
            editor.commands.setContent(html, { emitUpdate: false });
        }
    }, [value, editor]);
    useEffect(() => {
        if (editor) {
            editor.setEditable(!disabled && !readOnly && !lockInteraction);
        }
    }, [disabled, readOnly, lockInteraction, editor]);
    useEffect(() => {
        if (editor && onWordCountChange) {
            onWordCountChange({
                words: countWords(editor.getText()),
                characters: editor.storage.characterCount.characters(),
                charactersNoSpace: editor.getText().replace(/\s/g, '').length,
                paragraphs: editor.state.doc.childCount
            });
        }
    }, [editor, onWordCountChange]);
    const handleAiAction = async () => {
        if (!selectedText || !docId)
            return;
        const typeMap: Record<string, number> = {
            rewrite: 1,
            expand: 2,
            summarize: 3,
            translate: 4,
            explain: 5
        };
        const actionMap: Record<string, string> = {
            rewrite: t("重写"),
            expand: t("扩写"),
            summarize: t("缩写"),
            translate: t("翻译"),
            explain: t("解释")
        };
        const actionName = actionMap[activeTab] || t("处理");
        const type = typeMap[activeTab] || 1;
        const runAiAction = async () => {
            let isFirstChunk = true;
            let fullContent = '';
            await aiAssistant({
                doc_id: docId,
                chapter_id: chapterId,
                requirement_type: type,
                selected_content: selectedText,
                instruction: aiInstruction
            }, (chunk) => {
                if (isFirstChunk) {
                    message.destroy('aiAction');
                    isFirstChunk = false;
                }
                if (chunk.startsWith('Error:')) {
                    throw new Error(chunk.replace('Error:', '').trim());
                }
                fullContent += chunk;
                let displayContent = fullContent.replace(/<think>[\s\S]*?<\/think>/g, '');
                displayContent = displayContent.replace(/<think>[\s\S]*/g, '');
                displayContent = displayContent.trimStart();
                setGeneratedContent(displayContent);
            });
            let finalContent = fullContent.replace(/<think>[\s\S]*?<\/think>/g, '');
            finalContent = finalContent.trimStart();
            setGeneratedContent(finalContent);
            setIsGenerated(true);
            message.success({ content: `${actionName}${t("完成")}`, key: 'aiAction' });
        };
        try {
            setIsAiGenerating(true);
            setIsGenerated(false);
            setGeneratedContent('');
            message.loading({ content: `${t("处理中")} ${actionName}...`, key: 'aiAction' });
            await runAiAction();
        }
        catch (error: any) {
            message.error({ content: error.message || `${actionName} ${t("失败")}...`, key: 'aiAction' });
        }
        finally {
            setIsAiGenerating(false);
        }
    };
    const handleInsert = async () => {
        if (!editor || !generatedContent)
            return;
        try {
            let htmlContent = await renderMarkdownToHtml(generatedContent);
            if (typeof htmlContent === 'string') {
                htmlContent = htmlContent.trim();
                if (htmlContent.startsWith('<p>') && htmlContent.endsWith('</p>') && htmlContent.indexOf('<p>', 3) === -1) {
                    htmlContent = htmlContent.slice(3, -4);
                }
            }
            editor.chain().focus().insertContent(htmlContent).run();
            handleCloseMenu();
        }
        catch (error) {
            editor.chain().focus().insertContent(generatedContent).run();
            handleCloseMenu();
        }
    };
    const handleCopy = () => {
        if (!generatedContent)
            return;
        const fallbackCopyText = (text: string) => {
            const textarea = document.createElement('textarea');
            textarea.value = text;
            textarea.setAttribute('readonly', 'readonly');
            textarea.style.position = 'fixed';
            textarea.style.top = '-9999px';
            textarea.style.left = '-9999px';
            textarea.style.opacity = '0';
            document.body.appendChild(textarea);
            textarea.focus();
            textarea.select();
            let copied = false;
            try {
                copied = document.execCommand('copy');
            }
            catch (error) {
                copied = false;
            }
            finally {
                document.body.removeChild(textarea);
            }
            return copied;
        };
        const copyText = async (text: string) => {
            if (navigator.clipboard && window.isSecureContext) {
                await navigator.clipboard.writeText(text);
                return true;
            }
            return fallbackCopyText(text);
        };
        copyText(generatedContent)
            .then((copied) => {
            if (copied) {
                message.success(t("已复制到剪贴板"));
            }
            else {
                message.error(t("复制失败，请手动复制"));
            }
        })
            .catch(() => {
            const copied = fallbackCopyText(generatedContent);
            if (copied) {
                message.success(t("已复制到剪贴板"));
            }
            else {
                message.error(t("复制失败，请手动复制"));
            }
        });
    };
    const handleCloseMenu = useCallback(() => {
        setContextMenuVisible(false);
        setGeneratedContent('');
        setIsGenerated(false);
        setAiInstruction('');
    }, []);
    useEffect(() => {
        const handleScroll = () => {
            if (!hideBubbleMenu) {
                setHideBubbleMenu(true);
            }
        };
        window.addEventListener('scroll', handleScroll, true);
        return () => {
            window.removeEventListener('scroll', handleScroll, true);
        };
    }, [hideBubbleMenu]);
    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            const tableMenu = document.getElementById('table-context-menu');
            if (tableMenu && !tableMenu.contains(event.target as Node)) {
                setTableContextMenuVisible(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
        };
    }, [handleCloseMenu]);
    const shouldShowBubbleMenu = useCallback(({ editor: currentEditor, state }: { editor: NonNullable<typeof editor>; state: NonNullable<typeof editor>['state'] }) => {
        const selection = state.selection;
        return !disabled && !readOnly && !lockInteraction && !contextMenuVisible && !hideBubbleMenu
            && currentEditor.isEditable && currentEditor.isFocused
            && selection instanceof TextSelection && !selection.empty
            && !currentEditor.isActive('table') && !currentEditor.isActive('image')
            && !!state.doc.textBetween(selection.from, selection.to, ' ').trim();
    }, [disabled, readOnly, lockInteraction, contextMenuVisible, hideBubbleMenu]);
    const getBubbleMenuRect = useCallback(() => {
        if (!editor)
            return null;
        const { view, state } = editor;
        const { from } = state.selection;
        const startCoords = view.coordsAtPos(from);
        return {
            getBoundingClientRect: () => new DOMRect(startCoords.left, startCoords.top, 0, startCoords.bottom - startCoords.top),
            contextElement: view.dom,
        };
    }, [editor]);
    const selectionRect = editor && !editor.state.selection.empty ? getBubbleMenuRect()?.getBoundingClientRect() : null;
    const editorRoot = editor?.view.dom.closest('.rich-text-editor-container');
    const toolbarBottom = editorRoot?.querySelector('.editor-toolbar')?.getBoundingClientRect().bottom ?? 0;
    const contentTop = editorRoot?.querySelector('.editor-content-wrapper')?.getBoundingClientRect().top ?? 0;
    const bubblePlacement = selectionRect && selectionRect.top < Math.max(toolbarBottom, contentTop, 0) + 48
        ? 'bottom'
        : 'top';
    const handleAiBubbleClick = (key: string) => {
        const text = editor?.state.doc.textBetween(editor.state.selection.from, editor.state.selection.to, ' ').trim();
        if (text) {
            setSelectedText(text);
            setActiveTab(key);
            setContextMenuVisible(true);
            setTableContextMenuVisible(false);
        }
    };
    const handleContextMenu = (e: React.MouseEvent) => {
        e.preventDefault();
        if (editor?.isActive('table')) {
            let x = e.clientX;
            let y = e.clientY;
            const menuWidth = 180;
            const menuHeight = 520;
            if (x + menuWidth > window.innerWidth) {
                x = window.innerWidth - menuWidth - 10;
            }
            if (y + menuHeight > window.innerHeight) {
                y = window.innerHeight - menuHeight - 10;
            }
            x = Math.max(10, x);
            y = Math.max(10, y);
            setMenuPosition({ x, y });
            setTableContextMenuVisible(true);
            setContextMenuVisible(false);
        }
    };
    const containerHeight = typeof height === 'number' ? `${height}px` : height;
    if (!editor) {
        return null;
    }
    return (<>
      <div ref={editorContainerRef} onContextMenu={handleContextMenu} className={`rich-text-editor-container ${isFullscreen ? 'fullscreen' : ''}`} style={{
            border: '1px solid #d9d9d9',
            borderRadius: isFullscreen ? '0' : '6px',
            height: isFullscreen ? '100vh' : containerHeight,
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            position: isFullscreen ? 'fixed' : 'relative',
            top: isFullscreen ? 0 : 'auto',
            left: isFullscreen ? 0 : 'auto',
            width: isFullscreen ? '100vw' : '100%',
            zIndex: isFullscreen ? 1000 : 1,
            backgroundColor: '#fff'
        }}>
        {!lockInteraction && (<>
            {!readOnly && (<div className="editor-toolbar">
                <Space size={4} wrap>
                  <Tooltip arrow={false} color="white" styles={{ body: { color: 'rgba(0, 0, 0, 0.88)', lineHeight: 1.5 } }} title={t("撤销")}>
                    <Button type="text" size="small" icon={<UndoOutlined />} onClick={() => editor.chain().focus().undo().run()} disabled={!editor.can().undo()}/>
                  </Tooltip>
                  <Tooltip arrow={false} color="white" styles={{ body: { color: 'rgba(0, 0, 0, 0.88)', lineHeight: 1.5 } }} title={t("重做")}>
                    <Button type="text" size="small" icon={<RedoOutlined />} onClick={() => editor.chain().focus().redo().run()} disabled={!editor.can().redo()}/>
                  </Tooltip>

                  <Divider type="vertical"/>

                  <Tooltip arrow={false} color="white" styles={{ body: { color: 'rgba(0, 0, 0, 0.88)', lineHeight: 1.5 } }} title={t("加粗")}>
                    <Button type={editor.isActive('bold') ? 'primary' : 'text'} size="small" icon={<BoldOutlined />} onClick={() => editor.chain().focus().toggleBold().run()}/>
                  </Tooltip>
                  <Tooltip arrow={false} color="white" styles={{ body: { color: 'rgba(0, 0, 0, 0.88)', lineHeight: 1.5 } }} title={t("斜体")}>
                    <Button type={editor.isActive('italic') ? 'primary' : 'text'} size="small" icon={<ItalicOutlined />} onClick={() => editor.chain().focus().toggleItalic().run()}/>
                  </Tooltip>
                  <Tooltip arrow={false} color="white" styles={{ body: { color: 'rgba(0, 0, 0, 0.88)', lineHeight: 1.5 } }} title={t("下划线")}>
                    <Button type={editor.isActive('underline') ? 'primary' : 'text'} size="small" icon={<UnderlineOutlined />} onClick={() => editor.chain().focus().toggleUnderline().run()}/>
                  </Tooltip>
                  <Tooltip arrow={false} color="white" styles={{ body: { color: 'rgba(0, 0, 0, 0.88)', lineHeight: 1.5 } }} title={t("删除线")}>
                    <Button type={editor.isActive('strike') ? 'primary' : 'text'} size="small" icon={<StrikethroughOutlined />} onClick={() => editor.chain().focus().toggleStrike().run()}/>
                  </Tooltip>

                  <Popover content={<div style={{ width: 150, display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                        {colors.map(color => (<div key={color} onClick={() => editor.chain().focus().setColor(color).run()} style={{
                            width: 20,
                            height: 20,
                            background: color,
                            cursor: 'pointer',
                            border: editor.isActive('textStyle', { color }) ? '2px solid #1890ff' : '1px solid #ddd',
                            borderRadius: '2px'
                        }}/>))}
                        <Button size="small" block onClick={() => editor.chain().focus().unsetColor().run()}>{t("清除颜色")}</Button>
                      </div>} trigger="click">
                    <Tooltip arrow={false} color="white" styles={{ body: { color: 'rgba(0, 0, 0, 0.88)', lineHeight: 1.5 } }} title={t("文字颜色")}>
                      <Button type={editor.getAttributes('textStyle').color ? 'primary' : 'text'} size="small" icon={<FontColorsOutlined />}/>
                    </Tooltip>
                  </Popover>

                  <Popover content={<div style={{ width: 150, display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                        {colors.map(color => (<div key={color} onClick={() => editor.chain().focus().toggleHighlight({ color }).run()} style={{
                            width: 20,
                            height: 20,
                            background: color,
                            cursor: 'pointer',
                            border: editor.isActive('highlight', { color }) ? '2px solid #1890ff' : '1px solid #ddd',
                            borderRadius: '2px'
                        }}/>))}
                        <Button size="small" block onClick={() => editor.chain().focus().unsetHighlight().run()}>{t("清除背景色")}</Button>
                      </div>} trigger="click">
                    <Tooltip arrow={false} color="white" styles={{ body: { color: 'rgba(0, 0, 0, 0.88)', lineHeight: 1.5 } }} title={t("背景颜色")}>
                      <Button type={editor.isActive('highlight') ? 'primary' : 'text'} size="small" icon={<BgColorsOutlined />}/>
                    </Tooltip>
                  </Popover>

                  <Divider type="vertical"/>

                  <Tooltip arrow={false} color="white" styles={{ body: { color: 'rgba(0, 0, 0, 0.88)', lineHeight: 1.5 } }} title={t("居左")}>
                    <Button type={editor.isActive({ textAlign: 'left' }) ? 'primary' : 'text'} size="small" icon={<AlignLeftOutlined />} onClick={() => editor.chain().focus().setTextAlign('left').run()}/>
                  </Tooltip>
                  <Tooltip arrow={false} color="white" styles={{ body: { color: 'rgba(0, 0, 0, 0.88)', lineHeight: 1.5 } }} title={t("居中")}>
                    <Button type={editor.isActive({ textAlign: 'center' }) ? 'primary' : 'text'} size="small" icon={<AlignCenterOutlined />} onClick={() => editor.chain().focus().setTextAlign('center').run()}/>
                  </Tooltip>
                  <Tooltip arrow={false} color="white" styles={{ body: { color: 'rgba(0, 0, 0, 0.88)', lineHeight: 1.5 } }} title={t("居右")}>
                    <Button type={editor.isActive({ textAlign: 'right' }) ? 'primary' : 'text'} size="small" icon={<AlignRightOutlined />} onClick={() => editor.chain().focus().setTextAlign('right').run()}/>
                  </Tooltip>

                  <Tooltip arrow={false} color="white" styles={{ body: { color: 'rgba(0, 0, 0, 0.88)', lineHeight: 1.5 } }} title={t("段前缩进")}>
                    <Button type={editor.isActive({ indent: true }) || editor.getAttributes('paragraph').indent || editor.getAttributes('heading').indent ? 'primary' : 'text'} size="small" icon={<MenuUnfoldOutlined />} onClick={() => (editor.commands as any).toggleIndent()}/>
                  </Tooltip>

                  <Divider type="vertical"/>

                  <Tooltip arrow={false} color="white" styles={{ body: { color: 'rgba(0, 0, 0, 0.88)', lineHeight: 1.5 } }} title={t("无序列表")}>
                    <Button type={editor.isActive('bulletList') ? 'primary' : 'text'} size="small" icon={<UnorderedListOutlined />} onClick={() => editor.chain().focus().toggleBulletList().run()}/>
                  </Tooltip>
                  <Tooltip arrow={false} color="white" styles={{ body: { color: 'rgba(0, 0, 0, 0.88)', lineHeight: 1.5 } }} title={t("有序列表")}>
                    <Button type={editor.isActive('orderedList') ? 'primary' : 'text'} size="small" icon={<OrderedListOutlined />} onClick={() => editor.chain().focus().toggleOrderedList().run()}/>
                  </Tooltip>

                  <Divider type="vertical"/>

                  <Tooltip arrow={false} color="white" styles={{ body: { color: 'rgba(0, 0, 0, 0.88)', lineHeight: 1.5 } }} title={t("引用")}>
                    <Button type={editor.isActive('blockquote') ? 'primary' : 'text'} size="small" icon={<CommentOutlined />} onClick={() => editor.chain().focus().toggleBlockquote().run()}/>
                  </Tooltip>
                  <Tooltip arrow={false} color="white" styles={{ body: { color: 'rgba(0, 0, 0, 0.88)', lineHeight: 1.5 } }} title={t("代码块")}>
                    <Button type={editor.isActive('codeBlock') ? 'primary' : 'text'} size="small" icon={<CodeOutlined />} onClick={() => editor.chain().focus().toggleCodeBlock().run()}/>
                  </Tooltip>
                  <Tooltip arrow={false} color="white" styles={{ body: { color: 'rgba(0, 0, 0, 0.88)', lineHeight: 1.5 } }} title={t("分割线")}>
                    <Button type="text" size="small" icon={<MinusOutlined />} onClick={() => editor.chain().focus().setHorizontalRule().run()}/>
                  </Tooltip>

                  <Divider type="vertical"/>

                  <Popover content={<TableSelector onSelect={(rows, cols) => {
                        editor.chain().focus().insertTable({ rows, cols, withHeaderRow: true }).run();
                        setTableSelectorVisible(false);
                    }}/>} trigger="click" open={tableSelectorVisible} onOpenChange={setTableSelectorVisible}>
                    <Tooltip arrow={false} color="white" styles={{ body: { color: 'rgba(0, 0, 0, 0.88)', lineHeight: 1.5 } }} title={t("插入表格")}>
                      <Button type="text" size="small" icon={<TableOutlined />}/>
                    </Tooltip>
                  </Popover>

                  <Tooltip arrow={false} color="white" styles={{ body: { color: 'rgba(0, 0, 0, 0.88)', lineHeight: 1.5 } }} title={t("插入图片")}>
                    <Upload accept="image/*" showUploadList={false} beforeUpload={(file) => {
                    const reader = new FileReader();
                    reader.onload = (e) => {
                        const base64 = e.target?.result as string;
                        if (base64) {
                            editor.chain().focus().setImage({ src: base64 }).run();
                        }
                    };
                    reader.onerror = () => message.error(t("图片读取失败，请重试"));
                    reader.readAsDataURL(file);
                    return false;
                }}>
                      <Button type="text" size="small" icon={<PictureOutlined />}/>
                    </Upload>
                  </Tooltip>

                  <Tooltip arrow={false} color="white" styles={{ body: { color: 'rgba(0, 0, 0, 0.88)', lineHeight: 1.5 } }} title={t("清除格式")}>
                    <Button type="text" size="small" icon={<ClearOutlined />} onClick={() => editor.chain().focus().unsetAllMarks().clearNodes().run()}/>
                  </Tooltip>

                  <Divider type="vertical"/>

                  <Tooltip arrow={false} color="white" styles={{ body: { color: 'rgba(0, 0, 0, 0.88)', lineHeight: 1.5 } }} title={isFullscreen ? t("退出全屏") : t("全屏")}>
                    <Button type="text" size="small" icon={isFullscreen ? <FullscreenExitOutlined /> : <FullscreenOutlined />} onClick={() => setIsFullscreen(!isFullscreen)}/>
                  </Tooltip>
                </Space>
              </div>)}

            <div className="editor-content-wrapper" style={{ flex: 1, overflowY: 'auto', padding: isFullscreen ? '20px 10%' : '12px 16px' }}>
              <EditorContent editor={editor}/>
            </div>
          </>)}
        {lockInteraction && (<div className="editor-content-view" style={{
                height: containerHeight,
                overflowY: 'auto',
                flex: 1,
                padding: '16px 20px',
                cursor: 'wait',
                fontSize: '14px',
                lineHeight: '1.5',
                color: '#333',
                backgroundColor: '#fff'
            }}>
            <div className="view-content" style={{
                maxWidth: '800px',
                margin: '0 auto',
                wordBreak: 'break-word'
            }} dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(value || '<p><br></p>') }}/>
          </div>)}
      </div>

      {editor && (<BubbleMenu editor={editor} className="editor-bubble-menu" pluginKey="bubbleMenu" shouldShow={shouldShowBubbleMenu} getReferencedVirtualElement={getBubbleMenuRect} options={{
                placement: bubblePlacement,
                offset: 10,
                flip: true,
                shift: {
                    padding: 10,
                },
            }}>
          <div className="bubble-menu-content">
            {tabItems.map(item => (<Button key={item.key} type="text" size="small" onClick={() => handleAiBubbleClick(item.key)}>
                {item.label}
              </Button>))}
          </div>
        </BubbleMenu>)}

      {tableContextMenuVisible && (<div id="table-context-menu" style={{
                position: 'fixed',
                left: menuPosition.x,
                top: menuPosition.y,
                zIndex: 9999,
                background: '#fff',
                boxShadow: '0 6px 16px 0 rgba(0, 0, 0, 0.08), 0 3px 6px -4px rgba(0, 0, 0, 0.12), 0 9px 28px 8px rgba(0, 0, 0, 0.05)',
                borderRadius: '8px',
                padding: '4px',
                minWidth: '160px',
                maxHeight: 'calc(100vh - 20px)',
                overflowY: 'auto',
                border: '1px solid #f0f0f0',
            }} onClick={(e) => e.stopPropagation()}>
          {[
                {
                    key: 'addRowBefore',
                    label: t("上方插入行"),
                    icon: <InsertRowAboveOutlined />,
                    disabled: editor.isActive('tableHeader'),
                    onClick: () => editor.chain().focus().addRowBefore().run()
                },
                { key: 'addRowAfter', label: t("下方插入行"), icon: <InsertRowBelowOutlined />, onClick: () => editor.chain().focus().addRowAfter().run() },
                { type: 'divider' },
                { key: 'addColumnBefore', label: t("左侧插入列"), icon: <InsertRowLeftOutlined />, onClick: () => editor.chain().focus().addColumnBefore().run() },
                { key: 'addColumnAfter', label: t("右侧插入列"), icon: <InsertRowRightOutlined />, onClick: () => editor.chain().focus().addColumnAfter().run() },
                { type: 'divider' },
                { key: 'deleteRow', label: t("删除行"), icon: <DeleteRowOutlined />, onClick: () => editor.chain().focus().deleteRow().run() },
                { key: 'deleteColumn', label: t("删除列"), icon: <DeleteColumnOutlined />, onClick: () => editor.chain().focus().deleteColumn().run() },
                { type: 'divider' },
                {
                    key: 'mergeCells',
                    label: t("合并单元格"),
                    icon: <MergeCellsOutlined />,
                    disabled: !editor.can().mergeCells(),
                    onClick: () => editor.chain().focus().mergeCells().run()
                },
                {
                    key: 'splitCell',
                    label: t("拆分单元格"),
                    icon: <SplitCellsOutlined />,
                    disabled: !editor.can().splitCell(),
                    onClick: () => editor.chain().focus().splitCell().run()
                },
                { type: 'divider' },
                { key: 'deleteTable', label: t("删除表格"), icon: <DeleteOutlined />, danger: true, onClick: () => editor.chain().focus().deleteTable().run() },
            ].map((item: any, index) => {
                if (item.type === 'divider') {
                    return <div key={`divider-${index}`} style={{ height: '1px', background: '#f0f0f0', margin: '4px 0' }}/>;
                }
                const disabled = item.disabled;
                return (<div key={item.key} onClick={() => {
                        if (disabled)
                            return;
                        item.onClick();
                        setTableContextMenuVisible(false);
                    }} style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px',
                        padding: '8px 12px',
                        cursor: disabled ? 'not-allowed' : 'pointer',
                        fontSize: '14px',
                        color: disabled ? '#bfbfbf' : (item.danger ? '#ff4d4f' : '#262626'),
                        borderRadius: '4px',
                        transition: 'background 0.3s',
                        opacity: disabled ? 0.6 : 1
                    }} onMouseEnter={(e) => {
                        if (!disabled)
                            e.currentTarget.style.background = '#f5f5f5';
                    }} onMouseLeave={(e) => {
                        if (!disabled)
                            e.currentTarget.style.background = 'transparent';
                    }}>
                <span style={{ fontSize: '14px', display: 'flex' }}>{item.icon}</span>
                <span>{item.label}</span>
              </div>);
            })}
        </div>)}

      {contextMenuVisible && (<div id="ai-context-menu" style={{
                position: 'fixed',
                left: '50%',
                top: '50%',
                transform: 'translate(-50%, -50%)',
                zIndex: 9999,
                background: '#fff',
                boxShadow: '0 9px 28px 8px rgba(0, 0, 0, 0.05), 0 6px 16px 0 rgba(0, 0, 0, 0.08), 0 3px 6px -4px rgba(0, 0, 0, 0.12)',
                borderRadius: '8px',
                width: '800px',
                maxHeight: '80vh',
                border: '1px solid #f0f0f0',
                animation: 'centerFadeIn 0.3s ease-out',
                padding: '20px',
                display: 'flex',
                flexDirection: 'column',
                overflowY: 'auto'
            }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', paddingBottom: '12px', borderBottom: '1px solid #f0f0f0' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ fontSize: '16px', fontWeight: 600, color: '#333' }}>
                {tabItems.find(i => i.key === activeTab)?.label}
              </span>
            </div>
            <CloseOutlined onClick={handleCloseMenu} style={{ cursor: 'pointer', color: '#999', fontSize: '16px' }}/>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {selectedText && (<div style={{ padding: '8px 12px', background: '#f5f5f5', borderRadius: '4px', border: '1px solid #f0f0f0', maxHeight: '100px', overflowY: 'auto' }}>
                {/* <div style={{ fontSize: '12px', color: '#999', marginBottom: '4px' }}>选中的文本：</div> */}
                <div style={{ fontSize: '14px', color: '#333', lineHeight: '1.5' }}>{selectedText}</div>
              </div>)}

            <Input.TextArea placeholder={`${t("请输入")} ${tabItems.find(i => i.key === activeTab)?.label}...`} value={aiInstruction} onChange={e => setAiInstruction(e.target.value)} rows={2} autoSize={{ minRows: 2, maxRows: 3 }} disabled={isAiGenerating} style={{ resize: 'none', borderRadius: '4px', fontSize: '14px', padding: '8px 12px', border: '1px solid #d9d9d9' }}/>

            {(generatedContent || isAiGenerating) && (<div style={{
                    marginTop: '8px',
                    padding: '12px',
                    background: '#f9f9f9',
                    borderRadius: '4px',
                    border: '1px solid #f0f0f0',
                    maxHeight: '200px',
                    overflowY: 'auto',
                    fontSize: '14px',
                    lineHeight: '1.5',
                    color: '#333',
                    position: 'relative'
                }}>
                <div dangerouslySetInnerHTML={{
                    __html: DOMPurify.sanitize(generatedContentHtml)
                }} style={{
                    wordBreak: 'break-word'
                }}/>
                {isAiGenerating && <span style={{ marginLeft: '4px', color: '#1890ff' }}><LoadingOutlined /></span>}
              </div>)}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '8px' }}>
              {!isGenerated ? (<>
                  <Button onClick={handleCloseMenu} disabled={isAiGenerating}>{t("取消")}</Button>
                  <Button type="primary" onClick={handleAiAction} loading={isAiGenerating} disabled={isAiGenerating}>{t("确认")}</Button>
                </>) : (<>
                  <Button icon={<ReloadOutlined />} onClick={handleAiAction} loading={isAiGenerating} disabled={isAiGenerating}>{t("重新生成")}</Button>
                  <Button icon={<CopyOutlined />} onClick={handleCopy}>{t("复制")}</Button>
                  <Button type="primary" icon={<CheckOutlined />} onClick={handleInsert}>{t("插入")}</Button>
                </>)}
            </div>
          </div>

          <style dangerouslySetInnerHTML={{
                __html: `
            @keyframes centerFadeIn {
              from { opacity: 0; transform: translate(-50%, -48%); }
              to { opacity: 1; transform: translate(-50%, -50%); }
            }
          `
            }}/>
        </div>)}
    </>);
};
export default RichTextEditor;

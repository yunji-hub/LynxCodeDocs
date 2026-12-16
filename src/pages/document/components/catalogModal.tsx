import { t, useLanguage } from '@/local/i18n';
import React, { useState, useEffect, useRef } from 'react';
import { App, Modal, Tree, Input, Button, Space, Select, Spin } from 'antd';
import { EditOutlined, DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import type { DataNode } from 'antd/es/tree';
import { generateCatalog, getDocumentReferenceList, updateDocumentCatalogStatus } from '@/api/document';
import { DOCUMENT_NAME_MAX_LENGTH, normalizeDocumentName } from '@/constants/document';
export interface TreeNodeData extends DataNode {
    key: string;
    title: string;
    originalTitle?: string;
    isLeaf?: boolean;
    children?: TreeNodeData[];
    content?: string;
}
export const getNodeDepth = (nodes: TreeNodeData[], key: string, depth: number = 1): number => {
    for (const node of nodes) {
        if (node.key === key)
            return depth;
        if (node.children && node.children.length > 0) {
            const found = getNodeDepth(node.children, key, depth + 1);
            if (found > 0)
                return found;
        }
    }
    return -1;
};
export const getMaxDepth = (nodes: TreeNodeData[], depth: number = 1): number => {
    let max = depth;
    for (const node of nodes) {
        if (node.children && node.children.length > 0) {
            max = Math.max(max, getMaxDepth(node.children, depth + 1));
        }
    }
    return max;
};
export const syncLeafFlag = (nodes: TreeNodeData[]): TreeNodeData[] => {
    return nodes.map(node => {
        const hasChildren = node.children && node.children.length > 0;
        const newNode = { ...node, isLeaf: !hasChildren };
        if (hasChildren) {
            newNode.children = syncLeafFlag(node.children!);
        }
        return newNode;
    });
};
export const toChineseNum = (num: number): string => {
    const chineseNums = [t("零"), t("一"), t("二"), t("三"), t("四"), t("五"), t("六"), t("七"), t("八"), t("九")];
    const units = ['', t("十"), t("百")];
    if (num < 10) {
        return chineseNums[num];
    }
    else if (num < 20) {
        return t("十") + (num % 10 !== 0 ? chineseNums[num % 10] : '');
    }
    else if (num < 100) {
        return chineseNums[Math.floor(num / 10)] + t("十") + (num % 10 !== 0 ? chineseNums[num % 10] : '');
    }
    return num.toString();
};
export const stripPrefix = (title: string): string => {
    const l1Match = title.match(/^第[零一二三四五六七八九十]+章\s+(.*)/);
    if (l1Match)
        return l1Match[1];
    const numMatch = title.match(/^[\d\.]+\s+(.*)/);
    if (numMatch)
        return numMatch[1];
    return title;
};
export const applyNumbering = (nodes: TreeNodeData[], level: number = 1, parentPrefix: string = ''): TreeNodeData[] => {
    return nodes.map((node, index) => {
        const originalTitle = node.originalTitle || stripPrefix(node.title);
        let prefix = '';
        let childParentPrefix = '';
        const val = index + 1;
        if (level === 1) {
            prefix = `${t("章节")} ${val}`;
            childParentPrefix = `${val}`;
        }
        else {
            prefix = `${parentPrefix}.${val}`;
            childParentPrefix = prefix;
        }
        const newNode: TreeNodeData = {
            ...node,
            key: String(node.key),
            originalTitle: originalTitle,
            title: `${prefix} ${originalTitle}`
        };
        if (newNode.children && newNode.children.length > 0) {
            newNode.children = applyNumbering(newNode.children, level + 1, childParentPrefix);
        }
        return newNode;
    });
};
interface CatalogModalProps {
    open: boolean;
    onCancel: () => void;
    onSave: (treeData: TreeNodeData[], referenceId?: string) => void;
    onRegenerate: () => void;
    existingTreeData?: TreeNodeData[];
    existingReferenceId?: string;
    documentName?: string;
    onDocumentNameChange?: (name: string) => void;
    documentId?: string | number;
}
const CatalogModal: React.FC<CatalogModalProps> = ({ open, onCancel, onSave, onRegenerate, existingTreeData, existingReferenceId, documentName = '', onDocumentNameChange, documentId }) => {
    useLanguage();
    const { message } = App.useApp();
    const [treeData, setTreeData] = useState<TreeNodeData[]>([]);
    const [expandedKeys, setExpandedKeys] = useState<string[]>([]);
    const [editingKey, setEditingKey] = useState<string>('');
    const [editingTitle, setEditingTitle] = useState<string>('');
    const [selectedReference, setSelectedReference] = useState<string | undefined>(undefined);
    const [historyDocuments, setHistoryDocuments] = useState<any[]>([]);
    const [hasGenerated, setHasGenerated] = useState<boolean>(false);
    const [loading, setLoading] = useState<boolean>(false);
    const [requirement, setRequirement] = useState<string>('');
    const [localDocName, setLocalDocName] = useState<string>('');
    const [isEditingDocName, setIsEditingDocName] = useState<boolean>(false);
    const [editingDocName, setEditingDocName] = useState<string>('');
    const [addingKey, setAddingKey] = useState<string>('');
    const editingContainerRef = useRef<HTMLDivElement>(null);
    useEffect(() => {
        if (open) {
            loadHistoryDocuments();
            setLocalDocName(documentName);
            if (existingTreeData && existingTreeData.length > 0) {
                const numberedTree = applyNumbering(existingTreeData);
                setTreeData(numberedTree);
                setHasGenerated(true);
                const allKeys = numberedTree.map(node => node.key);
                setExpandedKeys(allKeys);
            }
            else {
                setTreeData([]);
                setHasGenerated(false);
                setExpandedKeys([]);
            }
            if (existingReferenceId) {
                setSelectedReference(String(existingReferenceId));
            }
            else if (documentId) {
                import('@/api/document').then(({ getDocumentReference }) => {
                    getDocumentReference(documentId, 0).then(res => {
                        if (res && res.code === 200 && Array.isArray(res.data) && res.data.length > 0) {
                            setSelectedReference(String(res.data[0].reference_doc_id));
                        }
                        else {
                            setSelectedReference(undefined);
                        }
                    }).catch(err => {
                        setSelectedReference(undefined);
                    });
                });
            }
            else {
                setSelectedReference(undefined);
            }
            setRequirement('');
        }
    }, [open, existingTreeData, existingReferenceId, documentName, documentId]);
    const loadHistoryDocuments = async () => {
        const res = await getDocumentReferenceList({ page: 1, pageSize: 100 });
        if (res && res.data && res.data.list) {
            setHistoryDocuments(res.data.list);
        }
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
        return nodes.filter(node => {
            if (node.key === key) {
                return false;
            }
            if (node.children) {
                node.children = deleteNode(node.children, key);
            }
            return true;
        });
    };
    const handleEditNode = (key: string, title: string) => {
        setEditingKey(key);
        setEditingTitle(title);
        setIsEditingDocName(false);
        setEditingDocName('');
    };
    const handleConfirmEdit = () => {
        if (!editingTitle.trim()) {
            message.warning(t("目录名称不能为空"));
            return;
        }
        if (editingTitle.trim().length > 100) {
            message.warning(t("目录名称不能超过100个字符"));
            return;
        }
        const updatedTree = updateNodeTitle(treeData, editingKey, editingTitle);
        const numberedTree = applyNumbering(updatedTree);
        setTreeData(numberedTree);
        if (addingKey === editingKey) {
            message.success(t("创建成功"));
            setAddingKey('');
        }
        else {
            message.success(t("修改成功"));
        }
        setEditingKey('');
        setEditingTitle('');
    };
    const handleCancelEdit = () => {
        if (addingKey && addingKey === editingKey) {
            const updatedTree = syncLeafFlag(deleteNode(treeData, addingKey));
            setTreeData(applyNumbering(updatedTree));
            setAddingKey('');
        }
        setEditingKey('');
        setEditingTitle('');
    };
    const handleDeleteNode = (key: string) => {
        const updatedTree = deleteNode(treeData, key);
        setTreeData(applyNumbering(updatedTree));
        message.success(t("删除成功"));
    };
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
    const handleEditDocName = () => {
        setIsEditingDocName(true);
        setEditingDocName(localDocName);
        setEditingKey('');
        setEditingTitle('');
        setAddingKey('');
    };
    const commitDocNameEdit = (): string | null => {
        const nextName = normalizeDocumentName(editingDocName);
        if (!nextName.trim()) {
            message.warning(t("文档名称不能为空"));
            return null;
        }
        setLocalDocName(nextName);
        setIsEditingDocName(false);
        setEditingDocName('');
        if (onDocumentNameChange) {
            onDocumentNameChange(nextName);
        }
        return nextName;
    };
    const handleConfirmDocNameEdit = () => {
        const nextName = commitDocNameEdit();
        if (!nextName) {
            return;
        }
        message.success(t("修改成功"));
    };
    const handleCancelDocNameEdit = () => {
        setIsEditingDocName(false);
        setEditingDocName('');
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
            originalTitle: '',
            children: [],
            content: ''
        };
        const newTreeData = [...treeData, newNode];
        setTreeData(applyNumbering(newTreeData));
        setAddingKey(newKeyStr);
        setEditingKey(newKeyStr);
        setEditingTitle('');
        setHasGenerated(true);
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
            originalTitle: '',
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
        const newTreeData = addNode(treeData, parentKey);
        setTreeData(applyNumbering(newTreeData));
        if (!expandedKeys.includes(parentKey)) {
            setExpandedKeys([...expandedKeys, parentKey]);
        }
        setAddingKey(newKeyStr);
        setEditingKey(newKeyStr);
        setEditingTitle('');
    };
    const parseMarkdownToTree = (markdown: string): TreeNodeData[] => {
        const lines = markdown.split(/\r?\n/);
        const buildTree = (items: Array<{
            level: number;
            title: string;
            index: number;
        }>): TreeNodeData[] => {
            const root: TreeNodeData[] = [];
            const stack: {
                level: number;
                node: TreeNodeData;
            }[] = [];
            items.forEach(({ level, title, index }) => {
                const node: TreeNodeData = {
                    key: `gen-${index}`,
                    title,
                    originalTitle: title,
                    children: [],
                    isLeaf: true,
                    content: ''
                };
                while (stack.length > 0 && stack[stack.length - 1].level >= level) {
                    stack.pop();
                }
                if (stack.length === 0) {
                    root.push(node);
                }
                else {
                    const parent = stack[stack.length - 1].node;
                    parent.children = parent.children || [];
                    parent.children.push(node);
                    parent.isLeaf = false;
                }
                stack.push({ level, node });
            });
            return root;
        };
        const markdownItems = lines
            .map((line, index) => {
            const normalizedLine = line.replace(/＃/g, '#').replace(/　/g, ' ');
            const match = normalizedLine.match(/^\s*(#{1,6})\s*(.+?)\s*$/);
            if (!match) {
                return null;
            }
            return {
                level: match[1].length,
                title: match[2].trim(),
                index
            };
        })
            .filter(Boolean) as Array<{
            level: number;
            title: string;
            index: number;
        }>;
        if (markdownItems.length > 0) {
            return buildTree(markdownItems);
        }
        const indentItems = lines
            .map((line, index) => {
            const normalizedLine = line.replace(/\t/g, '    ').replace(/　/g, ' ');
            const trimmed = normalizedLine.trim();
            if (!trimmed || trimmed.startsWith('```') || trimmed.startsWith('Error:')) {
                return null;
            }
            const indentMatch = normalizedLine.match(/^\s*/);
            const indent = indentMatch ? indentMatch[0].length : 0;
            const title = trimmed.replace(/^[-*•]\s*/, '');
            const level = Math.floor(indent / 2) + 1;
            return {
                level: Math.max(1, level),
                title,
                index
            };
        })
            .filter(Boolean) as Array<{
            level: number;
            title: string;
            index: number;
        }>;
        return buildTree(indentItems);
    };
    const handleGenerate = async () => {
        if (!localDocName.trim()) {
            message.warning(t("文档名称不能为空"));
            return;
        }
        const previousTreeData = treeData;
        const previousExpandedKeys = expandedKeys;
        const previousHasGenerated = hasGenerated;
        setLoading(true);
        try {
            const paramsToSign = {
                name: normalizeDocumentName(localDocName),
                id: documentId,
                requirement,
                reference_id: selectedReference
            };
            const runGenerateCatalog = async () => {
                let textBuffer = '';
                await generateCatalog(paramsToSign, (chunkValue) => {
                    if (chunkValue.startsWith('Error:')) {
                        throw new Error(chunkValue.replace('Error:', '').trim());
                    }
                    textBuffer += chunkValue;
                    let cleanText = textBuffer.replace(/<think>[\s\S]*?<\/think>/g, '');
                    cleanText = cleanText.replace(/<think>[\s\S]*/g, '');
                    cleanText = cleanText.trimStart();
                    const newTreeData = parseMarkdownToTree(cleanText);
                    if (newTreeData.length > 0) {
                        const numberedTree = applyNumbering(newTreeData);
                        setTreeData(numberedTree);
                        setHasGenerated(true);
                        const allKeys = getAllKeys(numberedTree);
                        setExpandedKeys(allKeys);
                    }
                });
            };
            await runGenerateCatalog();
            message.success(t("目录生成成功！"));
        }
        catch (error: any) {
            setTreeData(previousTreeData);
            setExpandedKeys(previousExpandedKeys);
            setHasGenerated(previousHasGenerated);
            {
                message.error(error.message || t("生成目录失败..."));
            }
        }
        finally {
            setLoading(false);
        }
    };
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
    const handleRegenerate = () => {
        handleGenerate();
    };
    const handleSave = async () => {
        if (!hasGenerated || treeData.length === 0) {
            message.warning(t("请先生成目录！"));
            return;
        }
        const nextDocName = isEditingDocName ? commitDocNameEdit() : normalizeDocumentName(localDocName);
        if (isEditingDocName && !nextDocName) {
            return;
        }
        if (documentId) {
            try {
                await updateDocumentCatalogStatus(documentId, nextDocName || normalizeDocumentName(localDocName));
            }
            catch (e) {
            }
        }
        onSave(treeData, selectedReference);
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
        message.success(t("目录结构已调整"));
    };
    return (<Modal title={t("生成目录")} open={open} onCancel={onCancel} width={900} centered maskClosable={false} footer={<div style={{
                display: 'flex',
                justifyContent: 'flex-end',
                gap: 12
            }}>
          <Button onClick={onCancel}>{t("取消")}</Button>
          {!hasGenerated ? (<Button type="primary" onClick={handleGenerate}>{t("生成目录")}</Button>) : (<>
              <Button onClick={handleRegenerate}>{t("重新生成")}</Button>
              <Button type="primary" onClick={handleSave}>{t("确认")}</Button>
            </>)}
        </div>}>
      <div style={{ padding: '8px 0' }}>
        <div style={{ maxHeight: '500px', overflowY: 'auto', border: '1px solid #d9d9d9', borderRadius: 8, padding: 20, background: '#fafafa', marginBottom: 24 }}>
          <div style={{ marginBottom: 16, paddingBottom: 16, borderBottom: '1px solid #f0f0f0' }}>
            {isEditingDocName ? (<div ref={editingContainerRef} className="flex items-center gap-2">
                <Input value={editingDocName} onChange={(e) => setEditingDocName(normalizeDocumentName(e.target.value))} onPressEnter={handleConfirmDocNameEdit} autoFocus placeholder={t("请输入文档名称")} maxLength={DOCUMENT_NAME_MAX_LENGTH} showCount/>
                <Button size="small" type="link" onClick={handleConfirmDocNameEdit}>{t("确定")}</Button>
                <Button size="small" type="link" onClick={handleCancelDocNameEdit}>{t("取消")}</Button>
              </div>) : (<div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ fontSize: 18, fontWeight: 500, flex: 1 }}>{localDocName || t("未命名文档")}</span>
                <Space size={4}>
                  <Button size="small" type="text" icon={<EditOutlined />} onClick={handleEditDocName}/>
                  <Button size="small" type="text" icon={<PlusOutlined />} onClick={handleAddChapter} style={{ color: '#666' }}/>
                </Space>
              </div>)}
          </div>

          {loading ? (<div style={{ textAlign: 'center', padding: '40px 0' }}>
              <Spin />
              <div style={{ marginTop: 12, color: '#1677ff' }}>{t("目录生成中...")}</div>
            </div>) : hasGenerated && treeData.length > 0 ? (<Tree draggable blockNode expandedKeys={expandedKeys} onExpand={onExpand} onDrop={onDrop} treeData={treeData} className="catalog-tree" allowDrop={({ dropNode, dropPosition }) => {
                return true;
            }} titleRender={(node) => {
                const nodeData = node as TreeNodeData;
                if (editingKey === nodeData.key) {
                    return (<div style={{ display: 'flex', alignItems: 'center', gap: '8px', width: '100%' }} data-editing="chapter">
                      <Input size="small" value={editingTitle} onChange={(e) => setEditingTitle(e.target.value.slice(0, 100))} onPressEnter={() => handleConfirmEdit()} autoFocus style={{ flex: 1 }} placeholder={t("请输入名称")} maxLength={100} showCount/>
                      <Button size="small" type="link" onClick={handleConfirmEdit}>{t("确定")}</Button>
                      <Button size="small" type="link" danger onClick={handleCancelEdit}>{t("取消")}</Button>
                    </div>);
                }
                return (<div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', minWidth: 0, gap: 8 }}>
                    <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }}>
                      {nodeData.title}
                    </span>
                    <Space size="small" onClick={(e) => e.stopPropagation()}>
                      <Button type="text" size="small" icon={<EditOutlined />} onClick={() => handleEditNode(nodeData.key, nodeData.originalTitle || stripPrefix(nodeData.title))}/>
                      <Button type="text" size="small" danger icon={<DeleteOutlined />} onClick={() => handleDeleteNode(nodeData.key)}/>
                      <Button type="text" size="small" icon={<PlusOutlined />} onClick={() => handleAddSubChapter(nodeData.key)} style={{ color: '#666' }}/>
                    </Space>
                  </div>);
            }}/>) : (<div style={{
                textAlign: 'center',
                padding: '40px 0',
                color: '#8c8c8c'
            }}>
              <div style={{ fontSize: 16 }}>{t("点击\"生成\"按钮开始生成文档目录")}</div>
            </div>)}
        </div>

        <div style={{ marginBottom: 24 }}>
          <div style={{
            marginBottom: 12,
            fontSize: 16,
            fontWeight: 500,
            color: '#262626'
        }}>{t("参考文档（可选）")}</div>
          <Select style={{ width: '100%' }} size="large" placeholder={t("选择参考文档")} value={selectedReference} onChange={setSelectedReference} allowClear showSearch optionFilterProp="children">
            {historyDocuments.map(doc => (<Select.Option key={doc.id} value={doc.reference_doc_id || doc.id}>
                {doc.name}
              </Select.Option>))}
          </Select>
        </div>

        <div style={{ marginBottom: 24 }}>
          <div style={{
            marginBottom: 12,
            fontSize: 16,
            fontWeight: 500,
            color: '#262626'
        }}>{t("要求（可选）")}</div>
          <Input.TextArea rows={4} placeholder={t("请输入对目录生成的具体要求，例如：需要包含技术架构、核心流程等")} value={requirement} onChange={(e) => setRequirement(e.target.value)} style={{ borderRadius: 8 }}/>
        </div>
      </div>
    </Modal>);
};
export default CatalogModal;

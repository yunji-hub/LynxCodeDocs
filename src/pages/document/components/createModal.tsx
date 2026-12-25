import { reportGeneratedDocument } from '@/local/telemetry';
import { t, useLanguage } from '@/local/i18n';
import React, { useState, useEffect, useRef } from 'react';
import { App, Modal, Form, Input, Select, Radio, Upload, Button, Divider, Steps, Tree, Space, Spin, Table, Tag } from 'antd';
import { UploadOutlined, EditOutlined, DeleteOutlined, PlusOutlined, DownloadOutlined } from '@ant-design/icons';
import type { UploadFile, UploadProps, TableColumnsType } from 'antd';
import mammoth from 'mammoth';
import { useNavigate } from 'react-router-dom';
import { addDocument, deleteReference, downloadReference, downloadLocalFile, editDocument, generateAllDocument, generateCatalogSteps, getDocumentList, getDocumentReferenceList, getTemplateList, parseDocumentFile, saveReference, uploadReference, updateDocumentCatalogStatus } from '@/api/document';
import { saveChapter } from '@/api/chapter';
import { DOCUMENT_NAME_MAX_LENGTH, normalizeDocumentName } from '@/constants/document';
import { docTemplateListItem } from '@/types/document';
import AddReferenceModal from './addReferenceModal';
import { TreeNodeData, applyNumbering, getMaxDepth, getNodeDepth, stripPrefix, syncLeafFlag } from './catalogModal';
const { TextArea } = Input;
type ReferenceType = 'history' | 'local';
type ScopeType = 'global' | 'chapters';
type CreateStep = 0 | 1 | 2;
type CreateActionMode = 'auto' | 'edit';
interface ReferenceItem {
    id: string;
    name: string;
    type: ReferenceType;
    scope: ScopeType;
    chapters?: string[];
    file?: UploadFile;
    documentId?: string | number;
    uniqueId?: string;
    filePath?: string;
    rag_result?: number;
}
interface BasicInfoSnapshot {
    name?: string;
    template_id?: string | number;
    description?: string;
    req_info?: string;
}
type CreateModalProps = {
    open: boolean;
    onCancel: () => void;
    initialValues?: any;
    onSuccess?: () => Promise<void> | void;
    onStartEdit?: (documentId: string | number) => void;
};
const CreateModal: React.FC<CreateModalProps> = ({ open, onCancel, initialValues, onSuccess, onStartEdit }) => {
    useLanguage();
    const { message, modal } = App.useApp();
    const navigate = useNavigate();
    const [form] = Form.useForm();
    const isEditMode = Boolean(initialValues);
    const [descriptionType, setDescriptionType] = useState<'text' | 'file'>('text');
    const [textContent, setTextContent] = useState<string>('');
    const [fileList, setFileList] = useState<UploadFile[]>([]);
    const [selectedFile, setSelectedFile] = useState<File | null>(null);
    const [templateList, setTemplateList] = useState<docTemplateListItem[]>([]);
    const [loadingTemplates, setLoadingTemplates] = useState(false);
    const [confirmLoading, setConfirmLoading] = useState(false);
    const [currentStep, setCurrentStep] = useState<CreateStep>(0);
    const [documentId, setDocumentId] = useState<string | number | undefined>(undefined);
    const [basicInfoSnapshot, setBasicInfoSnapshot] = useState<BasicInfoSnapshot | null>(null);
    const [historyDocuments, setHistoryDocuments] = useState<any[]>([]);
    const [catalogTreeData, setCatalogTreeData] = useState<TreeNodeData[]>([]);
    const [catalogExpandedKeys, setCatalogExpandedKeys] = useState<string[]>([]);
    const [catalogEditingKey, setCatalogEditingKey] = useState<string>('');
    const [catalogEditingTitle, setCatalogEditingTitle] = useState<string>('');
    const [catalogAddingKey, setCatalogAddingKey] = useState<string>('');
    const [catalogReferenceMode, setCatalogReferenceMode] = useState<'template' | 'history'>('template');
    const [catalogTemplateId, setCatalogTemplateId] = useState<string | number | undefined>(undefined);
    const [selectedCatalogReference, setSelectedCatalogReference] = useState<string | undefined>(undefined);
    const [catalogHasGenerated, setCatalogHasGenerated] = useState<boolean>(false);
    const [catalogLoading, setCatalogLoading] = useState<boolean>(false);
    const [catalogRequirement, setCatalogRequirement] = useState<string>('');
    const [referenceList, setReferenceList] = useState<ReferenceItem[]>([]);
    const [referenceSaveLoading, setReferenceSaveLoading] = useState<boolean>(false);
    const [addReferenceModalOpen, setAddReferenceModalOpen] = useState<boolean>(false);
    const [selectedCreateAction, setSelectedCreateAction] = useState<CreateActionMode>('auto');
    const editingContainerRef = useRef<HTMLDivElement>(null);
    const fetchTemplates = async () => {
        setLoadingTemplates(true);
        try {
            const res = await getTemplateList({ page: 1, pageSize: 1000 });
            if (res && res.data && res.data.list) {
                setTemplateList(res.data.list);
            }
            else {
                setTemplateList([]);
            }
        }
        catch (error) {
            setTemplateList([]);
        }
        finally {
            setLoadingTemplates(false);
        }
    };
    const loadHistoryDocuments = async () => {
        try {
            const res = await getDocumentReferenceList({ page: 1, pageSize: 100 });
            if (res?.data?.list) {
                setHistoryDocuments(res.data.list);
            }
            else {
                setHistoryDocuments([]);
            }
        }
        catch (error) {
            setHistoryDocuments([]);
        }
    };
    const resetCreateState = () => {
        setCurrentStep(0);
        setDocumentId(undefined);
        setBasicInfoSnapshot(null);
        setCatalogTreeData([]);
        setCatalogExpandedKeys([]);
        setCatalogEditingKey('');
        setCatalogEditingTitle('');
        setCatalogAddingKey('');
        setSelectedCatalogReference(undefined);
        setCatalogReferenceMode('template');
        setCatalogTemplateId(undefined);
        setCatalogHasGenerated(false);
        setCatalogLoading(false);
        setCatalogRequirement('');
        setReferenceList([]);
        setReferenceSaveLoading(false);
        setAddReferenceModalOpen(false);
        setSelectedCreateAction('auto');
    };
    useEffect(() => {
        if (open) {
            fetchTemplates();
            if (!isEditMode) {
                loadHistoryDocuments();
            }
        }
    }, [open, isEditMode]);
    useEffect(() => {
        if (open) {
            if (initialValues) {
                setCatalogTemplateId(initialValues.template_id || undefined);
                form.setFieldsValue({
                    name: initialValues.name,
                    template_id: initialValues.template_id || 0
                });
                if (initialValues.req_info) {
                    try {
                        const info = JSON.parse(initialValues.req_info);
                        if (info.type === 2) {
                            setDescriptionType('file');
                            setTextContent('');
                            form.setFieldValue('description', undefined);
                            if (info.name) {
                                setFileList([{
                                        uid: '-1',
                                        name: info.name,
                                        status: 'done',
                                    }]);
                            }
                            else {
                                setFileList([]);
                            }
                            setSelectedFile(null);
                        }
                        else {
                            setDescriptionType('text');
                            setTextContent(initialValues.req_desc || '');
                            form.setFieldValue('description', initialValues.req_desc || '');
                            setFileList([]);
                            setSelectedFile(null);
                        }
                    }
                    catch (e) {
                        setDescriptionType('text');
                        setTextContent(initialValues.req_desc || '');
                        form.setFieldValue('description', initialValues.req_desc || '');
                        setFileList([]);
                        setSelectedFile(null);
                    }
                }
                else {
                    setDescriptionType('text');
                    setTextContent(initialValues.req_desc || '');
                    form.setFieldValue('description', initialValues.req_desc || '');
                    setFileList([]);
                    setSelectedFile(null);
                }
            }
            else {
                form.resetFields();
                form.setFieldsValue({
                    name: '',
                    template_id: 0,
                    description: undefined,
                });
                setDescriptionType('text');
                setTextContent('');
                setFileList([]);
                setSelectedFile(null);
                resetCreateState();
            }
        }
    }, [open, initialValues, form]);
    useEffect(() => {
        if (!catalogEditingKey)
            return;
        const handleClickOutside = (e: MouseEvent) => {
            const target = e.target as HTMLElement;
            if (editingContainerRef.current && editingContainerRef.current.contains(target))
                return;
            if (target.closest('[data-editing="chapter"]'))
                return;
            handleCancelCatalogEdit();
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, [catalogEditingKey, catalogEditingTitle, catalogTreeData, catalogAddingKey]);
    const readFileContent = async (file: File): Promise<string> => {
        const filename = file.name.toLowerCase();
        if (filename.endsWith('.doc'))
            return parseDocumentFile(file);
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            const isDocx = filename.endsWith('.docx');
            const isMd = filename.endsWith('.md') || filename.endsWith('.markdown');
            if (isMd) {
                reader.onload = (e) => {
                    resolve(e.target?.result as string);
                };
                reader.onerror = (e) => reject(e);
                reader.readAsText(file);
            }
            else if (isDocx) {
                reader.onload = async (e) => {
                    try {
                        const arrayBuffer = e.target?.result as ArrayBuffer;
                        const result = await mammoth.extractRawText({ arrayBuffer });
                        resolve(result.value);
                    }
                    catch (err) {
                        reject(err);
                    }
                };
                reader.onerror = (e) => reject(e);
                reader.readAsArrayBuffer(file);
            }
            else {
                reject(new Error(t("不支持的文件格式用于内容读取")));
            }
        });
    };
    const getSubmitData = async () => {
        const values = await form.validateFields();
        if (descriptionType === 'file') {
            if (fileList.length === 0) {
                message.warning(t("请上传需求描述文件"));
                return null;
            }
            const file = selectedFile;
            if (file) {
                try {
                    const content = await readFileContent(file);
                    values.description = content;
                }
                catch (error) {
                    message.error((error as Error)?.message || t("读取文件内容失败，请检查文件格式"));
                    return null;
                }
            }
            else if (initialValues && initialValues.req_desc) {
                values.description = initialValues.req_desc;
            }
        }
        const req_info = descriptionType === 'text'
            ? JSON.stringify({ type: 1 })
            : JSON.stringify({ type: 2, name: fileList[0]?.name });
        return {
            ...values,
            req_info,
        };
    };
    const extractDocumentId = (res: any): string | number | undefined => {
        const data = res?.data;
        if (!data || typeof data !== 'object') {
            return undefined;
        }
        return data.id || data.doc_id || data.document_id;
    };
    const ensureTokenEnough = async () => {
        return true;
    };
    const findCreatedDocumentId = async (name: string): Promise<string | number | undefined> => {
        try {
            const res = await getDocumentList({
                page: 1,
                pageSize: 20,
                name,
            });
            const list = res?.data?.list || [];
            const matched = list.find((item: any) => normalizeDocumentName(item?.name || '') === name);
            return matched?.id;
        }
        catch (error) {
            return undefined;
        }
    };
    const saveBasicInfo = async () => {
        const submitData = basicInfoSnapshot || await getSubmitData();
        if (!submitData) {
            return null;
        }
        const payload = {
            name: normalizeDocumentName(submitData.name || ''),
            req_desc: submitData.description,
            req_info: submitData.req_info,
            template_id: isEditMode ? submitData.template_id : (catalogReferenceMode === 'template' ? (catalogTemplateId || 0) : 0)
        };
        setConfirmLoading(true);
        try {
            if (isEditMode) {
                const res = await editDocument({
                    id: initialValues.id,
                    ...payload
                });
                return res;
            }
            if (documentId) {
                const res = await editDocument({
                    id: documentId,
                    ...payload
                });
                return res ? { ...res, data: { ...(res.data || {}), id: documentId } } : null;
            }
            const res = await addDocument(payload);
            if (!res) {
                return null;
            }
            const createdId = extractDocumentId(res) || await findCreatedDocumentId(payload.name);
            return createdId ? { ...res, data: { ...(res.data || {}), id: createdId } } : res;
        }
        finally {
            setConfirmLoading(false);
        }
    };
    const handleEditOk = async () => {
        try {
            const res = await saveBasicInfo();
            if (!res)
                return;
            message.success(t("修改文档信息成功！"));
            onSuccess?.();
            handleCancel();
        }
        catch (_error) { }
    };
    const handleGoToCatalogStep = async () => {
        try {
            const submitData = await getSubmitData();
            if (!submitData)
                return;
            setBasicInfoSnapshot(submitData);
            setCurrentStep(1);
        }
        catch (_error) { }
    };
    const handleCancel = () => {
        form.resetFields();
        form.setFieldsValue({
            name: '',
            template_id: 0,
            description: undefined,
        });
        setDescriptionType('text');
        setFileList([]);
        setSelectedFile(null);
        setTextContent('');
        resetCreateState();
        onCancel();
    };
    const uploadProps: UploadProps = {
        accept: '.doc,.docx,.md,.markdown',
        beforeUpload: (file) => {
            const filename = file.name.toLowerCase();
            const isWordOrMarkdown = file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
                file.type === 'application/msword' ||
                ['.doc', '.docx', '.md', '.markdown'].some(ext => filename.endsWith(ext));
            if (!isWordOrMarkdown) {
                message.error(t("只支持上传 Word (.docx) 或 Markdown (.md) 格式的文件！"));
                return Upload.LIST_IGNORE;
            }
            const isLt1M = file.size / 1024 / 1024 < 1;
            if (!isLt1M) {
                message.error(t("文件大小不能超过 1MB！"));
                return Upload.LIST_IGNORE;
            }
            return false;
        },
        onChange: (info) => {
            const currentFile = info.fileList.at(-1)?.originFileObj ?? null;
            const newFileList = info.fileList.slice(-1).map((file) => ({
                uid: file.uid,
                name: file.name,
                status: file.status,
                size: file.size,
                type: file.type,
            }));
            setSelectedFile(currentFile as File | null);
            setFileList(newFileList);
        },
        onRemove: () => {
            setFileList([]);
            setSelectedFile(null);
        },
        fileList,
        maxCount: 1,
    };
    const getCurrentDocumentName = () => normalizeDocumentName(form.getFieldValue('name') || '');
    const getAllKeys = (nodes: TreeNodeData[]): string[] => {
        let keys: string[] = [];
        nodes.forEach((node) => {
            keys.push(node.key);
            if (node.children) {
                keys = keys.concat(getAllKeys(node.children));
            }
        });
        return keys;
    };
    const updateCatalogNodeTitle = (nodes: TreeNodeData[], key: string, title: string): TreeNodeData[] => {
        return nodes.map((node) => {
            if (node.key === key) {
                return { ...node, title, originalTitle: title };
            }
            if (node.children) {
                return { ...node, children: updateCatalogNodeTitle(node.children, key, title) };
            }
            return node;
        });
    };
    const deleteCatalogNode = (nodes: TreeNodeData[], key: string): TreeNodeData[] => {
        return nodes.filter((node) => {
            if (node.key === key) {
                return false;
            }
            if (node.children) {
                node.children = deleteCatalogNode(node.children, key);
            }
            return true;
        });
    };
    const handleEditCatalogNode = (key: string, title: string) => {
        setCatalogEditingKey(key);
        setCatalogEditingTitle(title);
    };
    const handleConfirmCatalogEdit = () => {
        if (!catalogEditingTitle.trim()) {
            message.warning(t("目录名称不能为空"));
            return;
        }
        if (catalogEditingTitle.trim().length > 100) {
            message.warning(t("目录名称不能超过100个字符"));
            return;
        }
        const updatedTree = updateCatalogNodeTitle(catalogTreeData, catalogEditingKey, catalogEditingTitle);
        setCatalogTreeData(applyNumbering(updatedTree));
        if (catalogAddingKey === catalogEditingKey) {
            message.success(t("创建成功"));
            setCatalogAddingKey('');
        }
        else {
            message.success(t("修改成功"));
        }
        setCatalogEditingKey('');
        setCatalogEditingTitle('');
    };
    const handleCancelCatalogEdit = () => {
        if (catalogAddingKey && catalogAddingKey === catalogEditingKey) {
            const updatedTree = syncLeafFlag(deleteCatalogNode(catalogTreeData, catalogAddingKey));
            setCatalogTreeData(applyNumbering(updatedTree));
            setCatalogAddingKey('');
        }
        setCatalogEditingKey('');
        setCatalogEditingTitle('');
    };
    const handleDeleteCatalogNode = (key: string) => {
        modal.confirm({
            title: t("确认删除"),
            content: t("删除该章节及其所有子章节？此操作无法撤销。"),
            okText: t("删除"),
            cancelText: t("取消"),
            okButtonProps: { danger: true },
            onOk: () => {
                const updatedTree = syncLeafFlag(deleteCatalogNode(catalogTreeData, key));
                setCatalogTreeData(applyNumbering(updatedTree));
                message.success(t("删除成功"));
            },
        });
    };
    const handleAddChapter = () => {
        if (catalogAddingKey) {
            message.warning(t("请先完成当前章节的创建"));
            return;
        }
        const newKey = `chapter-${Date.now()}`;
        const newNode: TreeNodeData = {
            key: newKey,
            title: '',
            originalTitle: '',
            children: [],
            content: ''
        };
        const nextTree = applyNumbering([...catalogTreeData, newNode]);
        setCatalogTreeData(nextTree);
        setCatalogAddingKey(newKey);
        setCatalogEditingKey(newKey);
        setCatalogEditingTitle('');
        setCatalogHasGenerated(true);
    };
    const handleAddSubChapter = (parentKey: string) => {
        if (getNodeDepth(catalogTreeData, parentKey) >= 9) {
            message.warning(t("目录层级最多支持9级"));
            return;
        }
        if (catalogAddingKey) {
            message.warning(t("请先完成当前章节的创建"));
            return;
        }
        const newKey = `sub-${Date.now()}`;
        const newNode: TreeNodeData = {
            key: newKey,
            title: '',
            originalTitle: '',
            isLeaf: true,
            content: ''
        };
        const addNode = (nodes: TreeNodeData[], key: string): TreeNodeData[] => {
            return nodes.map((node) => {
                if (node.key === key) {
                    const children = [...(node.children || []), newNode];
                    return { ...node, children, isLeaf: false };
                }
                if (node.children) {
                    return { ...node, children: addNode(node.children, key) };
                }
                return node;
            });
        };
        const nextTree = applyNumbering(addNode(catalogTreeData, parentKey));
        setCatalogTreeData(nextTree);
        if (!catalogExpandedKeys.includes(parentKey)) {
            setCatalogExpandedKeys([...catalogExpandedKeys, parentKey]);
        }
        setCatalogAddingKey(newKey);
        setCatalogEditingKey(newKey);
        setCatalogEditingTitle('');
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
        const numberedItems = lines
            .map((line, index) => {
            const normalizedLine = line.replace(/　/g, ' ').trim();
            if (!normalizedLine || normalizedLine.startsWith('```') || normalizedLine.startsWith('Error:')) {
                return null;
            }
            const chapterMatch = normalizedLine.match(/^第[零一二三四五六七八九十百千]+章[\s：:、.-]*(.+)$/);
            if (chapterMatch) {
                return {
                    level: 1,
                    title: chapterMatch[1].trim(),
                    index
                };
            }
            const numericMatch = normalizedLine.match(/^(\d+(?:\.\d+)*)(?:[、.\s-]+)(.+)$/);
            if (numericMatch) {
                return {
                    level: numericMatch[1].split('.').length,
                    title: numericMatch[2].trim(),
                    index
                };
            }
            const chineseNumericMatch = normalizedLine.match(/^[一二三四五六七八九十]+[、.\s-]+(.+)$/);
            if (chineseNumericMatch) {
                return {
                    level: 1,
                    title: chineseNumericMatch[1].trim(),
                    index
                };
            }
            return null;
        })
            .filter(Boolean) as Array<{
            level: number;
            title: string;
            index: number;
        }>;
        if (numberedItems.length > 0) {
            return buildTree(numberedItems);
        }
        const indentItems = lines
            .map((line, index) => {
            const normalizedLine = line.replace(/\t/g, '    ').replace(/　/g, ' ');
            const trimmed = normalizedLine.trim();
            if (!trimmed || trimmed.startsWith('```') || trimmed.startsWith('Error:')) {
                return null;
            }
            const indent = normalizedLine.match(/^\s*/)?.[0].length || 0;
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
    const handleGenerateCatalog = async () => {
        const previousTreeData = catalogTreeData;
        const previousExpandedKeys = catalogExpandedKeys;
        const previousHasGenerated = catalogHasGenerated;
        try {
            const tokenEnough = await ensureTokenEnough();
            if (!tokenEnough) {
                return;
            }
            const submitData = basicInfoSnapshot || await getSubmitData();
            if (!submitData) {
                return;
            }
            const currentName = normalizeDocumentName(submitData.name || '');
            if (!currentName) {
                message.warning(t("文档名称不能为空"));
                return;
            }
            setCatalogLoading(true);
            const paramsToSign = {
                name: currentName,
                template_id: isEditMode ? submitData.template_id : (catalogReferenceMode === 'template' ? (catalogTemplateId || 0) : 0),
                req_desc: submitData.description,
                req_info: submitData.req_info,
                requirement: catalogRequirement,
                reference_id: catalogReferenceMode === 'history' ? selectedCatalogReference : undefined
            };
            let latestParsedTree: TreeNodeData[] = [];
            const runGenerateCatalog = async () => {
                let textBuffer = '';
                await generateCatalogSteps(paramsToSign, (chunkValue) => {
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
                        latestParsedTree = numberedTree;
                        setCatalogTreeData(numberedTree);
                        setCatalogHasGenerated(true);
                        setCatalogExpandedKeys(getAllKeys(numberedTree));
                    }
                });
            };
            await runGenerateCatalog();
            if (latestParsedTree.length === 0) {
                setCatalogTreeData(previousTreeData);
                setCatalogExpandedKeys(previousExpandedKeys);
                setCatalogHasGenerated(previousHasGenerated);
                message.error(t("目录解析失败，请调整要求后重试"));
                return;
            }
            message.success(t("目录生成成功！"));
        }
        catch (error: any) {
            setCatalogTreeData(previousTreeData);
            setCatalogExpandedKeys(previousExpandedKeys);
            setCatalogHasGenerated(previousHasGenerated);
            {
                message.error(error?.message || t("生成目录失败..."));
            }
        }
        finally {
            setCatalogLoading(false);
        }
    };
    const handleCatalogDrop = (info: any) => {
        const dropKey = info.node.key;
        const dragKey = info.dragNode.key;
        const dropPos = info.node.pos.split('-');
        const dropPosition = info.dropPosition - Number(dropPos[dropPos.length - 1]);
        const loop = (data: TreeNodeData[], key: string, callback: (node: TreeNodeData, index: number, arr: TreeNodeData[]) => void) => {
            for (let i = 0; i < data.length; i++) {
                if (data[i].key === key) {
                    return callback(data[i], i, data);
                }
                if (data[i].children) {
                    loop(data[i].children!, key, callback);
                }
            }
        };
        const data = JSON.parse(JSON.stringify(catalogTreeData));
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
        else if ((info.node.children || []).length > 0 && info.node.expanded && dropPosition === 1) {
            loop(data, dropKey, (item) => {
                item.children = item.children || [];
                delete item.isLeaf;
                item.children.unshift(dragObj!);
            });
        }
        else {
            let arr: TreeNodeData[] = [];
            let index = 0;
            loop(data, dropKey, (_item, currentIndex, currentArr) => {
                arr = currentArr;
                index = currentIndex;
            });
            if (dropPosition === -1) {
                arr.splice(index, 0, dragObj!);
            }
            else {
                arr.splice(index + 1, 0, dragObj!);
            }
        }
        if (getMaxDepth(data) > 9) {
            message.warning(t("目录层级最多支持9级"));
            return;
        }
        setCatalogTreeData(applyNumbering(syncLeafFlag(data)));
        message.success(t("目录结构已调整"));
    };
    const handleGoToReferenceStep = async () => {
        if (getMaxDepth(catalogTreeData) > 9) {
            message.warning(t("目录层级最多支持9级"));
            return;
        }
        if (!catalogHasGenerated || catalogTreeData.length === 0) {
            message.warning(t("请先生成目录！"));
            return;
        }
        setCurrentStep(2);
    };
    const handleAddReference = (newReference: ReferenceItem) => {
        const existingRef = referenceList.find((ref) => ref.uniqueId === newReference.uniqueId);
        if (existingRef) {
            message.warning(t("该文档已添加"));
            return;
        }
        setReferenceList([...referenceList, newReference]);
        message.success(t("添加成功"));
    };
    const handleDeleteReference = async (id: string) => {
        if (/^\d+$/.test(id)) {
            try {
                const res = await deleteReference(id);
                if (res?.code === 200) {
                    setReferenceList(referenceList.filter((ref) => ref.id !== id));
                    message.success(t("删除成功"));
                }
            }
            catch (error) {
                message.error(t("删除失败"));
            }
            return;
        }
        setReferenceList(referenceList.filter((ref) => ref.id !== id));
        message.success(t("删除成功"));
    };
    const handleDownloadReference = async (record: ReferenceItem) => {
        if (record.type === 'local' && record.file && !record.filePath) {
            const url = URL.createObjectURL(record.file as any);
            const a = document.createElement('a');
            a.href = url;
            a.download = record.name;
            a.click();
            URL.revokeObjectURL(url);
            message.success(t("下载成功"));
            return;
        }
        if (/^\d+$/.test(record.id)) {
            try {
                const res = await downloadReference(record.id);
                if (res && res.code === 200 && res.data?.url) {
                    const success = await downloadLocalFile(res.data.url, res.data.file_name || record.name);
                    if (success) {
                        message.success(t("下载成功"));
                    }
                }
                else {
                    message.error(res?.msg || t("下载失败"));
                }
            }
            catch (error) {
                message.error(t("下载失败"));
            }
            return;
        }
        message.warning(t("该文档尚未保存，无法下载"));
    };
    const persistCreateFlow = async (): Promise<string | number | null> => {
        const submitData = basicInfoSnapshot || await getSubmitData();
        if (!submitData) {
            return null;
        }
        if (!catalogHasGenerated || catalogTreeData.length === 0) {
            message.warning(t("请先生成目录"));
            return null;
        }
        const payload = {
            name: normalizeDocumentName(submitData.name || ''),
            req_desc: submitData.description,
            req_info: submitData.req_info,
            template_id: isEditMode ? submitData.template_id : (catalogReferenceMode === 'template' ? (catalogTemplateId || 0) : 0)
        };
        let nextDocumentId = documentId;
        if (!nextDocumentId) {
            const createRes = await addDocument(payload);
            if (!createRes) {
                return null;
            }
            nextDocumentId = extractDocumentId(createRes) || await findCreatedDocumentId(payload.name);
            if (!nextDocumentId) {
                message.error(t("文档创建成功，但未获取到文档ID，请刷新列表后重试"));
                return null;
            }
        }
        else {
            const updateRes = await editDocument({
                id: nextDocumentId,
                ...payload,
            });
            if (!updateRes) {
                return null;
            }
        }
        const saveChapterRes = await saveChapter({ doc_id: nextDocumentId, tree_data: catalogTreeData });
        if (!saveChapterRes) {
            return null;
        }
        reportGeneratedDocument(nextDocumentId);
        try {
            await updateDocumentCatalogStatus(nextDocumentId, payload.name);
        }
        catch (error) {
        }
        const normalizedReferences: ReferenceItem[] = [];
        for (const reference of referenceList) {
            if (reference.type === 'local' && !reference.uniqueId) {
                const file = reference.file?.originFileObj as File | undefined;
                if (!file) {
                    message.error(`${t("缺少文件内容")}: ${reference.name}`);
                    return null;
                }
                const uploadRes = await uploadReference(String(nextDocumentId), file);
                if (!uploadRes?.data) {
                    return null;
                }
                normalizedReferences.push({
                    ...reference,
                    uniqueId: uploadRes.data.unique_id,
                    filePath: uploadRes.data.file_path,
                    rag_result: 0,
                });
            }
            else {
                normalizedReferences.push(reference);
            }
        }
        if (normalizedReferences.length > 0) {
            const saveReferenceRes = await saveReference(nextDocumentId, normalizedReferences, 1);
            if (!saveReferenceRes) {
                return null;
            }
        }
        setDocumentId(nextDocumentId);
        setReferenceList(normalizedReferences);
        return nextDocumentId;
    };
    const handleStartEdit = async () => {
        setReferenceSaveLoading(true);
        try {
            const nextDocumentId = await persistCreateFlow();
            if (!nextDocumentId) {
                return;
            }
            onSuccess?.();
            if (onStartEdit) {
                onStartEdit(nextDocumentId);
            }
            else {
                navigate(`/document/edit/${nextDocumentId}`);
            }
        }
        finally {
            setReferenceSaveLoading(false);
        }
    };
    const handleGenerateAll = async () => {
        setReferenceSaveLoading(true);
        try {
            const nextDocumentId = await persistCreateFlow();
            if (!nextDocumentId) {
                return;
            }
            const tokenEnough = await ensureTokenEnough();
            if (!tokenEnough) {
                handleCancel();
                await onSuccess?.();
                navigate('/document');
                return;
            }
            await editDocument({ id: nextDocumentId, status: 1 });
            // Generation belongs to the document, so closing this dialog must not await it.
            const generation = generateAllDocument(nextDocumentId, 'skip');
            void generation.then(() => {
                message.success(t("生成完成"));
            }).catch(() => {
                message.error(t("文档生成失败，请在列表中重试"));
            }).finally(() => { void onSuccess?.(); });
            handleCancel();
            navigate('/document');
            await onSuccess?.();
        }
        catch (error) {
            message.error(t("启动文档生成失败"));
        }
        finally {
            setReferenceSaveLoading(false);
        }
    };
    const referenceColumns: TableColumnsType<ReferenceItem> = [
        {
            title: t("文档名称"),
            dataIndex: 'name',
            key: 'name',
            width: '30%',
        },
        {
            title: t("来源"),
            dataIndex: 'type',
            key: 'type',
            width: '15%',
            render: (type: ReferenceType) => (<Tag color={type === 'history' ? 'blue' : 'green'}>
          {type === 'history' ? t("历史文档") : t("本地上传")}
        </Tag>),
        },
        {
            title: t("参考范围"),
            dataIndex: 'scope',
            key: 'scope',
            width: '25%',
            render: (scope: ScopeType, record: ReferenceItem) => {
                if (scope === 'global') {
                    return <Tag color="purple">{t("全局参考")}</Tag>;
                }
                const chapterTitles = record.chapters?.map((key) => {
                    const findTitle = (nodes: TreeNodeData[]): string | undefined => {
                        for (const node of nodes) {
                            if (node.key === key)
                                return node.title;
                            if (node.children) {
                                const found = findTitle(node.children);
                                if (found)
                                    return found;
                            }
                        }
                        return undefined;
                    };
                    return findTitle(catalogTreeData);
                }).filter(Boolean);
                return (<Space direction="vertical" size={2}>
            <Tag color="orange">{t("章节参考")}</Tag>
            <span style={{ fontSize: '14px', color: '#666' }}>
              {chapterTitles?.join('、') || t("未选择章节")}
            </span>
          </Space>);
            },
        },
        {
            title: t("解析状态"),
            dataIndex: 'rag_result',
            key: 'rag_result',
            width: '15%',
            render: (ragResult: number) => {
                if (ragResult === 1) {
                    return <Tag color="success">{t("解析成功")}</Tag>;
                }
                if (ragResult === 2) {
                    return <Tag color="error">{t("解析失败")}</Tag>;
                }
                return <Tag color="processing">{t("解析中")}</Tag>;
            },
        },
        {
            title: t("操作"),
            key: 'action',
            width: '20%',
            render: (_: any, record: ReferenceItem) => (<Space size="small">
          {record.type !== 'local' && (<Button type="link" size="small" icon={<DownloadOutlined />} onClick={() => handleDownloadReference(record)}>{t("下载")}</Button>)}
          <Button type="link" size="small" danger icon={<DeleteOutlined />} onClick={() => handleDeleteReference(record.id)}>{t("删除")}</Button>
        </Space>),
        },
    ];
    const renderBaseForm = () => (<Form form={form} layout="vertical" autoComplete="off" style={{ padding: '8px 0' }}>
      <Form.Item label={<span style={{ fontSize: 16, fontWeight: 500 }}>{t("文档名称")}</span>} name="name" getValueFromEvent={(e) => normalizeDocumentName(e?.target?.value || '')} rules={[
            { required: true, message: t("请输入文档名称") },
            { max: DOCUMENT_NAME_MAX_LENGTH, message: `${t("文档名称长度上限")}: ${DOCUMENT_NAME_MAX_LENGTH}` },
        ]}>
        <Input placeholder={t("请输入文档名称")} size="large" style={{ borderRadius: 6 }} maxLength={DOCUMENT_NAME_MAX_LENGTH} showCount/>
      </Form.Item>



      {isEditMode && <Form.Item label={t("文档模板")} name="template_id" initialValue={0}>
        <Select size="large" loading={loadingTemplates} options={[{value: 0, label: t("无模板")}, ...templateList.map(item => ({value: item.id, label: item.name}))]} />
      </Form.Item>}
      <Form.Item label={<span style={{ fontSize: 16, fontWeight: 500 }}>{t("需求描述")}</span>}>
        <Radio.Group value={descriptionType} onChange={(e) => {
            if (e.target.value === 'file') {
                setTextContent(form.getFieldValue('description') || '');
            }
            setDescriptionType(e.target.value);
        }} style={{ marginBottom: 16 }}>
          <Radio className="visibility-radio" value="text">{t("文本输入")}</Radio>
          <Radio className="visibility-radio" value="file">{t("文件上传")}</Radio>
        </Radio.Group>

        {descriptionType === 'text' ? (<Form.Item name="description" noStyle>
            <TextArea rows={6} placeholder={t("请输入需求描述")} maxLength={50000} showCount style={{
                borderRadius: 6,
                resize: 'vertical'
            }} className="custom-textarea"/>
          </Form.Item>) : (<div style={{
                border: '1px solid #d9d9d9',
                borderRadius: 6,
                padding: '4px 11px',
                minHeight: 158,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                backgroundColor: '#fff',
            }}>
            <Upload {...uploadProps}>
              <Button icon={<UploadOutlined />} style={{ marginBottom: 8 }}>{t("选择文件")}</Button>
            </Upload>
            <div style={{ fontSize: 14, color: '#8c8c8c', marginTop: 8 }}>{t("支持 Word (.docx) 或 Markdown (.md) 格式，文件大小不超过 1MB")}</div>
          </div>)}
      </Form.Item>
    </Form>);
    const renderCatalogStep = () => (<div style={{ padding: '8px 0' }}>
      <div className="document-catalog-panel">
        <div style={{ marginBottom: 16, paddingBottom: 16, borderBottom: '1px solid #f0f0f0' }}>
          <div ref={editingContainerRef} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: 18, fontWeight: 500, flex: 1 }}>{getCurrentDocumentName() || t("未命名文档")}</span>
            <Space size={4}>
              <Button size="small" type="text" icon={<PlusOutlined />} onClick={handleAddChapter} style={{ color: '#666' }}/>
            </Space>
          </div>
        </div>

        {catalogLoading ? (<div style={{ textAlign: 'center', padding: '40px 0' }}>
            <Spin />
            <div style={{ marginTop: 12, color: '#1677ff' }}>{t("目录生成中...")}</div>
          </div>) : catalogHasGenerated && catalogTreeData.length > 0 ? (<Tree draggable blockNode expandedKeys={catalogExpandedKeys} onExpand={(keys) => setCatalogExpandedKeys(keys as string[])} onDrop={handleCatalogDrop} treeData={catalogTreeData} className="catalog-tree" titleRender={(node) => {
                const nodeData = node as TreeNodeData;
                if (catalogEditingKey === nodeData.key) {
                    return (<div style={{ display: 'flex', alignItems: 'center', gap: '8px', width: '100%' }} data-editing="chapter">
                    <Input size="small" value={catalogEditingTitle} onChange={(e) => setCatalogEditingTitle(e.target.value.slice(0, 100))} onPressEnter={handleConfirmCatalogEdit} autoFocus style={{ flex: 1 }} placeholder={t("请输入名称")} maxLength={100} showCount/>
                    <Button size="small" type="link" onClick={handleConfirmCatalogEdit}>{t("确定")}</Button>
                    <Button size="small" type="link" danger onClick={handleCancelCatalogEdit}>{t("取消")}</Button>
                  </div>);
                }
                return (<div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', minWidth: 0, gap: 8 }}>
                  <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }}>
                    {nodeData.title}
                  </span>
                  <Space size="small" onClick={(e) => e.stopPropagation()}>
                    <Button type="text" size="small" icon={<EditOutlined />} onClick={() => handleEditCatalogNode(nodeData.key, nodeData.originalTitle || stripPrefix(nodeData.title))}/>
                    <Button type="text" size="small" danger icon={<DeleteOutlined />} onClick={() => handleDeleteCatalogNode(nodeData.key)}/>
                    <Button type="text" size="small" icon={<PlusOutlined />} onClick={() => handleAddSubChapter(nodeData.key)} style={{ color: '#666' }}/>
                  </Space>
                </div>);
            }}/>) : (<div style={{
                textAlign: 'center',
                padding: '40px 0',
                color: '#8c8c8c'
            }}>
            <div style={{ fontSize: 16 }}>{t("点击\"生成目录\"按钮开始生成文档目录")}</div>
          </div>)}
      </div>

      <div style={{ marginBottom: 24 }}>
        <div style={{ marginBottom: 12, fontSize: 16, fontWeight: 500, color: 'var(--color-title)' }}>{t("参考方式（可选）")}</div>
        <Radio.Group value={catalogReferenceMode} disabled={catalogLoading} onChange={e => { setCatalogReferenceMode(e.target.value); setCatalogTemplateId(undefined); setSelectedCatalogReference(undefined); }} style={{ marginBottom: 12 }}>
          <Radio value="template">{t("文档模板")}</Radio>
          <Radio value="history">{t("历史文档")}</Radio>
        </Radio.Group>
        {catalogReferenceMode === 'template' ? (
          <Select style={{ width: '100%' }} size="large" placeholder={t("请选择文档模板")} disabled={catalogLoading} value={catalogTemplateId} onChange={setCatalogTemplateId} loading={loadingTemplates} allowClear showSearch optionFilterProp="children">
            {templateList.map(item => <Select.Option key={item.id} value={item.id}>{item.name}</Select.Option>)}
          </Select>
        ) : (
          <Select style={{ width: '100%' }} size="large" placeholder={t("请选择历史文档")} disabled={catalogLoading} value={selectedCatalogReference} onChange={setSelectedCatalogReference} allowClear showSearch optionFilterProp="children">
            {historyDocuments.map(doc => <Select.Option key={doc.id} value={doc.reference_doc_id || doc.id}>{doc.name}</Select.Option>)}
          </Select>
        )}
      </div>

      <div>
        <div style={{ marginBottom: 12, fontSize: 16, fontWeight: 500, color: '#262626' }}>{t("要求（可选）")}</div>
        <Input.TextArea rows={3} placeholder={t("请输入对目录生成的具体要求，例如：需要包含技术架构、核心流程等")} value={catalogRequirement} onChange={(e) => setCatalogRequirement(e.target.value)} style={{ borderRadius: 8 }}/>
      </div>
    </div>);
    const renderReferenceStep = () => (<div style={{ padding: '8px 0' }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div onClick={() => setSelectedCreateAction('auto')} style={{
            border: selectedCreateAction === 'auto' ? '1px solid #1677ff' : '1px solid var(--color-card-border, #d9d9d9)',
            background: selectedCreateAction === 'auto' ? 'var(--color-surface-tint, #f0f7ff)' : 'var(--color-card-bg, #fff)',
            borderRadius: 8,
            padding: '18px 20px',
            cursor: 'pointer',
            transition: 'all 0.2s ease'
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <span style={{ fontSize: 16, fontWeight: 600, color: 'var(--color-title, #262626)' }}>{t("一键生成")}</span>
            <span style={{
            width: 18,
            height: 18,
            borderRadius: '50%',
            border: selectedCreateAction === 'auto' ? 'none' : '1px solid var(--color-card-border, #d9d9d9)',
            background: selectedCreateAction === 'auto' ? '#1677ff' : 'var(--color-card-bg, #fff)',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#fff',
            fontSize: 12
        }}>
              {selectedCreateAction === 'auto' ? '✓' : ''}
            </span>
          </div>
          <div style={{ fontSize: 14, lineHeight: '22px', color: 'var(--color-secondary, #595959)' }}>{t("无须手动介入，系统将依据当前目录自动逐章生成正文，适合希望快速形成完整初稿、后续再统一校对与润色的场景。")}</div>
        </div>

        <div onClick={() => setSelectedCreateAction('edit')} style={{
            border: selectedCreateAction === 'edit' ? '1px solid #1677ff' : '1px solid var(--color-card-border, #d9d9d9)',
            background: selectedCreateAction === 'edit' ? 'var(--color-surface-tint, #f0f7ff)' : 'var(--color-card-bg, #fff)',
            borderRadius: 8,
            padding: '18px 20px',
            cursor: 'pointer',
            transition: 'all 0.2s ease'
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <span style={{ fontSize: 16, fontWeight: 600, color: 'var(--color-title, #262626)' }}>{t("进入编辑")}</span>
            <span style={{
            width: 18,
            height: 18,
            borderRadius: '50%',
            border: selectedCreateAction === 'edit' ? 'none' : '1px solid var(--color-card-border, #d9d9d9)',
            background: selectedCreateAction === 'edit' ? '#1677ff' : 'var(--color-card-bg, #fff)',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#fff',
            fontSize: 12
        }}>
              {selectedCreateAction === 'edit' ? '✓' : ''}
            </span>
          </div>
          <div style={{ fontSize: 14, lineHeight: '22px', color: 'var(--color-secondary, #595959)' }}>{t("进入编辑页面，可继续完善目录、可补充参考资料，并按章节组织生成与修改内容，适合需要过程可控与细致打磨的场景。")}</div>
        </div>
      </div>
    </div>);
    const renderFooter = () => {
        if (isEditMode) {
            return undefined;
        }
        if (currentStep === 0) {
            return (<div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <Button type="primary" onClick={handleGoToCatalogStep} loading={confirmLoading}>{t("下一步")}</Button>
        </div>);
        }
        if (currentStep === 1) {
            return (<div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12 }}>
          <Button onClick={() => setCurrentStep(0)} disabled={catalogLoading}>{t("上一步")}</Button>
          {!catalogHasGenerated || catalogTreeData.length === 0 ? (<Button type="primary" onClick={handleGenerateCatalog} loading={catalogLoading} disabled={catalogLoading}>{t("生成目录")}</Button>) : (<>
              <Button onClick={handleGenerateCatalog} loading={catalogLoading} disabled={catalogLoading}>{t("重新生成目录")}</Button>
              <Button type="primary" onClick={handleGoToReferenceStep} disabled={catalogLoading}>{t("下一步")}</Button>
            </>)}
        </div>);
        }
        return (<div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12 }}>
        <Button onClick={() => setCurrentStep(1)} disabled={referenceSaveLoading}>{t("上一步")}</Button>
        <Button type="primary" loading={referenceSaveLoading} onClick={selectedCreateAction === 'auto' ? handleGenerateAll : handleStartEdit}>{t("确认")}</Button>
      </div>);
    };
    return (<Modal className="create-document-modal" title={<><span>{initialValues ? t("修改文档") : t("创建文档")}</span>{!isEditMode && <Steps size="small" current={currentStep} items={[{title:t("填写基本信息")},{title:t("生成文档目录")},{title:t("生成文档内容")}]}/>}</>} open={open} onOk={handleEditOk} onCancel={handleCancel} confirmLoading={confirmLoading} forceRender destroyOnHidden okText={t("确认")} cancelText={t("取消")} width={640} centered maskClosable={false} footer={renderFooter()}>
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
          color: var(--color-secondary);
          padding: 0 4px;
          pointer-events: none;
          z-index: 2;
        }
        .custom-textarea textarea {
          padding-bottom: 24px !important;
        }
        .visibility-radio {
          display: inline-flex !important;
          align-items: center !important;
        }
        .visibility-radio .ant-radio {
          top: 0 !important;
        }
        .visibility-radio > span:last-child {
          vertical-align: middle;
        }
      `}</style>
      {isEditMode && renderBaseForm()}
      {!isEditMode && currentStep === 0 && renderBaseForm()}
      {!isEditMode && currentStep === 1 && renderCatalogStep()}
      {!isEditMode && currentStep === 2 && renderReferenceStep()}
    </Modal>);
};
export default CreateModal;

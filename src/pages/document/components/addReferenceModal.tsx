import { t, useLanguage } from '@/local/i18n';
import React, { useState, useEffect } from 'react';
import { App, Modal, Radio, Button, Upload, Select } from 'antd';
import { UploadOutlined } from '@ant-design/icons';
import type { UploadFile, UploadProps, RadioChangeEvent } from 'antd';
import { getDocumentReferenceList, uploadReference } from '@/api/document';
type ReferenceType = 'history' | 'local';
type ScopeType = 'global' | 'chapters';
interface ReferenceItem {
    id: string;
    name: string;
    type: 'history' | 'local';
    scope: 'global' | 'chapters';
    chapters?: string[];
    file?: UploadFile;
    documentId?: string | number;
    uniqueId?: string;
    filePath?: string;
    rag_result?: number;
}
interface TreeNodeData {
    key: string;
    title: string;
    isLeaf?: boolean;
    children?: TreeNodeData[];
}
type AddReferenceModalProps = {
    open: boolean;
    onCancel: () => void;
    onOk: (reference: ReferenceItem) => void;
    treeData: TreeNodeData[];
    docId?: string | number;
};
const AddReferenceModal: React.FC<AddReferenceModalProps> = ({ open, onCancel, onOk, treeData, docId }) => {
    useLanguage();
    const { message } = App.useApp();
    const [referenceType, setReferenceType] = useState<ReferenceType>('history');
    const [fileList, setFileList] = useState<UploadFile[]>([]);
    const [selectedDocumentId, setSelectedDocumentId] = useState<string | number | undefined>();
    const [historyDocuments, setHistoryDocuments] = useState<any[]>([]);
    const [currentScope, setCurrentScope] = useState<ScopeType>('global');
    const [selectedChapters, setSelectedChapters] = useState<string[]>([]);
    const [uploading, setUploading] = useState<boolean>(false);
    useEffect(() => {
        if (open && referenceType === 'history') {
            loadHistoryDocuments();
        }
    }, [open, referenceType]);
    const loadHistoryDocuments = async () => {
        const res = await getDocumentReferenceList({ page: 1, pageSize: 100 });
        if (res && res.data && res.data.list) {
            setHistoryDocuments(res.data.list);
        }
    };
    const getChapterOptions = () => {
        const options: {
            label: string;
            value: string;
        }[] = [];
        const traverse = (nodes: TreeNodeData[]) => {
            nodes.forEach(node => {
                if (node.isLeaf) {
                    options.push({
                        label: node.title,
                        value: node.key,
                    });
                }
                if (node.children) {
                    traverse(node.children);
                }
            });
        };
        traverse(treeData);
        return options;
    };
    const handleReferenceTypeChange = (e: RadioChangeEvent) => {
        setReferenceType(e.target.value);
        setSelectedDocumentId(undefined);
        setFileList([]);
    };
    const uploadProps: UploadProps = {
        beforeUpload: (file) => {
            const isWordOrMarkdown = file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
                file.type === 'application/msword' ||
                file.name.endsWith('.md') ||
                file.name.endsWith('.markdown');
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
            let newFileList = [...info.fileList];
            newFileList = newFileList.slice(-1);
            setFileList(newFileList);
        },
        onRemove: () => {
            setFileList([]);
        },
        fileList,
        maxCount: 1,
    };
    const handleOk = async () => {
        if (referenceType === 'history') {
            if (!selectedDocumentId) {
                message.warning(t("请选择历史文档"));
                return;
            }
            const selectedDoc = historyDocuments.find(doc => doc.id === selectedDocumentId);
            if (!selectedDoc)
                return;
            const newReference: ReferenceItem = {
                id: `history-${Date.now()}`,
                name: selectedDoc.name || t("未命名文档"),
                type: 'history',
                scope: currentScope,
                chapters: currentScope === 'chapters' ? selectedChapters : undefined,
                documentId: selectedDocumentId,
                uniqueId: selectedDoc.reference_doc_id,
                rag_result: 0,
            };
            onOk(newReference);
            handleCancel();
        }
        else {
            if (fileList.length === 0) {
                message.warning(t("请上传文件"));
                return;
            }
            const file = fileList[0];
            if (!docId) {
                const newReference: ReferenceItem = {
                    id: `local-${Date.now()}`,
                    name: file.name,
                    type: 'local',
                    scope: currentScope,
                    chapters: currentScope === 'chapters' ? selectedChapters : undefined,
                    file,
                    rag_result: 0,
                };
                onOk(newReference);
                handleCancel();
                return;
            }
            setUploading(true);
            try {
                const res = await uploadReference(String(docId), file.originFileObj as File);
                if (res && res.code === 200 && res.data) {
                    const newReference: ReferenceItem = {
                        id: `local-${Date.now()}`,
                        name: file.name,
                        type: 'local',
                        scope: currentScope,
                        chapters: currentScope === 'chapters' ? selectedChapters : undefined,
                        file: file,
                        uniqueId: res.data.unique_id,
                        filePath: res.data.file_path,
                        rag_result: 0,
                    };
                    onOk(newReference);
                    handleCancel();
                }
                else {
                    message.error(res?.msg || t("上传失败"));
                }
            }
            catch (error) {
                message.error(t("上传出错"));
            }
            finally {
                setUploading(false);
            }
        }
    };
    const handleCancel = () => {
        setReferenceType('history');
        setFileList([]);
        setSelectedDocumentId(undefined);
        setCurrentScope('global');
        setSelectedChapters([]);
        onCancel();
    };
    return (<Modal title={t("添加参考资料")} open={open} onOk={handleOk} onCancel={handleCancel} width={640} centered okText={t("确认")} cancelText={t("取消")} confirmLoading={uploading} maskClosable={false}>
      <div style={{ padding: '8px 0' }}>
        <div style={{ marginBottom: 16 }}>
          <div style={{
            marginBottom: 8,
            fontSize: 16,
            fontWeight: 500,
            color: '#262626'
        }}>{t("参考方式")}</div>
          <Radio.Group value={referenceType} onChange={handleReferenceTypeChange}>
            <Radio value="history">{t("选择历史文档")}</Radio>
            <Radio value="local">{t("本地上传文档")}</Radio>
          </Radio.Group>
        </div>

        <div style={{
            padding: '16px',
            background: '#fafafa',
            borderRadius: 8,
            marginBottom: 16,
            border: '1px solid #f0f0f0'
        }}>
          {referenceType === 'history' ? (<div>
              <div style={{
                marginBottom: 8,
                fontSize: 16,
                fontWeight: 500,
                color: '#262626'
            }}>{t("选择文档")}</div>
              <Select style={{ width: '100%' }} placeholder={t("请选择历史文档")} value={selectedDocumentId} onChange={setSelectedDocumentId} showSearch filterOption={(input, option) => (option?.label ?? '').toLowerCase().includes(input.toLowerCase())} options={historyDocuments.map(doc => ({
                label: doc.name,
                value: doc.id,
            }))}/>
            </div>) : (<div>
              <div style={{
                marginBottom: 8,
                fontSize: 16,
                fontWeight: 500,
                color: '#262626'
            }}>{t("上传文件")}</div>
              <Upload {...uploadProps}>
                <Button icon={<UploadOutlined />}>{t("选择文件")}</Button>
              </Upload>
              <div style={{ fontSize: 14, color: '#8c8c8c', marginTop: 8, lineHeight: '18px' }}>{t("支持 Word (.docx) 或 Markdown (.md) 格式，文件大小不超过 1MB")}</div>
            </div>)}
        </div>

        <div>
          <div style={{ marginBottom: currentScope === 'chapters' ? 16 : 0 }}>
            <div style={{
            marginBottom: 8,
            fontSize: 16,
            fontWeight: 500,
            color: '#262626'
        }}>{t("参考范围")}</div>
            <Radio.Group value={currentScope} onChange={(e) => {
            setCurrentScope(e.target.value);
            if (e.target.value === 'global') {
                setSelectedChapters([]);
            }
        }}>
              <Radio value="global">{t("全局参考")}</Radio>
              <Radio value="chapters" disabled={treeData.length === 0}>{t("章节参考")}</Radio>
            </Radio.Group>
          </div>

          {currentScope === 'chapters' && (<div>
              <div style={{
                marginBottom: 8,
                fontSize: 16,
                fontWeight: 500,
                color: '#262626'
            }}>{t("选择章节")}</div>
              <Select mode="multiple" style={{ width: '100%' }} placeholder={t("请选择要参考的章节")} value={selectedChapters} onChange={setSelectedChapters} options={getChapterOptions()} maxTagCount="responsive"/>
            </div>)}
        </div>
      </div>
    </Modal>);
};
export default AddReferenceModal;

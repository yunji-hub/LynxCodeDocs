import { t, useLanguage } from '@/local/i18n';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { App, Modal, Table, Button, Space, Tag, Popconfirm } from 'antd';
import { PlusOutlined, DeleteOutlined, DownloadOutlined } from '@ant-design/icons';
import type { UploadFile, TableColumnsType } from 'antd';
import AddReferenceModal from './addReferenceModal';
import { getDocumentReference, deleteReference, downloadReference, downloadLocalFile } from '@/api/document';
type ScopeType = 'global' | 'chapters';
type ReferenceType = 'history' | 'local';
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
type ReferenceModalProps = {
    open: boolean;
    onCancel: () => void;
    onOk: (references: ReferenceItem[]) => void;
    treeData: TreeNodeData[];
    docId?: string | number;
};
const ReferenceModal: React.FC<ReferenceModalProps> = ({ open, onCancel, onOk, treeData, docId }) => {
    useLanguage();
    const { message } = App.useApp();
    const [referenceList, setReferenceList] = useState<ReferenceItem[]>([]);
    const [addModalOpen, setAddModalOpen] = useState<boolean>(false);
    const [loading, setLoading] = useState<boolean>(false);
    const requestIdRef = useRef(0);
    const foregroundRequest = useRef(false);

    const loadReferences = useCallback(async (preserveDrafts = false, silent = false) => {
        if (!docId || (silent && foregroundRequest.current)) return;
        const requestId = ++requestIdRef.current;
        if (!silent) {
            foregroundRequest.current = true;
            setLoading(true);
        }

        try {
            const res = await getDocumentReference(docId, 1);
            if (requestId !== requestIdRef.current) return;
            if (res && res.code === 200 && Array.isArray(res.data)) {
                const mappedList: ReferenceItem[] = res.data.map((item: any) => ({
                    id: String(item.id),
                    name: item.reference_doc_name,
                    type: item.source === 1 ? 'local' : 'history',
                    scope: item.reference_scope === '0' ? 'global' : 'chapters',
                    chapters: item.reference_scope === '0' ? [] : item.reference_scope.split(','),
                    uniqueId: item.reference_doc_id,
                    filePath: item.reference_doc_path,
                    rag_result: Number(item.rag_result),
                }));
                setReferenceList(previous => {
                    if (!preserveDrafts) return mappedList;

                    const savedIds = new Set(mappedList.map(item => item.uniqueId));
                    const drafts = previous.filter(item =>
                        !/^\d+$/.test(item.id) && (!item.uniqueId || !savedIds.has(item.uniqueId)),
                    );
                    return [...mappedList, ...drafts];
                });
            }
        } catch {
            if (!silent && requestId === requestIdRef.current) message.error(t("加载参考资料失败"));
        } finally {
            if (!silent && requestId === requestIdRef.current) {
                foregroundRequest.current = false;
                setLoading(false);
            }
        }
    }, [docId, message]);

    useEffect(() => {
        if (!open || !docId) return;

        void loadReferences();
        return () => {
            requestIdRef.current += 1;
            foregroundRequest.current = false;
        };
    }, [open, docId, loadReferences]);


    const handleAddReference = (newReference: ReferenceItem) => {
        const existingRef = referenceList.find(
            ref => newReference.uniqueId && ref.uniqueId === newReference.uniqueId
        );

        if (existingRef) {
            message.warning(t("该文档已添加"));
            return;
        }

        setReferenceList(previous => [...previous, newReference]);
        message.success(t("添加成功"));
    };

    const handleDeleteReference = async (id: string) => {
        if (/^\d+$/.test(id)) {
            try {
                const res = await deleteReference(id);
                if (res && res.code === 200) {
                    message.success(t("删除成功"));
                    await loadReferences(true);
                }
            } catch (error) {
                message.error(t("删除失败"));
            }
        } else {
            setReferenceList(previous => previous.filter(ref => ref.id !== id));
            message.success(t("删除成功"));
        }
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
        }
        else {
            message.warning(t("该文档尚未保存，无法下载"));
        }
    };
    const columns: TableColumnsType<ReferenceItem> = [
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
                else {
                    const chapterTitles = record.chapters?.map(key => {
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
                        return findTitle(treeData);
                    }).filter(Boolean);
                    return (<Space direction="vertical" size={2}>
              <Tag color="orange">{t("章节参考")}</Tag>
              <span style={{ fontSize: '14px', color: '#666' }}>
                {chapterTitles?.join('、') || t("未选择章节")}
              </span>
            </Space>);
                }
            },
        },
        {
            title: t("解析状态"),
            dataIndex: 'rag_result',
            key: 'rag_result',
            width: '15%',
            render: (rag_result: number) => {
                if (rag_result === 1) {
                    return <Tag color="success">{t("解析成功")}</Tag>;
                }
                else if (rag_result === 2) {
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
          <Popconfirm title={t("确认删除参考资料？")} description={`${t("确认删除")} “${record.name}”?`} okText={t("删除")} cancelText={t("取消")} onConfirm={() => handleDeleteReference(record.id)}>
            <Button type="link" size="small" danger icon={<DeleteOutlined />}>{t("删除")}</Button>
          </Popconfirm>
        </Space>),
        },
    ];
    const handleOk = () => {
        if (referenceList.length === 0) {
            message.warning(t("请至少添加一个参考资料"));
            return;
        }
        onOk(referenceList);
        onCancel();
    };
    const handleCancel = () => {
        onCancel();
    };
    return (<>
      <Modal title={t("参考资料列表")} open={open} onOk={handleOk} onCancel={handleCancel} width={900} centered okText={t("确认")} cancelText={t("取消")} maskClosable={false}>
        <div style={{ marginBottom: 12, textAlign: 'right' }}>
          <Button type="primary" icon={<PlusOutlined />} onClick={() => setAddModalOpen(true)}>{t("添加")}</Button>
        </div>

        <Table columns={columns} dataSource={referenceList} rowKey="id" pagination={false} size="small" loading={loading} locale={{ emptyText: t("暂无参考资料，请点击\"添加\"按钮添加") }}/>
      </Modal>

      <AddReferenceModal open={addModalOpen} onCancel={() => setAddModalOpen(false)} onOk={handleAddReference} treeData={treeData} docId={docId}/>
    </>);
};
export default ReferenceModal;

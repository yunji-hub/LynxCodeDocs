import { hasModelConfiguration } from '@/local/model';
import { t, useLanguage } from '@/local/i18n';
import React, { useEffect, useMemo, useState } from 'react';
import { App, Table, Button, Space, Popconfirm, Tag, Input, Modal, Form, Select, Upload, Divider } from 'antd';
import type { TableColumnsType } from 'antd';
import { DeleteOutlined, EditOutlined, PlusOutlined, EditFilled, CopyOutlined, RedoOutlined, FormOutlined, LeftOutlined, UploadOutlined, DownloadOutlined } from '@ant-design/icons';
import { Helmet } from 'react-helmet-async';
import { useNavigate, useLocation } from 'react-router-dom';
import dayjs from 'dayjs';
import PageTitle from '@/common/pageTitle';
import { DOCUMENT_NAME_MAX_LENGTH, normalizeDocumentName } from '@/constants/document';
import Filter from './components/filter';
import CreateModal from './components/createModal';
import StartCreateModal from './components/startCreateModal';
import type { documentListItem, docTemplateListItem } from '@/types/document';
import { getDocumentList, editDocument, deleteDocument, copyDocument, generateAllDocument, getDocumentDetail, getTemplateList, addTemplate, deleteTemplate, downloadTemplate, editTemplate, downloadLocalFile } from '@/api/document';
import { getChapterTree } from '@/api/chapter';
import './index.less';
const DocumentModule: React.FC = () => {
    useLanguage();
    const { message, modal } = App.useApp();
    const navigate = useNavigate();
    const location = useLocation();
    const backState = location.state as {
        page?: number;
        pageSize?: number;
        filterObj?: any;
        viewMode?: 'document' | 'template';
    } | null;
    const [viewMode, setViewMode] = useState<'document' | 'template'>(backState?.viewMode || 'document');
    const [page, setPage] = useState<number>(backState?.page || 1);
    const [pageSize, setPageSize] = useState<number>(backState?.pageSize || 10);
    const [total, setTotal] = useState<number>(0);
    const [dataSource, setDataSource] = useState<documentListItem[]>([]);
    const [templateDataSource, setTemplateDataSource] = useState<docTemplateListItem[]>([]);
    const [filterObj, setFilterObj] = useState<any>(backState?.filterObj || {
        name: '',
        status: undefined,
        created_at: null,
    });
    const [detailLoading, setDetailLoading] = useState(false);
    const [loading, setLoading] = useState<boolean>(false);
    const [createModalOpen, setCreateModalOpen] = useState<boolean>(false);
    const [startCreateModalOpen, setStartCreateModalOpen] = useState<boolean>(false);
    const [uploadModalOpen, setUploadModalOpen] = useState<boolean>(false);
    const [uploadForm] = Form.useForm();
    const [selectedDocument, setSelectedDocument] = useState<documentListItem | null>(null);
    const [selectedDocumentForEdit, setSelectedDocumentForEdit] = useState<documentListItem | null>(null);
    const [selectedTemplateForEdit, setSelectedTemplateForEdit] = useState<docTemplateListItem | null>(null);
    const [generatingDocIds, setGeneratingDocIds] = useState<Set<number | string>>(new Set());
    const [editingId, setEditingId] = useState<number | string | null>(null);
    const [editingName, setEditingName] = useState<string>('');
    const documentStatusMap: Record<number, {
        text: string;
        color: string;
    }> = {
        0: { text: t("编辑中"), color: 'default' },
        1: { text: t("生成中"), color: 'processing' },
        2: { text: t("完成"), color: 'success' },
        3: { text: t("同步中"), color: 'processing' },
        4: { text: t("失败"), color: 'error' },
    };
    const resetFailedDocStatusIfNeeded = async (record: documentListItem) => {
        if (Number(record.status) !== 4 || !record.id) {
            return true;
        }
        const res = await editDocument({ id: record.id, status: 0 });
        if (!res) {
            message.error(t("恢复编辑状态失败"));
            return false;
        }
        return true;
    };
    const ensureTokenEnough = async () => {
        return true;
    };
    const fileToBase64 = async (file: File): Promise<string> => {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve((reader.result as string) || '');
            reader.onerror = () => reject(new Error(t("文件读取失败")));
            reader.readAsDataURL(file);
        });
    };
    const listRequestId = React.useRef(0);
    const getList = async () => {
        const requestId = ++listRequestId.current;
        setLoading(true);
        setTotal(0);
        if (viewMode === 'document') {
            setDataSource([]);
        }
        else {
            setTemplateDataSource([]);
        }
        try {
            const { name, status, created_at } = filterObj;
            const params: any = {
                page,
                pageSize,
                name,
            };
            if (created_at && created_at.length === 2 && created_at[0] && created_at[1]) {
                params.created_at_start = created_at[0].format('YYYY-MM-DD 00:00:00');
                params.created_at_end = created_at[1].format('YYYY-MM-DD 23:59:59');
            }
            if (viewMode === 'document') {
                params.status = status;
                const res = await getDocumentList(params);
                if (requestId !== listRequestId.current)
                    return;
                if (res && res.data && res.data.list) {
                    setDataSource(res.data.list);
                    setTotal(res.data.total_count || 0);
                }
                else {
                    setDataSource([]);
                    setTotal(0);
                }
            }
            else {
                const res = await getTemplateList(params);
                if (requestId !== listRequestId.current)
                    return;
                if (res && res.data && res.data.list) {
                    setTemplateDataSource(res.data.list);
                    setTotal(res.data.total_count || 0);
                }
                else {
                    setTemplateDataSource([]);
                    setTotal(0);
                }
            }
        }
        catch (error) {
            if (requestId === listRequestId.current)
                message.error(t("获取列表失败"));
        }
        finally {
            if (requestId === listRequestId.current)
                setLoading(false);
        }
    };
    useEffect(() => {
        getList();
    }, [page, pageSize, filterObj, viewMode]);
    const saveListState = () => {
        const state = {
            page,
            pageSize,
            viewMode,
            filterObj: {
                ...filterObj,
                created_at: filterObj.created_at
                    ? filterObj.created_at.map((d: any) => (d ? d.format('YYYY-MM-DD HH:mm:ss') : null))
                    : null,
            },
        };
        sessionStorage.setItem('document_list_state', JSON.stringify(state));
    };
    const resetFilters = () => {
        setFilterObj({
            name: '',
            status: undefined,
            created_at: null,
        });
        setPage(1);
    };
    const refreshReload = () => {
        getList();
    };
    const hasProcessingDocument = useMemo(() => {
        if (viewMode !== 'document') {
            return false;
        }
        return dataSource.some((record) => {
            const status = Number(record.status);
            return status === 1 || status === 3;
        });
    }, [dataSource, viewMode]);
    useEffect(() => {
        if (!hasProcessingDocument) {
            return;
        }
        const timer = window.setInterval(() => {
            getList();
        }, 30000);
        return () => {
            window.clearInterval(timer);
        };
    }, [hasProcessingDocument, page, pageSize, filterObj, viewMode]);
    const delConfirm = async (record: documentListItem) => {
        if (!record.id)
            return;
        const res = await deleteDocument({ id: record.id });
        if (res) {
            message.success(t("删除成功！"));
            if (dataSource.length === 1 && page > 1) {
                setPage(page - 1);
            }
            else {
                getList();
            }
        }
    };
    const delTemplateConfirm = async (record: docTemplateListItem) => {
        const res = await deleteTemplate(record.id);
        if (res) {
            message.success(t("删除成功！"));
            if (templateDataSource.length === 1 && page > 1) {
                setPage(page - 1);
            }
            else {
                getList();
            }
        }
    };
    const handleDownloadTemplate = async (record: docTemplateListItem) => {
        const res = await downloadTemplate(record.id);
        if (res && res.data && res.data.url) {
            await downloadLocalFile(res.data.url, res.data.file_name || 'template');
        }
    };
    type ButtonAction = 'startCreate' | 'editInfo' | 'copy' | 'edit' | 'view' | 'delete';
    const checkDocumentBeforeAction = async (
        record: documentListItem,
        action: ButtonAction,
        detail?: documentListItem,
    ): Promise<boolean> => {
        if (!record.id) return false;

        const doc = action === 'view'
            ? record
            : detail ?? (await getDocumentDetail({ id: record.id }))?.data;
        if (!doc) {
            getList();
            return false;
        }

        const status = Number(doc.status);

        if (status === 1) {
            message.warning(t("文档生成中，请稍后再试"));
            getList();
            return false;
        }

        if (status === 3) {
            message.warning(t("文档同步中，请稍后再试"));
            getList();
            return false;
        }

        if (status === 2) {
            if (action === 'startCreate') {
                message.warning(t("已完成文档不能创作"));
                getList();
                return false;
            }
            if (action === 'editInfo') {
                message.warning(t("已完成文档不能修改"));
                getList();
                return false;
            }
            if (action === 'edit') {
                message.warning(t("已完成文档不能编辑"));
                getList();
                return false;
            }
        }

        if ((status === 0 || status === 4) && action === 'copy') {
            message.warning(t("编辑中文档不能复制"));
            getList();
            return false;
        }

        if (action === 'startCreate') {
            if (!doc.chapter || doc.chapter === 0) {
                message.warning(t("请先生成目录"));
                return false;
            }
            const treeRes = await getChapterTree({ doc_id: record.id });
            if (!treeRes || !treeRes.data || treeRes.data.length === 0) {
                message.warning(t("请先生成目录"));
                return false;
            }
        }

        return true;
    };
    const handleStartCreate = async (record: documentListItem) => {
        const canProceed = await checkDocumentBeforeAction(record, 'startCreate');
        if (!canProceed)
            return;
        const tokenEnough = await ensureTokenEnough();
        if (!tokenEnough)
            return;
        const resetSuccess = await resetFailedDocStatusIfNeeded(record);
        if (!resetSuccess)
            return;
        setSelectedDocument({
            ...record,
            status: 0,
            fail_reason: '',
        });
        setStartCreateModalOpen(true);
    };
    const handleStartCreateConfirm = async (mode: 'overwrite' | 'skip') => {
        if (!selectedDocument || !selectedDocument.id)
            return;
        setStartCreateModalOpen(false);
        setGeneratingDocIds(prev => new Set(prev).add(selectedDocument.id as string | number));
        try {
            const resetSuccess = await resetFailedDocStatusIfNeeded(selectedDocument);
            if (!resetSuccess) {
                return;
            }
            await editDocument({ id: selectedDocument.id, status: 1 });
            await getList();
            await generateAllDocument(selectedDocument.id, mode);
            message.success(`${t("生成完成")} (${mode === 'overwrite' ? t("覆盖原有") : t("跳过原有")})`);
        }
        catch (e) {
            message.error(t("启动创作任务失败"));
        }
        finally {
            setGeneratingDocIds(prev => {
                const newSet = new Set(prev);
                newSet.delete(selectedDocument.id as string | number);
                return newSet;
            });
            getList();
        }
    };
    const handleCopyDocument = async (record: documentListItem) => {
        const canProceed = await checkDocumentBeforeAction(record, 'copy');
        if (!canProceed)
            return;
        if (!record.id)
            return;
        const res = await copyDocument({ id: record.id });
        if (res) {
            message.success(t("复制文档成功！"));
            refreshReload();
        }
    };
    const handleSaveName = async () => {
        if (!editingId)
            return;
        const nextName = normalizeDocumentName(editingName);
        if (!nextName.trim()) {
            message.warning(t("文档名称不能为空"));
            return;
        }
        const res = await editDocument({ id: editingId, name: nextName });
        if (res) {
            message.success(t("修改成功"));
            setEditingId(null);
            setEditingName('');
            getList();
        }
    };
    const handleUploadOk = async () => {
        try {
            const values = await uploadForm.validateFields();
            const payload: any = {
                name: values.name,
            };
            const uploadFile = values.file?.[0]?.originFileObj as File | undefined;
            if (uploadFile) {
                payload.file_name = uploadFile.name;
                payload.content_type = uploadFile.type || 'application/octet-stream';
                payload.file_content = await fileToBase64(uploadFile);
            }
            let res;
            if (selectedTemplateForEdit) {
                payload.id = selectedTemplateForEdit.id;
                res = await editTemplate(payload);
            }
            else {
                if (!payload.file_content) {
                    message.error(t("请选择上传文件"));
                    return;
                }
                res = await addTemplate(payload);
            }
            if (res) {
                message.success(selectedTemplateForEdit ? t("修改模板成功") : t("上传模板成功"));
                setUploadModalOpen(false);
                uploadForm.resetFields();
                setSelectedTemplateForEdit(null);
                refreshReload();
            }
        }
        catch (_error) { }
    };
    const handleEditTemplate = (record: docTemplateListItem) => {
        setSelectedTemplateForEdit(record);
        uploadForm.setFieldsValue({
            name: record.name,
            file: record.file_name || record.file_path ? [{
                    uid: String(record.id),
                    name: record.file_name || record.file_path.split(/[\\/]/).pop(),
                    status: 'done',
                }] : [],
        });
        setUploadModalOpen(true);
    };
    const handleEditInfo = async (record: documentListItem) => {
        if (!record.id || detailLoading) return;

        setDetailLoading(true);
        try {
            const detail = (await getDocumentDetail({ id: record.id }))?.data;
            if (!detail) {
                getList();
                return;
            }
            if (!(await checkDocumentBeforeAction(record, 'editInfo', detail))) return;
            if (!(await resetFailedDocStatusIfNeeded(detail))) return;

            setSelectedDocumentForEdit(Number(detail.status) === 4
                ? { ...detail, status: 0, fail_reason: '' }
                : detail);
            setCreateModalOpen(true);
        } catch {
            message.error(t("获取文档详情失败"));
        } finally {
            setDetailLoading(false);
        }
    };
    const columns: TableColumnsType<documentListItem> = [
        {
            title: t("序号"),
            dataIndex: 'ID',
            key: 'ID',
            width: '7%',
            render: (_, record: documentListItem, index: number) => {
                const indexTemp: number = index + 1 + (page - 1) * pageSize;
                return <div>{indexTemp}</div>;
            },
        },
        {
            title: t("文档名称"),
            dataIndex: 'name',
            key: 'name',
            width: '20%',
            render: (text: string, record: documentListItem) => {
                if (record.id === editingId) {
                    return (<Input value={editingName} onChange={(e) => setEditingName(normalizeDocumentName(e.target.value))} onBlur={handleSaveName} onPressEnter={handleSaveName} autoFocus maxLength={DOCUMENT_NAME_MAX_LENGTH} showCount onClick={(e) => e.stopPropagation()}/>);
                }
                return (<div onDoubleClick={() => {
                        const isProcessing = !!(record.status === 1 || record.status === 3 || (record.id && generatingDocIds.has(record.id)));
                        if (isProcessing)
                            return;
                        setEditingId(record.id ?? null);
                        setEditingName(record.name ?? '');
                    }} className="cursor-pointer select-none" title={t("双击修改名称")}>
            {text}
          </div>);
            },
        },
        {
            title: t("文档模板名称"),
            dataIndex: 'template_name',
            key: 'template_name',
            width: '20%',
            render: (text: string) => text || '--',
        },
        {
            title: t("状态"),
            dataIndex: 'status',
            key: 'status',
            width: '10%',
            render: (_, record: documentListItem) => {
                const isProcessing = !!(record.status === 1 || record.status === 3 || (record.id && generatingDocIds.has(record.id)));
                const statusInfo = (record.status !== undefined && record.status !== null) ? documentStatusMap[record.status as number] : null;
                const failReason = (record.fail_reason || '').trim();
                if (!statusInfo)
                    return <span>--</span>;
                if (isProcessing) {
                    return <Tag color={statusInfo.color}>{statusInfo.text}</Tag>;
                }
                if (record.status === 4) {
                    const failedText = failReason ? `${statusInfo.text}（${failReason}）` : statusInfo.text;
                    return <span style={{ color: '#ff4d4f' }}>{failedText}</span>;
                }
                const popTitle = record.status === 0 ? t("确定完成并发布文档?") : (record.status === 2 ? t("确定进入编辑模式?") : '');
                const nextStatus = record.status === 0 ? 2 : (record.status === 2 ? 0 : null);
                if (nextStatus === null) {
                    return <Tag color={statusInfo.color}>{statusInfo.text}</Tag>;
                }
                const handleStatusClick = () => {
                    modal.confirm({
                        title: t("提示"),
                        content: popTitle,
                        okText: t("确定"),
                        cancelText: t("取消"),
                        centered: true,
                        onOk: async () => {
                            if (record.id) {
                                try {
                                    const res = await editDocument({ id: record.id, status: nextStatus });
                                    if (res) {
                                        message.success(t("状态更新成功"));
                                        getList();
                                    }
                                }
                                catch (error) {
                                    message.error(t("状态更新失败"));
                                }
                            }
                        },
                    });
                };
                return (<div className="cursor-pointer" onClick={handleStatusClick}>
            <Tag color={statusInfo.color} style={{ cursor: 'pointer' }}>{statusInfo.text}</Tag>
          </div>);
            },
        },
        {
            title: t("创建时间"),
            dataIndex: 'created_at',
            key: 'created_at',
            width: '18%',
            render: (_, record: documentListItem) => {
                return (<div>
            {record.created_at
                        ? dayjs(record.created_at).format('YYYY-MM-DD HH:mm:ss')
                        : '--'}
          </div>);
            },
        },
        {
            title: t("操作"),
            dataIndex: 'opa',
            key: 'opa',
            width: '23%',
            render: (_, record: documentListItem) => {
                const isGenerating = !!(record.status === 1 || record.status === 3 || (record.id && generatingDocIds.has(record.id))); // 1 is generating, 3 is syncing
                const isCompleted = record.status === 2;
                return (<Space>
            <Button type="link" icon={<EditFilled />} onClick={() => handleStartCreate(record)} disabled={record.chapter === 0 || isGenerating || isCompleted}>{t("开始创作")}</Button>
            <Button type="link" icon={<EditOutlined />} onClick={() => handleEditInfo(record)} disabled={isGenerating || isCompleted || detailLoading}>{t("修改")}</Button>
            <Button type="link" icon={<CopyOutlined />} onClick={() => handleCopyDocument(record)} disabled={record.status !== 2}>{t("复制")}</Button>
            <Button type="link" icon={<EditOutlined />} onClick={async () => {
                        const canProceed = await checkDocumentBeforeAction(record, 'edit');
                        if (!canProceed)
                            return;
                        const resetSuccess = await resetFailedDocStatusIfNeeded(record);
                        if (!resetSuccess)
                            return;
                        saveListState();
                        navigate(`/document/edit/${record.id}`);
                    }} disabled={isGenerating || isCompleted}>{t("撰写")}</Button>
            <Button type="link" icon={<FormOutlined />} onClick={async () => {
                        const canProceed = await checkDocumentBeforeAction(record, 'view');
                        if (!canProceed)
                            return;
                        saveListState();
                        navigate(`/document/edit/${record.id}?mode=view`);
                    }} disabled={isGenerating}>{t("查看")}</Button>
            <Popconfirm title={t("确定删除吗？")} cancelText={t("取消")} okText={t("确定")} onConfirm={async () => {
                        const canProceed = await checkDocumentBeforeAction(record, 'delete');
                        if (!canProceed)
                            return;
                        delConfirm(record);
                    }} disabled={isGenerating}>
              <Button type="link" danger icon={<DeleteOutlined />} disabled={isGenerating}>{t("删除")}</Button>
            </Popconfirm>
          </Space>);
            },
        },
    ];
    const templateColumns: TableColumnsType<docTemplateListItem> = [
        {
            title: t("序号"),
            dataIndex: 'ID',
            key: 'ID',
            width: '10%',
            render: (_, record, index) => index + 1 + (page - 1) * pageSize,
        },
        {
            title: t("文档模板名称"),
            dataIndex: 'name',
            key: 'name',
            width: '45%',
        },
        {
            title: t("创建时间"),
            dataIndex: 'created_at',
            key: 'created_at',
            width: '25%',
        },
        {
            title: t("操作"),
            key: 'action',
            width: '20%',
            render: (_, record) => (<Space>
          <Button type="link" icon={<DownloadOutlined />} onClick={() => handleDownloadTemplate(record)}>{t("下载")}</Button>
          <Button type="link" icon={<EditOutlined />} onClick={() => handleEditTemplate(record)}>{t("编辑")}</Button>
          <Popconfirm title={t("确定删除吗？")} onConfirm={() => delTemplateConfirm(record)}>
            <Button type="link" danger icon={<DeleteOutlined />}>{t("删除")}</Button>
          </Popconfirm>
        </Space>),
        },
    ];
    return (<>
      <Helmet>
        <title>{viewMode === 'document' ? t("文档生成") : t("文档模板")}{t("-云笺文档")}</title>
      </Helmet>
      <PageTitle title={viewMode === 'document' ? t("文档生成") : t("文档模板")}/>

      <div className="document-page">
        <div className="flex justify-between mb-[15px]">
          <Space>
            {viewMode === 'document' ? (<>
                <Button type="primary" icon={<PlusOutlined />} onClick={() => {
                if (!hasModelConfiguration()) {
                    modal.confirm({
                        title: t('请先配置模型'),
                        content: t('请先配置模型服务商、模型及必要的 API Key，再开始创建文档。'),
                        okText: t('前往设置'),
                        cancelText: t('取消'),
                        onOk: () => window.dispatchEvent(new Event('genrev-open-settings')),
                    });
                    return;
                }
                setSelectedDocumentForEdit(null);
                setCreateModalOpen(true);
            }}>{t("创建文档")}</Button>
                <Button onClick={() => {
                setViewMode('template');
                resetFilters();
            }}>{t("文档模板")}</Button>
              </>) : (<>
                <Button type="link" icon={<LeftOutlined />} onClick={() => {
                setViewMode('document');
                resetFilters();
            }}/>
                <Button type="primary" onClick={() => {
                setSelectedTemplateForEdit(null);
                uploadForm.resetFields();
                setUploadModalOpen(true);
            }}>{t("文档模板上传")}</Button>
              </>)}
          </Space>
          <Button type="primary" loading={loading} icon={<RedoOutlined />} onClick={refreshReload}>{t("刷新")}</Button>
        </div>

        <Filter loading={loading} filterObj={filterObj} setFilterObj={setFilterObj} setPage={setPage} showStatus={viewMode === 'document'} nameLabel={viewMode === 'document' ? t("文档名称") : t("文档模板名称")}/>

        <div>
          <Table className="document-table" size="middle" dataSource={viewMode === 'document' ? dataSource : templateDataSource} rowKey={(record: any) => record.id} bordered loading={loading} pagination={{
            hideOnSinglePage: false,
            current: page,
            pageSize: pageSize,
            total: total,
            showSizeChanger: true,
            pageSizeOptions: ['10', '20', '50', '100'],
            showTotal: (totalCount) => `${t("总计")} ${totalCount}`,
            onChange: (page: number, pageSize: number) => {
                setPage(page);
                setPageSize(pageSize);
            },
            onShowSizeChange: (_current: number, size: number) => {
                setPage(1);
                setPageSize(size);
            },
        }} columns={viewMode === 'document' ? columns : templateColumns}/>
        </div>

        <CreateModal open={createModalOpen} onCancel={() => setCreateModalOpen(false)} initialValues={selectedDocumentForEdit} onSuccess={refreshReload} onStartEdit={(docId) => {
            saveListState();
            navigate(`/document/edit/${docId}`);
        }}/>

        <StartCreateModal open={startCreateModalOpen} onCancel={() => setStartCreateModalOpen(false)} onConfirm={handleStartCreateConfirm}/>

        <Modal title={selectedTemplateForEdit ? t("修改文档模板") : t("上传文档模板")} open={uploadModalOpen} onOk={handleUploadOk} onCancel={() => {
            setUploadModalOpen(false);
            uploadForm.resetFields();
            setSelectedTemplateForEdit(null);
        }} okText={t("确认")} cancelText={t("取消")} width={640} centered maskClosable={false}>
          <Divider style={{ margin: '16px 0 24px' }}/>
          <Form form={uploadForm} layout="vertical">
            <Form.Item name="name" label={<span style={{ fontSize: 16, fontWeight: 500 }}>{t("文档模板名称")}</span>} rules={[
            { required: true, message: t("请输入文档模板名称") },
            { max: 20, message: t("名称长度限制为20个字符") }
        ]}>
              <Input placeholder={t("请输入文档模板名称")} size="large" style={{ borderRadius: 6 }} maxLength={20} showCount/>
            </Form.Item>
            <Form.Item label={<span style={{ fontSize: 16, fontWeight: 500 }}>{t("选择上传文件")}</span>} required={!selectedTemplateForEdit}>
              <div style={{
            border: '1px solid #d9d9d9',
            borderRadius: 6,
            padding: '4px 11px',
            minHeight: 158,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            backgroundColor: '#fff',
        }}>
                <Form.Item name="file" valuePropName="fileList" noStyle getValueFromEvent={(e: any) => {
            if (Array.isArray(e))
                return e;
            return e?.fileList;
        }} rules={[{ required: !selectedTemplateForEdit, message: t("请选择上传文件") }]}>
                  <Upload accept=".doc,.docx,.md,.markdown" beforeUpload={(file) => {
            const isWordOrMarkdown = file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
                file.type === 'application/msword' ||
                ['.doc', '.docx', '.md', '.markdown'].some(ext => file.name.toLowerCase().endsWith(ext));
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
        }} maxCount={1}>
                    <Button icon={<UploadOutlined />} style={{ marginBottom: 8 }}>{t("选择文件")}</Button>
                  </Upload>
                </Form.Item>
                <div style={{ fontSize: 14, color: '#8c8c8c', marginTop: 8 }}>{t("支持 Word (.docx) 或 Markdown (.md) 格式，文件大小不超过 1MB")}</div>
              </div>
            </Form.Item>
          </Form>
        </Modal>
      </div>
    </>);
};
export default DocumentModule;

import { t, useLanguage } from '@/local/i18n';
import React, { useEffect, useMemo, useState } from 'react';
import { App, Table, Button, Tag, Space, Modal, Input, Select, DatePicker, Popconfirm } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { PlusOutlined, RedoOutlined, DeleteOutlined } from '@ant-design/icons';
import { Helmet } from 'react-helmet-async';
import dayjs from 'dayjs';
import XLSX from 'xlsx-js-style';
import PageTitle from '@/common/pageTitle';
import { DOCUMENT_NAME_MAX_LENGTH } from '@/constants/document';
import RecordModal from './recordModal';
import { getReviewRecordList, addReviewRecord, getReviewRecordDetail, deleteReviewRecord } from '@/api/review';
import type { reviewRecordItem, ReviewDetailItem } from '@/types/review';
import { downloadWorkbook } from '@/utils/xlsx';
import './reviewRecords.less';
const ReviewRecords: React.FC = () => {
    useLanguage();
    const { message } = App.useApp();
    const [loading, setLoading] = useState(false);
    const [dataSource, setDataSource] = useState<reviewRecordItem[]>([]);
    const [total, setTotal] = useState(0);
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(10);
    const [modalOpen, setModalOpen] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [viewModalOpen, setViewModalOpen] = useState(false);
    const [selectedRecord, setSelectedRecord] = useState<reviewRecordItem | null>(null);
    const [viewData, setViewData] = useState<ReviewDetailItem[]>([]);
    const [errorMsg, setErrorMsg] = useState<string>('');
    const [filterObj, setFilterObj] = useState({
        document_name: '',
        rule_name: '',
        status: undefined as number | undefined,
        review_time: [] as any[],
    });
    const sectionTitleStyle: React.CSSProperties = { fontWeight: 600, marginBottom: 12 };
    useEffect(() => {
        loadData();
    }, [page, pageSize, filterObj]);
    const listRequestId = React.useRef(0);
    const loadData = async (silent = false) => {
        const requestId = ++listRequestId.current;
        if (!silent) setLoading(true);
        const params: any = {
            page,
            pageSize,
            document_name: filterObj.document_name,
            rule_name: filterObj.rule_name,
            status: filterObj.status,
        };
        if (filterObj.review_time && filterObj.review_time.length === 2) {
            params.start_time = filterObj.review_time[0] ? dayjs(filterObj.review_time[0]).startOf('day').format('YYYY-MM-DD HH:mm:ss') : '';
            params.end_time = filterObj.review_time[1] ? dayjs(filterObj.review_time[1]).endOf('day').format('YYYY-MM-DD HH:mm:ss') : '';
        }
        try {
            const res = await getReviewRecordList(params);
            if (requestId !== listRequestId.current)
                return;
            if (res && res.code === 200 && res.data) {
                setDataSource(res.data.list || []);
                setTotal(res.data.total_count || 0);
            }
        }
        finally {
            if (requestId === listRequestId.current)
                setLoading(false);
        }
    };
    const hasProcessingReviewRecord = useMemo(() => {
        return dataSource.some((record) => {
            const status = Number(record.status);
            return status === 0 || status === 1;
        });
    }, [dataSource]);
    useEffect(() => {
        if (!hasProcessingReviewRecord) {
            return;
        }
        const timer = window.setInterval(() => {
            loadData(true);
        }, 3000);
        return () => {
            window.clearInterval(timer);
        };
    }, [hasProcessingReviewRecord, page, pageSize, filterObj]);
    useEffect(() => {
        const refresh = () => {void loadData(true);};
        window.addEventListener('genrev-review-change', refresh);
        return () => window.removeEventListener('genrev-review-change', refresh);
    }, [page, pageSize, filterObj]);
    const handleDelete = async (record: reviewRecordItem) => {
        if (!record.id)
            return;
        try {
            const res = await deleteReviewRecord(record.id);
            if (res && res.code === 200) {
                message.success(t("删除成功"));
                if (dataSource.length === 1 && page > 1) {
                    setPage(page - 1);
                }
                else {
                    loadData();
                }
            }
        }
        catch (error) {
        }
    };
    const handleAdd = () => {
        setModalOpen(true);
    };
    const handleModalOk = async (values: any) => {
        setSubmitting(true);
        try {
            const res = await addReviewRecord({
                doc_id: values.doc_id,
                rule_ids: values.rule_ids,
            });
            if (res && res.code === 200) {
                setModalOpen(false);
                if (page !== 1) setPage(1);
                else void loadData();
            }
        }
        catch (error) {}
        finally {setSubmitting(false);}
    };
    const handleDownload = async (record: reviewRecordItem) => {
        if (!record.id)
            return;
        setLoading(true);
        try {
            // 先调用接口获取最新详情，确认记录是否还存在
            const res = await getReviewRecordDetail({ id: record.id }, true);
            if (!res || res.code !== 200) {
                message.error(res?.msg || t("记录不存在或已被删除"));
                loadData(); // 刷新列表
                setLoading(false);
                return;
            }
            // 使用接口返回的数据进行导出
            const detailData = res.data?.result;
            if (!Array.isArray(detailData) || detailData.length === 0) {
                message.warning(t("审查结果为空，无法下载"));
                setLoading(false);
                return;
            }
            const data = detailData.map((item: any, index: number) => ({
                [t("序号")]: index + 1,
                [t("章节名称")]: item.chapter_title || '-',
                [t("规则信息")]: item.role_info || '-',
                [t("文档内容")]: item.doc_content || '-',
                [t("修改建议")]: item.correcting_advice || '-',
            }));
            const wb = XLSX.utils.book_new();
            const ws = XLSX.utils.json_to_sheet(data);
            const wscols = [
                { wch: 8 },
                { wch: 40 },
                { wch: 50 },
                { wch: 70 },
                { wch: 70 },
            ];
            ws['!cols'] = wscols;
            XLSX.utils.book_append_sheet(wb, ws, t("审查结果"));
            const wsrows = [
                { hpx: 24 },
            ];
            data.forEach((row) => {
                let maxLineCount = 1;
                const rowValues = Object.values(row);
                const getVisualLength = (str: string) => {
                    let len = 0;
                    for (let i = 0; i < str.length; i++) {
                        if (str.charCodeAt(i) > 255) {
                            len += 2.2;
                        }
                        else {
                            len += 1.1;
                        }
                    }
                    return len;
                };
                rowValues.forEach((val: any, colIndex) => {
                    if (!val)
                        return;
                    const text = String(val);
                    const colWidth = wscols[colIndex] ? wscols[colIndex].wch : 10;
                    const splitLines = text.split('\n');
                    let totalLines = 0;
                    splitLines.forEach(line => {
                        const vLen = getVisualLength(line);
                        const estimatedLines = Math.ceil(vLen / (colWidth * 0.95)) || 1;
                        totalLines += estimatedLines;
                    });
                    maxLineCount = Math.max(maxLineCount, totalLines);
                });
                const rowHeight = maxLineCount > 1 ? 20 + (maxLineCount - 1) * 18 : 20;
                wsrows.push({ hpx: rowHeight });
            });
            ws['!rows'] = wsrows;
            const range = XLSX.utils.decode_range(ws['!ref']!);
            for (let C = range.s.c; C <= range.e.c; ++C) {
                const address = XLSX.utils.encode_cell({ r: 0, c: C });
                if (!ws[address])
                    continue;
                ws[address].s = {
                    font: {
                        bold: true,
                        name: t("宋体"),
                    },
                    alignment: {
                        horizontal: 'center',
                        vertical: 'center',
                    }
                };
            }
            for (let R = range.s.r + 1; R <= range.e.r; ++R) {
                for (let C = range.s.c; C <= range.e.c; ++C) {
                    const address = XLSX.utils.encode_cell({ r: R, c: C });
                    if (!ws[address])
                        continue;
                    ws[address].s = {
                        font: {
                            name: t("宋体"),
                        },
                        alignment: {
                            horizontal: 'left',
                            vertical: 'center',
                            wrapText: true,
                        }
                    };
                }
            }
            const fileName = `${record.doc_name || t("文档")}_${t("审查结果")}.xlsx`;
            downloadWorkbook(wb, fileName);
        }
        catch (e) {
            message.error(t("导出失败"));
        }
        setLoading(false);
    };
    const handleViewItems = async (record: reviewRecordItem) => {
        if (!record.id)
            return;
        setLoading(true);
        setSelectedRecord(record);
        try {
            // 先调用接口获取最新详情，确认记录是否还存在
            const res = await getReviewRecordDetail({ id: record.id }, true);
            if (!res || res.code !== 200) {
                message.error(res?.msg || t("记录不存在或已被删除"));
                loadData(); // 刷新列表
                setLoading(false);
                return;
            }
            const detailResult = Array.isArray(res.data?.result) ? res.data?.result : [];
            const formattedData = detailResult.map((item: any, index: number) => ({
                ...item,
                tempId: `review-item-${index}`,
            }));
            setViewData(formattedData);
            setErrorMsg(res.data?.reason || record.reason || record.resaon || '');
            setViewModalOpen(true);
        }
        catch (e) {
            message.error(t("获取详情失败"));
        }
        setLoading(false);
    };
    const columns: ColumnsType<reviewRecordItem> = [
        {
            title: t("序号"),
            key: 'index',
            width: 70,
            align: 'left',
            render: (_: any, __: any, index: number) => index + 1,
        },
        {
            title: t("文档名称"),
            dataIndex: 'doc_name',
            key: 'doc_name',
            width: 190,
            ellipsis: true,
            align: 'left',
        },
        {
            title: t("审查规则名称"),
            dataIndex: 'rule_name',
            key: 'rule_name',
            width: 230,
            ellipsis: true,
            align: 'left',
        },
        {
            title: t("审查时间"),
            dataIndex: 'review_time',
            key: 'review_time',
            width: 160,
            align: 'left',
            render: (time: string | number) => dayjs(time).format('YYYY-MM-DD HH:mm:ss'),
        },
        {
            title: t("审查状态"),
            dataIndex: 'status',
            key: 'status',
            width: 120,
            render: (status: number) => {
                let tag;
                if (status === 2) {
                    tag = <Tag color="success">{t("完成")}</Tag>;
                }
                else if (status === 3) {
                    tag = <Tag color="error">{t("失败")}</Tag>;
                }
                else if (status === 0 || status === 1) {
                    tag = <Tag color="processing">{t("审查中")}</Tag>;
                }
                else {
                    tag = <Tag>{status}</Tag>;
                }
                return <div>{tag}</div>;
            },
        },
        {
            title: t("审查结果"),
            key: 'review_result',
            width: 210,
            align: 'left',
            render: (_: any, record: reviewRecordItem) => {
                return (<Space size={18}>
            {(record.status === 2 || record.status === 3) && (<>
                <Button type="link" size="small" onClick={() => handleViewItems(record)}>{t("查看")}</Button>
                {record.status === 2 && (<Button type="link" size="small" onClick={() => handleDownload(record)}>{t("下载")}</Button>)}
                <Popconfirm title={t("确定要删除这条审查记录吗？")} onConfirm={() => handleDelete(record)} okText={t("确定")} cancelText={t("取消")}>
                  <Button type="link" size="small" danger>{t("删除")}</Button>
                </Popconfirm>
              </>)}
          </Space>);
            },
        },
    ];
    return (<>
      <Helmet>
        <title>{t("审查记录-云笺文档")}</title>
      </Helmet>
      <PageTitle title={t("审查记录")}/>

      <div className="review-page">
        <div className="flex justify-between mb-[15px]">
          <Button type="primary" icon={<PlusOutlined />} onClick={handleAdd}>{t("添加审查")}</Button>
          <Button type="primary" loading={loading} onClick={() => {void loadData();}} icon={<RedoOutlined />}>{t("刷新")}</Button>
        </div>

        <div className="filter flex flex-wrap gap-[10px] mb-[15px]">
          <div className="flex items-center">
            <span style={{ fontSize: 15 }}>{t("文档名称：")}</span>
            <Input style={{ width: 250 }} placeholder={t("请输入文档名称")} value={filterObj.document_name} allowClear maxLength={DOCUMENT_NAME_MAX_LENGTH} showCount onChange={(e) => {
            setFilterObj({ ...filterObj, document_name: e.target.value });
            setPage(1);
        }}/>
          </div>
          <div className="flex items-center">
            <span style={{ fontSize: 15 }}>{t("规则名称：")}</span>
            <Input style={{ width: 220 }} placeholder={t("请输入规则名称")} value={filterObj.rule_name} allowClear maxLength={20} showCount onChange={(e) => {
            setFilterObj({ ...filterObj, rule_name: e.target.value });
            setPage(1);
        }}/>
          </div>
          <div className="flex items-center">
            <span style={{ fontSize: 15 }}>{t("审查状态：")}</span>
            <Select style={{ width: 180 }} placeholder={t("请选择状态")} value={filterObj.status} allowClear onChange={(value) => {
            setFilterObj({ ...filterObj, status: value });
            setPage(1);
        }} options={[
            { value: '', label: t("全部") },
            { value: 1, label: t("审查中") },
            { value: 2, label: t("完成") },
            { value: 3, label: t("失败") },
        ]}/>
          </div>
          <div className="flex items-center">
            <span style={{ fontSize: 15 }}>{t("审查时间：")}</span>
            <DatePicker.RangePicker style={{ width: 250 }} value={filterObj.review_time as any} onChange={(dates) => {
            setFilterObj({ ...filterObj, review_time: dates as any[] });
            setPage(1);
        }}/>
          </div>
        </div>

        <div>
          <Table className="review-records-table" scroll={{ x: 1030 }} size="middle" dataSource={dataSource} rowKey={(record: any) => record.id} bordered loading={loading} pagination={{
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
        }} columns={columns}/>
        </div>

        <RecordModal submitting={submitting} open={modalOpen} onCancel={() => setModalOpen(false)} onOk={handleModalOk}/>

        <Modal title={null} open={viewModalOpen} onCancel={() => setViewModalOpen(false)} footer={null} width={1000} maskClosable={false}>
          {selectedRecord?.status === 2 ? (<div style={{ padding: '0 0 20px' }}>
              <div style={sectionTitleStyle}>{t("审查建议列表")}</div>
              {viewData.length > 0 ? (<Table dataSource={viewData} columns={[
                    {
                        title: t("序号"),
                        key: 'index',
                        width: '7%',
                        align: 'center',
                        render: (_: any, __: any, index: number) => index + 1,
                    },
                    { title: t("章节名称"), dataIndex: 'chapter_title', key: 'chapter_title', width: '15%' },
                    {
                        title: t("规则信息"),
                        dataIndex: 'role_info',
                        key: 'role_info',
                        width: '20%',
                        render: (text: string) => <div style={{ whiteSpace: 'pre-wrap' }}>{text}</div>
                    },
                    {
                        title: t("文档内容"),
                        dataIndex: 'doc_content',
                        key: 'doc_content',
                        width: '25%',
                        render: (text: string) => <div style={{ whiteSpace: 'pre-wrap' }}>{text}</div>
                    },
                    {
                        title: t("修改建议"),
                        dataIndex: 'correcting_advice',
                        key: 'correcting_advice',
                        width: '33%',
                        render: (text: string) => <div style={{ whiteSpace: 'pre-wrap' }}>{text}</div>
                    },
                ]} pagination={false} rowKey="tempId" bordered scroll={{ y: 500 }}/>) : (
                  <div style={{ color: 'var(--color-body)', lineHeight: 1.7 }}>{t("经审查，未发现文档中存在违反审查规则的内容。")}</div>
                )}
            </div>) : null}

          {selectedRecord?.status === 3 && viewData.length > 0 ? (<div style={{ padding: '0 0 20px' }}>
              <div style={sectionTitleStyle}>{t("审查建议列表")}</div>
              <Table dataSource={viewData} columns={[
                {
                    title: t("序号"),
                    key: 'index',
                    width: '7%',
                    align: 'center',
                    render: (_: any, __: any, index: number) => index + 1,
                },
                { title: t("章节名称"), dataIndex: 'chapter_title', key: 'chapter_title', width: '15%' },
                {
                    title: t("规则信息"),
                    dataIndex: 'role_info',
                    key: 'role_info',
                    width: '20%',
                    render: (text: string) => <div style={{ whiteSpace: 'pre-wrap' }}>{text}</div>
                },
                {
                    title: t("文档内容"),
                    dataIndex: 'doc_content',
                    key: 'doc_content',
                    width: '25%',
                    render: (text: string) => <div style={{ whiteSpace: 'pre-wrap' }}>{text}</div>
                },
                {
                    title: t("修改建议"),
                    dataIndex: 'correcting_advice',
                    key: 'correcting_advice',
                    width: '33%',
                    render: (text: string) => <div style={{ whiteSpace: 'pre-wrap' }}>{text}</div>
                },
            ]} pagination={false} rowKey="tempId" bordered scroll={{ y: 500 }}/>
            </div>) : null}

          {selectedRecord?.status === 3 ? (<div style={{ padding: '0 0 20px', whiteSpace: 'pre-wrap' }}>
              <div style={sectionTitleStyle}>{t("失败原因")}</div>
              <div style={{ color: '#ff4d4f' }}>{errorMsg}</div>
            </div>) : null}
        </Modal>
      </div>
    </>);
};
export default ReviewRecords;

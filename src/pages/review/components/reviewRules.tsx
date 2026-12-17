import { t, useLanguage } from '@/local/i18n';
import React, { useEffect, useState } from 'react';
import { App, Table, Button, Space, Popconfirm, Input, DatePicker, Upload, Dropdown, Tooltip } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import type { MenuProps } from 'antd';
import { DeleteOutlined, EditOutlined, PlusOutlined, RedoOutlined, DownloadOutlined, UploadOutlined, DownOutlined } from '@ant-design/icons';
import { Helmet } from 'react-helmet-async';
import dayjs from 'dayjs';
import XLSX from 'xlsx-js-style';
import PageTitle from '@/common/pageTitle';
import RuleModal from './ruleModal';
import { getReviewRuleList, addReviewRule, editReviewRule, deleteReviewRule } from '@/api/review';
import type { reviewRuleItem } from '@/types/review';
import { downloadWorkbook } from '@/utils/xlsx';
import './reviewRules.less';
const ReviewRules: React.FC = () => {
    useLanguage();
    const { message } = App.useApp();
    const [loading, setLoading] = useState(false);
    const [dataSource, setDataSource] = useState<reviewRuleItem[]>([]);
    const [total, setTotal] = useState(0);
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(10);
    const [modalOpen, setModalOpen] = useState(false);
    const [editData, setEditData] = useState<reviewRuleItem | null>(null);
    const [filterObj, setFilterObj] = useState<any>({ name: '', created_at: null });
    useEffect(() => {
        loadData();
    }, [page, pageSize, filterObj]);
    const listRequestId = React.useRef(0);
    const loadData = async () => {
        const requestId = ++listRequestId.current;
        setLoading(true);
        try {
            const params: any = {
                page,
                pageSize,
                name: filterObj.name?.trim(),
            };
            if (filterObj.created_at && filterObj.created_at.length === 2) {
                params.created_at_start = dayjs(filterObj.created_at[0]).startOf('day').format('YYYY-MM-DD HH:mm:ss');
                params.created_at_end = dayjs(filterObj.created_at[1]).endOf('day').format('YYYY-MM-DD HH:mm:ss');
            }
            const res = await getReviewRuleList(params);
            if (requestId !== listRequestId.current)
                return;
            if (res && res.data) {
                setDataSource(res.data.list || []);
                setTotal(res.data.total_count || 0);
            }
        }
        catch (error) {
        }
        finally {
            if (requestId === listRequestId.current)
                setLoading(false);
        }
    };
    const handleAdd = () => {
        setEditData(null);
        setModalOpen(true);
    };
    const refreshReload = () => {
        loadData();
    };
    const handleEdit = (record: reviewRuleItem) => {
        setEditData(record);
        setModalOpen(true);
    };
    const handleDelete = async (id: string | number | undefined) => {
        if (!id)
            return;
        setLoading(true);
        try {
            const res = await deleteReviewRule(Number(id));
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
        finally {
            setLoading(false);
        }
    };
    const handleModalOk = async (values: any) => {
        setLoading(true);
        try {
            let res;
            if (editData) {
                res = await editReviewRule({
                    ...values,
                    id: editData.id,
                });
            }
            else {
                res = await addReviewRule(values);
            }
            if (res && (res as any).code === 200) {
                message.success(editData ? t("编辑成功") : t("添加成功"));
                setModalOpen(false);
                loadData();
            }
        }
        catch (error) {
        }
        finally {
            setLoading(false);
        }
    };
    const handleDownloadTemplate = () => {
        const templateData = [
            {
                [t("规则名称")]: t("代码规范综合示例"),
                [t("规则内容")]: t("1. 变量名应使用驼峰命名法（camelCase），避免使用单字符变量名。\n2. 单个函数的长度不应超过 50 行，过长的函数应拆分。\n3. 所有公共方法和类都必须包含 Javadoc 或类似的文档注释。\n4. 禁止捕获通用的 Exception 异常，应捕获具体的异常类型。"),
            },
        ];
        const ws = XLSX.utils.json_to_sheet(templateData);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, t("导入样板"));
        const wscols = [
            { wch: 30 },
            { wch: 70 },
        ];
        ws['!cols'] = wscols;
        const wsrows = [
            { hpx: 24 },
        ];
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
        templateData.forEach((row) => {
            let maxLineCount = 1;
            const rowValues = Object.values(row);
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
            const address = XLSX.utils.encode_cell({ r: 0, c: C }); // 第一行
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
        downloadWorkbook(wb, t("审查规则导入样板.xlsx"));
        message.success(t("样板下载成功"));
    };
    const handleExport = async (isAll: boolean = false) => {
        let exportData = dataSource;
        if (isAll) {
            setLoading(true);
            try {
                const params: any = {
                    page: 1,
                    pageSize: 0,
                    name: filterObj.name,
                };
                if (filterObj.created_at && filterObj.created_at.length === 2) {
                    params.created_at_start = dayjs(filterObj.created_at[0]).startOf('day').format('YYYY-MM-DD HH:mm:ss');
                    params.created_at_end = dayjs(filterObj.created_at[1]).endOf('day').format('YYYY-MM-DD HH:mm:ss');
                }
                const res = await getReviewRuleList(params);
                if (res && res.code === 200 && res.data?.list) {
                    exportData = res.data.list;
                }
                else {
                    message.error(res?.msg || t("导出失败"));
                    setLoading(false);
                    return;
                }
            }
            catch (error) {
                message.error(t("导出失败"));
                setLoading(false);
                return;
            }
            finally {
                setLoading(false);
            }
        }
        if (exportData.length === 0) {
            message.warning(t("暂无数据可导出"));
            return;
        }
        const data = exportData.map((item, index) => ({
            [t("序号")]: index + 1,
            [t("规则名称")]: item.name,
            [t("规则内容")]: item.content,
            [t("创建时间")]: item.created_at ? dayjs(item.created_at).format('YYYY-MM-DD HH:mm:ss') : '-',
            [t("更新时间")]: item.updated_at ? dayjs(item.updated_at).format('YYYY-MM-DD HH:mm:ss') : '-',
        }));
        const ws = XLSX.utils.json_to_sheet(data);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, t("审查规则"));
        const wscols = [
            { wch: 8 },
            { wch: 30 },
            { wch: 100 },
            { wch: 25 },
            { wch: 25 },
        ];
        ws['!cols'] = wscols;
        const wsrows = [
            { hpx: 24 },
        ];
        data.forEach((row) => {
            let maxLineCount = 1;
            const rowValues = Object.values(row);
            rowValues.forEach((val: any, colIndex) => {
                if (!val)
                    return;
                const text = String(val);
                const colWidth = wscols[colIndex] ? wscols[colIndex].wch : 10;
                const lines = Math.ceil(text.length / (colWidth || 10));
                const explicitLines = text.split('\n').length;
                maxLineCount = Math.max(maxLineCount, lines, explicitLines);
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
        const fileName = isAll
            ? t("审查规则.xlsx")
            : t("审查规则_第{page}页.xlsx").replace('{page}', String(page));
        downloadWorkbook(wb, fileName);
        message.success(t("导出成功"));
    };
    const exportItems: MenuProps['items'] = [
        {
            key: 'current',
            label: t("导出当前页"),
            onClick: () => handleExport(false),
        },
        {
            key: 'all',
            label: t("导出全部"),
            onClick: () => handleExport(true),
        },
    ];
    const handleImport = (file: File) => {
        const validExtensions = ['.xlsx', '.xls'];
        const fileExtension = file.name.slice(file.name.lastIndexOf('.')).toLowerCase();
        if (!validExtensions.includes(fileExtension)) {
            message.error(t("只支持 Excel 文档（.xlsx, .xls）"));
            return false;
        }
        const reader = new FileReader();
        reader.onload = async (e) => {
            const data = e.target?.result;
            const workbook = XLSX.read(data, { type: 'array' });
            const firstSheetName = workbook.SheetNames[0];
            const worksheet = workbook.Sheets[firstSheetName];
            const jsonData: any[] = XLSX.utils.sheet_to_json(worksheet);
            if (jsonData.length === 0) {
                message.error(t("文件中没有有效数据"));
                return;
            }
            setLoading(true);
            let successCount = 0;
            let failCount = 0;
            const resultData: any[] = [];
            for (const item of jsonData) {
                // 导入表头与界面语言无关，兼容两种语言导出的文件。
                const values = Object.fromEntries(Object.entries(item).map(([key, value]) => [key.trim().toLowerCase(), value]));
                const name = (values['规则名称'] || values['rule name'] || values['name'] || '').toString().trim();
                const content = (values['规则内容'] || values['rule content'] || values['content'] || '').toString().trim();
                let rowResult = '';
                if (!name || !content) {
                    rowResult = `${t("失败")}: ${!name ? t("规则名称") : t("规则内容")}${t("不能为空")}`;
                    failCount++;
                }
                else {
                    try {
                        const res: any = await addReviewRule({ name, content }, true);
                        if (res && res.code === 200) {
                            successCount++;
                            rowResult = t("成功");
                        }
                        else {
                            // 将“已存在”或其他业务错误均计入失败条数
                            failCount++;
                            rowResult = `${t("失败")}: ${res?.msg || t("服务器返回错误")}`;
                        }
                    }
                    catch (error: any) {
                        failCount++;
                        rowResult = `${t("失败")}: ${error?.message || t("接口调用异常")}`;
                    }
                }
                resultData.push({
                    [t("规则名称")]: name,
                    [t("规则内容")]: content,
                    [t("导入结果")]: rowResult,
                });
            }
            message.success(`${t("导入完成")}: ${t("成功")} ${successCount}, ${t("失败")} ${failCount}`);
            // 自动下载结果文件
            const ws = XLSX.utils.json_to_sheet(resultData);
            const wb = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(wb, ws, t("导入结果反馈"));
            // 设置简单的列宽
            const wscols = [
                { wch: 25 },
                { wch: 60 },
                { wch: 30 },
            ];
            ws['!cols'] = wscols;
            downloadWorkbook(wb, `${t("导入结果")}-${dayjs().format('YYYYMMDD_HHmmss')}.xlsx`);
            loadData();
            setLoading(false);
        };
        reader.readAsArrayBuffer(file);
        return false;
    };
    const formatContent = (content: string) => {
        const lines = String(content ?? '').split('\n');
        const displayLines = lines.slice(0, 7);
        const isTruncated = lines.length > 7;
        const displayText = (line: string) => (line === '' ? ' ' : line);
        const contentNode = (<ul style={{ margin: 0, paddingLeft: 0, listStyleType: 'none' }}>
        {displayLines.map((line, index) => (<li key={index} style={{
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                    width: '100%',
                    lineHeight: '24px',
                }}>
            {displayText(line)}
          </li>))}
        {isTruncated && (<li style={{ listStyleType: 'none', color: '#999' }}>...</li>)}
      </ul>);
        return (<Tooltip title={<div style={{ maxHeight: '400px', overflowY: 'auto' }}>
            <ul style={{ margin: 0, paddingLeft: 0, listStyleType: 'none' }}>
              {lines.map((line, index) => (<li key={index} style={{
                        color: '#333',
                        wordBreak: 'break-all',
                        lineHeight: '24px',
                        marginBottom: '4px',
                    }}>
                  {displayText(line)}
                </li>))}
            </ul>
          </div>} color="white" styles={{ body: { width: '600px' } }} mouseEnterDelay={0.5}>
        {contentNode}
      </Tooltip>);
    };
    const columns: ColumnsType<reviewRuleItem> = [
        {
            title: t("序号"),
            key: 'index',
            width: 70,
            align: 'left',
            render: (_: any, __: any, index: number) => index + 1,
        },
        {
            title: t("规则名称"),
            dataIndex: 'name',
            key: 'name',
            width: 170,
            ellipsis: true,
            align: 'left',
        },
        {
            title: t("规则内容"),
            dataIndex: 'content',
            key: 'content',
            width: 340,
            align: 'left',
            render: (content: string) => formatContent(content),
        },
        {
            title: t("创建时间"),
            dataIndex: 'created_at',
            key: 'created_at',
            width: 160,
            align: 'left',
            render: (time: string | number) => dayjs(time).format('YYYY-MM-DD HH:mm:ss'),
        },
        {
            title: t("更新时间"),
            dataIndex: 'updated_at',
            key: 'updated_at',
            width: 160,
            align: 'left',
            render: (time: string | number) => dayjs(time).format('YYYY-MM-DD HH:mm:ss'),
        },
        {
            title: t("操作"),
            key: 'action',
            className: 'review-table-actions',
            width: 190,
            align: 'left',
            fixed: 'right',
            render: (_: any, record: reviewRuleItem) => {
                const canOperate = true;
                return (<Space size="middle">
            <Button type="text" size="small" icon={<EditOutlined />} onClick={() => handleEdit(record)} disabled={!canOperate}>{t("编辑")}</Button>
            {canOperate ? (<Popconfirm title={t("确定删除该规则吗？")} onConfirm={() => handleDelete(record.id)} okText={t("确定")} cancelText={t("取消")} arrow={false} overlayClassName="review-delete-popconfirm">
                <Button type="text" size="small" danger icon={<DeleteOutlined />}>{t("删除")}</Button>
              </Popconfirm>) : (<Button type="text" size="small" danger icon={<DeleteOutlined />} disabled>{t("删除")}</Button>)}
          </Space>);
            },
        },
    ];
    return (<>
      <Helmet>
        <title>{t("审查规则-云笺文档")}</title>
      </Helmet>
      <PageTitle title={t("审查规则")}/>

      <div className="review-page">
        <div className="flex justify-between mb-[15px]">
          <Space>
            <Button type="primary" icon={<PlusOutlined />} onClick={handleAdd}>{t("添加规则")}</Button>
            <Upload accept=".xlsx, .xls" showUploadList={false} beforeUpload={handleImport}>
              <Button icon={<UploadOutlined />}>{t("导入")}</Button>
            </Upload>
            <Button icon={<DownloadOutlined />} onClick={handleDownloadTemplate}>{t("下载模版")}</Button>
            <Dropdown menu={{ items: exportItems }}>
              <Button style={{ display: 'inline-flex', alignItems: 'center' }}>
                <DownloadOutlined />
                <span style={{ marginLeft: 4 }}>{t("导出")}</span>
                <DownOutlined style={{ fontSize: 14, marginLeft: 4 }}/>
              </Button>
            </Dropdown>
          </Space>
          <Button type="primary" loading={loading} onClick={refreshReload} icon={<RedoOutlined />}>{t("刷新")}</Button>
        </div>

        <div className="filter flex flex-wrap gap-[10px] mb-[15px]">
          <div className="flex items-center">
            <span style={{ fontSize: 15 }}>{t("规则名称：")}</span>
            <Input style={{ width: 250 }} placeholder={t("请输入规则名称")} value={filterObj.name} allowClear showCount maxLength={20} onChange={(e) => {
            setFilterObj({ ...filterObj, name: e.target.value });
            setPage(1);
        }}/>
          </div>
          <div className="flex items-center">
            <span style={{ fontSize: 15 }}>{t("创建时间：")}</span>
            <DatePicker.RangePicker style={{ width: 250 }} value={filterObj.created_at} onChange={(dates) => {
            setFilterObj({ ...filterObj, created_at: dates });
            setPage(1);
        }}/>
          </div>
        </div>

        <div>
          <Table className="review-rules-table" scroll={{ x: 960 }} size="middle" dataSource={dataSource} rowKey={(record: any) => record.id} bordered loading={loading} pagination={{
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

        <RuleModal open={modalOpen} onCancel={() => setModalOpen(false)} onOk={handleModalOk} editData={editData}/>
      </div>
    </>);
};
export default ReviewRules;

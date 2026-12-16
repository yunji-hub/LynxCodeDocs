import { t, useLanguage } from '@/local/i18n';
import React from 'react';
import { Select, Input, DatePicker } from 'antd';
import { DOCUMENT_NAME_MAX_LENGTH } from '@/constants/document';
type filterProps = {
    loading: boolean;
    filterObj: Record<string, any>;
    setFilterObj: (obj: Record<string, any>) => void;
    setPage: (page: number) => void;
    showStatus?: boolean;
    nameLabel?: string;
};
const Filter: React.FC<filterProps> = ({ loading, filterObj, setFilterObj, setPage, showStatus = true, nameLabel = t("文档名称"), }) => {
    useLanguage();
    const documentStatus = [
        { id: 0, name: t("编辑中") },
        { id: 1, name: t("生成中") },
        { id: 2, name: t("完成") },
        { id: 4, name: t("失败") },
    ];
    return (<div className="flex justify-between items-center gap-[15px] mb-[15px] w-full">
      <div className="flex flex-wrap gap-[10px]">
        <div className="flex items-center">
          <span style={{ fontSize: 15 }}>{nameLabel}：</span>
          <Input style={{ width: 250 }} placeholder={`${t("请输入")} ${nameLabel}`} value={filterObj.name} allowClear showCount maxLength={DOCUMENT_NAME_MAX_LENGTH} onChange={(e) => {
            setFilterObj({ ...filterObj, name: e.target.value });
            setPage(1);
        }}/>
        </div>
        {showStatus && (<div className="flex items-center">
            <span style={{ fontSize: 15 }}>{t("文档状态：")}</span>
            <Select disabled={loading} style={{ width: 200 }} placeholder={t("请选择文档状态")} value={filterObj.status} onChange={(value) => {
                setPage(1);
                setFilterObj({ ...filterObj, status: value });
            }} allowClear showSearch filterOption={(input: any, option: any) => {
                return option.children.toLowerCase().indexOf(input.toLowerCase()) >= 0;
            }}>
              {documentStatus.map((item: any) => (<Select.Option key={item.id} value={item.id}>
                  {item.name}
                </Select.Option>))}
            </Select>
          </div>)}
        <div className="flex items-center">
          <span style={{ fontSize: 15 }}>{t("创建时间：")}</span>
          <DatePicker.RangePicker style={{ width: 250 }} value={filterObj.created_at} onChange={(dates) => {
            setPage(1);
            setFilterObj({ ...filterObj, created_at: dates });
        }} allowClear/>
        </div>
      </div>
    </div>);
};
export default Filter;

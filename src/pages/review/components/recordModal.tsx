import { t, useLanguage } from '@/local/i18n';
import React, { useEffect, useState } from 'react';
import { Modal, Form, Select, Typography, Divider } from 'antd';
import { getReviewRecordDocs, getReviewRecordRules } from '@/api/review';
import type { documentListItem } from '@/types/document';
import type { reviewRuleItem } from '@/types/review';
const { Text } = Typography;
type RecordModalProps = {
    open: boolean;
    submitting?: boolean;
    onCancel: () => void;
    onOk: (values: any) => void;
};
const RecordModal: React.FC<RecordModalProps> = ({ open, onCancel, onOk, submitting }) => {
    useLanguage();
    const [form] = Form.useForm();
    const [documentList, setDocumentList] = useState<any[]>([]);
    const [ruleList, setRuleList] = useState<any[]>([]);
    const [loading, setLoading] = useState(false);
    useEffect(() => {
        if (open) {
            form.resetFields();
            loadData();
        }
    }, [open, form]);
    const loadData = async () => {
        setLoading(true);
        try {
            const [docs, rules] = await Promise.all([
                getReviewRecordDocs(),
                getReviewRecordRules()
            ]);
            setDocumentList(docs || []);
            setRuleList(rules || []);
        }
        catch (error) {
        }
        finally {
            setLoading(false);
        }
    };
    const handleOk = async () => {
        try {
            const values = await form.validateFields();
            onOk(values);
        }
        catch (_error) { }
    };
    return (<Modal confirmLoading={submitting} title={t("添加审查")} open={open} onOk={handleOk} onCancel={onCancel} width={580} okText={t("开始审查")} cancelText={t("取消")} centered maskClosable={false}>
      <Divider style={{ margin: '16px 0 24px' }}/>

      <Form form={form} layout="vertical" autoComplete="off">
        <Form.Item label={t("选择文档")} name="doc_id" rules={[{ required: true, message: t("请选择要审查的文档") }]} extra={<Text type="secondary" style={{ fontSize: 14 }}>{t("选择需要进行审查的文档")}</Text>}>
          <Select placeholder={t("请选择文档")} loading={loading} showSearch size="large" filterOption={(input, option) => {
            const label = typeof option?.children === 'string' ? option.children : '';
            return label.toLowerCase().includes(input.toLowerCase());
        }} notFoundContent={loading ? t("加载中...") : t("暂无文档")}>
            {documentList.map((doc) => (<Select.Option key={doc.id} value={doc.id}>
                {doc.name}
              </Select.Option>))}
          </Select>
        </Form.Item>

        <Form.Item label={t("选择规则")} name="rule_ids" rules={[{ required: true, type: 'array', min: 1, message: t("请选择审查规则") }]} extra={<Text type="secondary" style={{ fontSize: 14 }}>{t("选择用于审查的规则标准")}</Text>}>
          <Select placeholder={t("请选择规则")} loading={loading} showSearch size="large" mode="multiple" allowClear maxTagCount="responsive" filterOption={(input, option) => {
            const label = typeof option?.children === 'string' ? option.children : '';
            return label.toLowerCase().includes(input.toLowerCase());
        }} notFoundContent={loading ? t("加载中...") : t("暂无规则")}>
            {ruleList.map((rule) => (<Select.Option key={rule.id} value={rule.id}>
                {rule.rule_name ?? rule.name}
              </Select.Option>))}
          </Select>
        </Form.Item>
      </Form>
    </Modal>);
};
export default RecordModal;

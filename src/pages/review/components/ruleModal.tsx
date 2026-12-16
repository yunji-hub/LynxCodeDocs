import { t, useLanguage } from '@/local/i18n';
import React, { useEffect } from 'react';
import { Modal, Form, Input, Space, Typography, Divider } from 'antd';
import { FileTextOutlined, UnorderedListOutlined } from '@ant-design/icons';
import type { reviewRuleItem } from '@/types/review';
const { TextArea } = Input;
const { Text } = Typography;
type RuleModalProps = {
    open: boolean;
    onCancel: () => void;
    onOk: (values: any) => void;
    editData?: reviewRuleItem | null;
};
const RuleModal: React.FC<RuleModalProps> = ({ open, onCancel, onOk, editData }) => {
    useLanguage();
    const [form] = Form.useForm();
    useEffect(() => {
        if (open && editData) {
            form.setFieldsValue({
                name: editData.name,
                content: editData.content,
            });
        }
        else if (open) {
            form.resetFields();
        }
    }, [open, editData, form]);
    const handleOk = async () => {
        try {
            const values = await form.validateFields();
            onOk(values);
        }
        catch (_error) { }
    };
    return (<Modal title={editData ? t("编辑规则") : t("添加规则")} open={open} onOk={handleOk} onCancel={onCancel} width={680} okText={t("确定")} cancelText={t("取消")} centered maskClosable={false}>
      <Divider style={{ margin: '16px 0 0' }}/>
      <style>{`
        .custom-textarea.ant-input-textarea-show-count::after {
          display: none !important;
        }
        .custom-textarea .ant-input-data-count {
          position: absolute;
          bottom: 8px;
          right: 12px;
          line-height: 1;
          margin-bottom: 0;
          background: #fff;
          padding: 0 4px;
          pointer-events: none;
          z-index: 2;
        }
        .custom-textarea textarea {
          padding-bottom: 24px !important;
        }
      `}</style>
      <Form form={form} layout="vertical" autoComplete="off" style={{ marginTop: 24 }}>
        <Form.Item label={t("规则名称")} name="name" rules={[
            { required: true, message: t("请输入规则名称") },
            { max: 20, message: t("规则名称不能超过20个字符") },
        ]}>
          <Input placeholder={t("请输入规则名称，例如：文档格式规范")} size="large" maxLength={20} showCount/>
        </Form.Item>

        <Form.Item label={t("规则内容")} name="content" rules={[
            { required: true, message: t("请输入规则内容") },
            { max: 2000, message: t("规则内容不能超过2000个字符") },
        ]} extra={<Text type="secondary" style={{ fontSize: 14 }}>{t("每行一条规则，将按有序列表展示")}</Text>}>
          <TextArea rows={10} placeholder={t("请输入规则内容，每行一条规则，例如：&#10;1. 文档标题必须清晰明确&#10;2. 章节结构层次分明&#10;3. 内容表述准确无误")} size="large" maxLength={2000} showCount style={{ resize: 'vertical' }} className="custom-textarea"/>
        </Form.Item>
      </Form>
    </Modal>);
};
export default RuleModal;

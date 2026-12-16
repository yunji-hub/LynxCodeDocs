import { t, useLanguage } from '@/local/i18n';
import React, { useState } from 'react';
import { Modal, Radio, Space } from 'antd';
type StartCreateModalProps = {
    open: boolean;
    onCancel: () => void;
    onConfirm: (mode: 'overwrite' | 'skip') => void;
};
const StartCreateModal: React.FC<StartCreateModalProps> = ({ open, onCancel, onConfirm }) => {
    useLanguage();
    const [mode, setMode] = useState<'overwrite' | 'skip'>('skip');
    const handleOk = () => {
        onConfirm(mode);
    };
    const handleCancel = () => {
        setMode('skip');
        onCancel();
    };
    return (<Modal title={t("开始创作")} open={open} onOk={handleOk} onCancel={handleCancel} okText={t("确认")} cancelText={t("取消")} width={480} centered maskClosable={false}>
      <div style={{ padding: '24px 0' }}>
        <div style={{
            marginBottom: 20,
            fontSize: 16,
            color: '#262626',
            fontWeight: 500
        }}>{t("请选择创作模式：")}</div>
        <Radio.Group value={mode} onChange={(e) => setMode(e.target.value)} style={{ width: '100%' }}>
          <Space direction="vertical" style={{ width: '100%', gap: 16 }}>
            <Radio value="skip" style={{
            padding: '12px 16px',
            border: '1px solid #d9d9d9',
            borderRadius: 6,
            width: '100%',
            margin: 0
        }}>
              <div>
                <div style={{ fontSize: 16, fontWeight: 500, marginBottom: 4 }}>{t("跳过原有")}</div>
                <div style={{ fontSize: 14, color: '#8c8c8c' }}>{t("保留已有内容，仅生成新章节")}</div>
              </div>
            </Radio>
            <Radio value="overwrite" style={{
            padding: '12px 16px',
            border: '1px solid #d9d9d9',
            borderRadius: 6,
            width: '100%',
            margin: 0
        }}>
              <div>
                <div style={{ fontSize: 16, fontWeight: 500, marginBottom: 4 }}>{t("覆盖原有")}</div>
                <div style={{ fontSize: 14, color: '#8c8c8c' }}>{t("重新生成所有内容，覆盖已有章节")}</div>
              </div>
            </Radio>
          </Space>
        </Radio.Group>
      </div>
    </Modal>);
};
export default StartCreateModal;

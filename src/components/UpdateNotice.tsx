import { useEffect, useState } from 'react';
import { Alert, Button, Modal, Progress, Space, Tag, Typography, theme } from 'antd';
import { ArrowRightOutlined, ExportOutlined, RocketOutlined } from '@ant-design/icons';
import { language, useLanguage } from '@/local/i18n';
import type { ClientUpdate } from '@/local/telemetry';

export default function UpdateNotice() {
    useLanguage();
    const en = language() === 'en';
    const { token } = theme.useToken();
    const [update, setUpdate] = useState<ClientUpdate | null>(null);
    const [busy, setBusy] = useState(false);
    const completed = update?.phase === 'completed';
    const percent = update?.totalBytes ? Math.min(100, Math.floor((update.receivedBytes || 0) * 100 / update.totalBytes)) : 0;
    const errors: Record<string, string> = en ? {
        release_unavailable: 'This version has not been published on GitHub Releases yet.',
        asset_missing: 'No installer for your system was found in this release.',
        network: 'Download failed. Check your network and try again.',
        save_failed: 'Could not save the installer. Check the folder permissions and disk space.',
        size_mismatch: 'The download is incomplete. Please try again.',
        digest_mismatch: 'The installer could not be verified. Please try again.',
        download_stopped: 'The download was interrupted. You can try again.',
    } : {
        release_unavailable: 'GitHub Releases 尚未发布此版本，请稍后再试。',
        asset_missing: '此版本尚未上传适合当前系统的安装包。',
        network: '下载失败，请检查网络后重试。',
        save_failed: '无法保存安装包，请检查目录权限和磁盘空间。',
        size_mismatch: '安装包下载不完整，请重新下载。',
        digest_mismatch: '安装包校验未通过，请重新下载。',
        download_stopped: '下载已中断，可重新尝试。',
    };
    useEffect(() => {
        const bridge = window.openCore;
        if (!bridge?.onUpdate || !bridge.getUpdate) return;
        let active = true;
        let received = false;
        const remove = bridge.onUpdate(value => { received = true; if (active) setUpdate(value); });
        void bridge.getUpdate().then(value => { if (active && !received) setUpdate(value); }).catch(() => {});
        return () => { active = false; remove(); };
    }, []);
    const later = () => {
        if (busy) return;
        setUpdate(null);
        void window.openCore?.updateAction('later').catch(() => {});
    };
    const download = async () => {
        setBusy(true);
        try {
            if (completed) {
                if (await window.openCore?.updateAction('show-file')) {
                    setUpdate(null);
                    void window.openCore?.updateAction('later').catch(() => {});
                }
                else setUpdate(value => value && ({...value, phase: 'failed', error: 'save_failed'}));
            } else await window.openCore?.updateAction('download');
        } catch {
            setUpdate(value => value && ({...value, phase: 'failed', error: 'network'}));
        } finally { setBusy(false); }
    };
    return <Modal open={!!update} centered width={500} title={null} footer={null} onCancel={later}
        maskClosable={false} keyboard={!busy} closable={!busy} styles={{ content: { padding: 28, borderRadius: 16 } }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 22 }}>
            <div style={{ width: 52, height: 52, borderRadius: 14, display: 'grid', placeItems: 'center', background: token.colorPrimaryBg, color: token.colorPrimary, fontSize: 25 }}><RocketOutlined /></div>
            <div><Typography.Text type="secondary" style={{ fontSize: 12 }}>LynxCodeDocs</Typography.Text>
                <Typography.Title level={3} style={{ margin: '2px 0 0', fontSize: 22 }}>{completed ? (en ? 'Download complete' : '下载完成') : (en ? 'A new version is ready' : '发现新版本')}</Typography.Title></div>
        </div>
        <Space size={10} style={{ marginBottom: 22 }}>
            <Typography.Text type="secondary">v{update?.currentVersion}</Typography.Text>
            <ArrowRightOutlined style={{ color: token.colorTextQuaternary }} />
            <Tag bordered={false} color="processing" style={{ margin: 0, padding: '3px 12px', borderRadius: 20, color: token.colorPrimary, background: token.colorPrimaryBg, fontWeight: 600 }}>v{update?.version}</Tag>
        </Space>
        <div style={{ padding: '16px 18px', background: token.colorFillAlter, border: `1px solid ${token.colorBorderSecondary}`, borderRadius: 10 }}>
            <Typography.Text strong>{en ? "What's new" : '更新内容'}</Typography.Text>
            <div data-testid="update-notes" style={{ marginTop: 10, maxHeight: 220, overflowY: 'auto', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', lineHeight: 1.8, color: token.colorTextSecondary }}>
                {update?.notes.trim() || (en ? 'Visit GitHub Releases to see what is new.' : '前往 GitHub Releases 查看本次更新详情。')}
            </div>
        </div>
        {(busy || completed) && <div style={{ marginTop: 16 }}>
            <Progress percent={percent} status={completed ? 'success' : 'active'} strokeColor={completed ? token.colorSuccess : token.colorPrimary} />
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>{update?.phase === 'preparing' ? (en ? 'Preparing your installer…' : '正在获取安装包…') : completed ? (en ? 'Open the folder and run the installer to update.' : '安装包已保存，打开文件夹后运行安装即可更新。') : `${((update?.receivedBytes || 0) / 1048576).toFixed(1)} / ${((update?.totalBytes || 0) / 1048576).toFixed(1)} MB`}</Typography.Text>
        </div>}
        {update?.error && <Alert type="error" showIcon message={errors[update.error] || errors.network} style={{ marginTop: 16 }} />}
        <Typography.Paragraph type="secondary" style={{ fontSize: 12, margin: '14px 0 24px' }}>{en ? 'Download the installer directly from GitHub Releases.' : '安装包直接从 GitHub Releases 下载。'}</Typography.Paragraph>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            {busy ? <Button size="large" onClick={() => void window.openCore?.updateAction('cancel').catch(() => {})}>{en ? 'Cancel download' : '取消下载'}</Button> : <Button size="large" onClick={later}>{completed ? (en ? 'Done' : '完成') : (en ? 'Later' : '稍后再说')}</Button>}
            <Button size="large" type="primary" icon={<ExportOutlined />} loading={busy} onClick={() => void download()}>{completed ? (en ? 'Open folder' : '打开文件夹') : busy ? (en ? 'Downloading' : '下载中') : (en ? 'Download now' : '立即下载')}</Button>
        </div>
    </Modal>;
}

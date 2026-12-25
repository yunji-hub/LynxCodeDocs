import { reportClientError } from '@/local/telemetry';
import React, { useState } from 'react';
import { App as AntdApp, ConfigProvider, theme as antdTheme } from 'antd';
import zhCN from 'antd/locale/zh_CN';
import enUS from 'antd/locale/en_US';
import { language, t, useLanguage } from '@/local/i18n';
import { Helmet } from 'react-helmet-async';
import { ErrorBoundary } from '@/common/errorBoundary';
import AntdAppBridge from '@/common/antdAppBridge';
import { ErrorFallback } from '@/common/errorBoundary/ErrorFallback';
import Router from '@/routes';
import UpdateNotice from '@/components/UpdateNotice';
import './app.css';
import { useColorMode } from '@/local/appearance';
import './dark.css';
function App() {
    useLanguage();
    const dark = useColorMode() === 'dark';
    const [hasError, setHasError] = useState(false);
    const onError = (error: any) => {
        reportClientError('render', error);
        setHasError(true);
    };
    const onReset = () => {
        setHasError(false);
    };
    return (<ConfigProvider locale={language() === 'en' ? enUS : zhCN} theme={{
            algorithm: dark ? antdTheme.darkAlgorithm : antdTheme.defaultAlgorithm,
            token: {
                colorPrimary: '#6366f1',
                colorInfo: '#6366f1',
                colorSuccess: '#10b981',
                colorWarning: '#f59e0b',
                colorError: '#ef4444',
                colorText: dark ? '#d5d8e0' : '#374151',
                colorTextHeading: dark ? '#f1f3f5' : '#111827',
                colorTextSecondary: dark ? '#9ca3af' : '#6b7280',
                colorBgLayout: dark ? '#111318' : '#f2f4f8',
                colorBorder: dark ? '#343841' : '#e5e7eb',
                colorBgContainer: dark ? '#1b1e25' : '#ffffff',
                colorBgElevated: dark ? '#22262e' : '#ffffff',
                borderRadius: 8,
            },
        }}>
      <Helmet>
        <title>{t("云笺文档")}</title>
      </Helmet>

      <AntdApp>
        <AntdAppBridge />
        <UpdateNotice />
        <ErrorBoundary fallbackRender={(fallbackProps: any) => <ErrorFallback {...fallbackProps}/>} onError={onError} onReset={onReset}>
          <Router />
        </ErrorBoundary>
      </AntdApp>
    </ConfigProvider>);
}
export default App;

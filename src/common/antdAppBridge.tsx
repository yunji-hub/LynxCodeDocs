import { useLanguage } from '@/local/i18n';
import React from 'react';
import { App } from 'antd';

import { bindAntdApp } from '@/utils/antdApp';

const AntdAppBridge: React.FC = () => {
    useLanguage();
  const { message, notification, modal } = App.useApp();

  bindAntdApp({
    message,
    notification,
    modal,
  });

  return null;
};

export default AntdAppBridge;

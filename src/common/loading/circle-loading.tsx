import { useLanguage } from '@/local/i18n';
import React from 'react';
import { Spin } from 'antd';

const CircleLoading: React.FC = () => {
    useLanguage();
  return (
    <div className="flex h-full items-center justify-center">
      <Spin size="large" />
    </div>
  );
};

export default CircleLoading;

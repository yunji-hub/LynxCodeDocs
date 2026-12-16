import { useLanguage } from '@/local/i18n';
import React from 'react';
import { Layout } from 'antd';
import Content from './components/content';
import SiderLeft from './components/sider';

const LayoutPage: React.FC = () => {
    useLanguage();
  return (
    <Layout className="main-layout w-screen h-screen">
      <SiderLeft />
      <Layout className="layout-content-wrap">
        <Content />
      </Layout>
    </Layout>
  );
};

export default LayoutPage;

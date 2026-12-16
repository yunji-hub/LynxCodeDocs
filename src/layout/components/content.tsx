import { useLanguage } from '@/local/i18n';
import React from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Layout } from 'antd';

const { Content } = Layout;
const ContentCompoent = () => {
    useLanguage();
  const location = useLocation();
  const isDocumentEdit = location.pathname.startsWith('/document/edit/');

  return (
    <Content
      className={`app-content overflow-x-hidden overflow-y-auto ${isDocumentEdit ? '' : 'p-[18px]'}`}
      style={{ scrollbarGutter: 'stable' }}
    >
      <div className={`min-h-full ${isDocumentEdit ? '' : 'app-content-panel px-[18px] pb-[18px]'}`}>
        <Outlet />
      </div>
    </Content>
  );
};

export default ContentCompoent;

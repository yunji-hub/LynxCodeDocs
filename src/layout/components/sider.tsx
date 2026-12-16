import React from 'react';
import { Layout, Menu } from 'antd';
import { FileSearchOutlined, FileTextOutlined, ProfileOutlined } from '@ant-design/icons';
import { useLocation, useNavigate } from 'react-router-dom';
import routes from '@/routes/routes/base';
import { t, useLanguage } from '@/local/i18n';
import Settings from './settings';
import './slder.less';
const icons:Record<string,React.ReactNode> = {document:<FileTextOutlined/>,review_rules:<FileSearchOutlined/>,review_records:<ProfileOutlined/>};
export default function Sider(){
    useLanguage();
 const location=useLocation();const navigate=useNavigate();
 const items=routes.filter(r=>!r.meta?.hideInMenu).map(r=>({key:r.path!,label:t(String(r.meta?.label)),icon:icons[r.meta?.icon as string]}));
 return <Layout.Sider className="custom-sider" trigger={null} width={180}><div className="app-sider-brand"><span className="app-brand-mark"><svg viewBox="12 9 315 102" role="img" aria-label={t('云笺文档')} className="app-header-brand-logo" preserveAspectRatio="xMidYMid meet"><image href="./logo.png" x="0" y="0" width="333" height="120"/></svg></span></div><nav className="app-sider-navigation"><Menu mode="inline" items={items} selectedKeys={[location.pathname.startsWith('/document')?'/document':location.pathname]} onClick={({key})=>navigate(key)} className="customer-sider-menu"/></nav><div className="app-sider-footer"><Settings/></div></Layout.Sider>;
}

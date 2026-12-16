import { t, useLanguage } from '@/local/i18n';
import React from 'react';
import { Divider } from 'antd';
type PageTitleProps = {
    title?: string;
    subTitle?: string;
};
const PageTitle: React.FC<PageTitleProps> = ({ title, subTitle }: PageTitleProps) => {
    useLanguage();
    return (<>
      <div className="flex h[40px] leading-[40px] box-border items-center gap-[8px] py-[5px]">
        <div className="w-[4px] h-[20px] bg-sky-400"></div>
        <div className="text-[17px] font-bold">{title}</div>
        {subTitle && <div className="text-[16px]">{t("首页")}</div>}
      </div>
      <Divider style={{ margin: '0px 0px 15px' }}/>
    </>);
};
export default PageTitle;

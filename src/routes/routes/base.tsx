import { t } from '@/local/i18n';
import { RouteItem } from '@/types/route';
import { lazyLoad } from '../utils';
import DocumentModule from '@/pages/document';
import DocumentEditModule from '@/pages/document/edit';
import ReviewRulesModule from '@/pages/review/components/reviewRules';
import ReviewRecordsModule from '@/pages/review/components/reviewRecords';
const subRoutes: RouteItem[] = [
    {
        path: '/document',
        element: lazyLoad(DocumentModule),
        meta: {
            label: "文档生成",
            icon: 'document',
            key: '/document',
        },
    },
    {
        path: '/document/edit/:id',
        element: lazyLoad(DocumentEditModule),
        meta: {
            label: "编辑文档",
            key: '/document/edit/:id',
            hideInMenu: true,
        },
    },
    {
        path: '/review/rules',
        element: lazyLoad(ReviewRulesModule),
        meta: {
            label: "审查规则",
            icon: 'review_rules',
            key: '/review/rules',
        },
    },
    {
        path: '/review/records',
        element: lazyLoad(ReviewRecordsModule),
        meta: {
            label: "审查记录",
            icon: 'review_records',
            key: '/review/records',
        },
    },
];
export default subRoutes;

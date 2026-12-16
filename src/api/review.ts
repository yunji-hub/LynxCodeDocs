import { t } from '@/local/i18n';
import localService from '@/local/service';
import { antdMessage } from '@/utils/antdApp';
import type { reviewRuleListReq, reviewRuleListRes, addReviewRuleReq, addReviewRuleRes, editReviewRuleReq, editReviewRuleRes, reviewRecordListReq, reviewRecordListRes, addReviewRecordReq, addReviewRecordRes, reviewRecordDetailReq, reviewRecordDetailRes, } from '@/types/review';
export enum reviewApi {
    reviewRuleList = 'review/rule/list',
    addReviewRule = 'review/rule/add',
    editReviewRule = 'review/rule/edit',
    deleteReviewRule = 'review/rule/delete',
    reviewRecordList = 'review/record/list',
    addReviewRecord = 'review/record/add',
    reviewRecordDetail = 'review/record/detail',
    reviewRecordDocs = 'review/record/docs',
    reviewRecordRules = 'review/record/rules',
    deleteReviewRecord = 'review/record/delete'
}
export const getReviewRuleList = async (obj: reviewRuleListReq): Promise<reviewRuleListRes | null> => {
    const res = await localService.get<reviewRuleListRes>(reviewApi.reviewRuleList, { params: obj });
    const { code, data, msg } = res;
    if (code === 200) {
        return res;
    }
    else {
        antdMessage.error(msg);
        return null;
    }
};
export const addReviewRule = async (obj: addReviewRuleReq, hideMessage?: boolean): Promise<addReviewRuleRes | null> => {
    try {
        const res = await localService.post<addReviewRuleRes>(reviewApi.addReviewRule, obj);
        const { code, msg } = res;
        if (code === 200) {
            return res;
        }
        if (!hideMessage) {
            antdMessage.error(msg || t("添加失败"));
        }
        return res;
    }
    catch (error: any) {
        if (!hideMessage) {
            antdMessage.error(error?.msg || error?.message || t("添加失败"));
        }
        return null;
    }
};
export const editReviewRule = async (obj: editReviewRuleReq): Promise<editReviewRuleRes | null> => {
    try {
        const res = await localService.post<editReviewRuleRes>(reviewApi.editReviewRule, obj);
        const { code, msg } = res;
        if (code === 200) {
            return res;
        }
        antdMessage.error(msg || t("编辑失败"));
        return res;
    }
    catch (error: any) {
        antdMessage.error(error?.msg || error?.message || t("编辑失败"));
        return null;
    }
};
export const deleteReviewRule = async (id: number): Promise<any> => {
    const res = await localService.post(reviewApi.deleteReviewRule, { id });
    const { code, msg } = res as any;
    if (code === 200) {
        return res;
    }
    else {
        antdMessage.error(msg);
        return null;
    }
};
export const getReviewRecordDetail = async (obj: reviewRecordDetailReq, hideMessage?: boolean): Promise<reviewRecordDetailRes | null> => {
    const res = await localService.get<reviewRecordDetailRes>(reviewApi.reviewRecordDetail, { params: obj });
    const { code, data, msg } = res;
    if (code === 200) {
        return res;
    }
    else {
        if (!hideMessage) {
            antdMessage.error(msg);
        }
        return res;
    }
};
export const getReviewRecordList = async (obj: reviewRecordListReq): Promise<reviewRecordListRes | null> => {
    const res = await localService.get<reviewRecordListRes>(reviewApi.reviewRecordList, { params: obj });
    const { code, data, msg } = res;
    if (code === 200) {
        return res;
    }
    else {
        antdMessage.error(msg);
        return null;
    }
};
export const addReviewRecord = async (obj: addReviewRecordReq): Promise<addReviewRecordRes | null> => {
    const res = await localService.post<addReviewRecordRes>(reviewApi.addReviewRecord, obj);
    const { code, data, msg } = res;
    if (code === 200) {
        return res;
    }
    else {
        antdMessage.error(msg);
        return res;
    }
};
export const getReviewRecordDocs = async (): Promise<any> => {
    const res = await localService.get(reviewApi.reviewRecordDocs);
    const { code, data, msg } = res as any;
    if (code === 200) {
        return data;
    }
    else {
        antdMessage.error(msg);
        return [];
    }
};
export const getReviewRecordRules = async (): Promise<any> => {
    const res = await localService.get(reviewApi.reviewRecordRules);
    const { code, data, msg } = res as any;
    if (code === 200) {
        return data;
    }
    else {
        antdMessage.error(msg);
        return [];
    }
};
export const deleteReviewRecord = async (id: number | string): Promise<any> => {
    const res = await localService.post(reviewApi.deleteReviewRecord, { id });
    const { code, msg } = res as any;
    if (code === 200) {
        return res;
    }
    else {
        antdMessage.error(msg);
        return null;
    }
};

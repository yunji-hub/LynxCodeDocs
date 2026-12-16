import { beginGeneration } from '@/local/generationGuard';
import { t } from '@/local/i18n';
import localService from '@/local/service';
import { antdMessage } from '@/utils/antdApp';
import { normalizeDocumentName } from '@/constants/document';
import type { documentListReq, documentListRes, addDocumentReq, addDocumentRes, editDocumentReq, editDocumentRes, deleteDocumentReq, deleteDocumentRes, copyDocumentReq, copyDocumentRes, getDocumentDetailReq, getDocumentDetailRes, documentReferenceListReq, documentReferenceListRes, uploadReferenceRes, aiAssistantReq, docTemplateListReq, docTemplateListRes, templateUploadReq } from '@/types/document';
export enum documentApi {
    documentList = 'document/list',
    addDocument = 'document/add',
    editDocument = 'document/edit',
    deleteDocument = 'document/delete',
    copyDocument = 'document/copy',
    documentDetail = 'document/detail',
    referenceList = 'document/reference_list',
    uploadReference = 'document/upload_reference',
    saveReference = 'document/save_reference',
    getReference = 'document/get_reference',
    deleteReference = 'document/delete_reference',
    downloadReference = 'document/download_reference',
    exportDocument = 'document/export',
    aiAssistant = 'document/ai_assistant',
    generateCatalog = 'document/generate_catalog',
    generateCatalogSteps = 'document/generate_catalog_steps',
    templateList = 'document/template/list',
    addTemplate = 'document/template/add',
    deleteTemplate = 'document/template/delete',
    downloadTemplate = 'document/template/download',
    editTemplate = 'document/template/edit'
}
const fileToBase64 = (file: File): Promise<string> => new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(String(r.result)); r.onerror = () => reject(r.error); r.readAsDataURL(file); });
const readStreamResponse = async (response: Response, onProgress: (chunk: string) => void): Promise<void> => {
    const reader = response.body?.getReader();
    if (!reader) {
        return;
    }
    const decoder = new TextDecoder('utf-8');
    while (true) {
        const { done, value } = await reader.read();
        if (done) {
            break;
        }
        onProgress(decoder.decode(value, { stream: true }));
    }
};
export const downloadLocalFile = async (url: string, name: string): Promise<boolean> => {
    if (!url.startsWith('data:') && !url.startsWith('blob:'))
        throw new Error('Invalid local file');
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    return true;
};
export const getDocumentList = async (obj: documentListReq): Promise<documentListRes | null> => {
    const res = await localService.get<documentListRes>(documentApi.documentList, { params: obj });
    const { code, msg } = res;
    if (code === 200) {
        return res;
    }
    else {
        antdMessage.error(msg);
        return null;
    }
};
export const aiAssistant = async (obj: aiAssistantReq, onProgress: (chunk: string) => void): Promise<void> => {
    const response = await localService.stream({
        url: documentApi.aiAssistant,
        method: 'POST',
        data: obj,
        headers: {
            'Content-Type': 'application/json',
        },
    });
    await readStreamResponse(response, onProgress);
};
export const getDocumentReferenceList = async (obj: documentReferenceListReq): Promise<documentReferenceListRes | null> => {
    const res = await localService.get<documentReferenceListRes>(documentApi.referenceList, { params: obj });
    const { code, msg } = res;
    if (code === 200) {
        return res;
    }
    else {
        antdMessage.error(msg);
        return null;
    }
};
export const addDocument = async (obj: addDocumentReq): Promise<addDocumentRes | null> => {
    try {
        const payload = obj.name === undefined ? obj : { ...obj, name: normalizeDocumentName(obj.name) };
        const res = await localService.post<addDocumentRes>(documentApi.addDocument, payload);
        const { code, msg } = res;
        if (code === 200) {
            return res;
        }
        antdMessage.error(msg || t("创建失败"));
        return null;
    }
    catch (error: any) {
        antdMessage.error(error?.msg || error?.message || t("创建失败"));
        return null;
    }
};
export const generateAllDocument = async (doc_id: number | string, mode: 'skip' | 'overwrite', chapter_ids: (number | string)[] = [], instruction: string = ''): Promise<void> => {
    const finish = beginGeneration();
    try {
    const payload = { doc_id, mode, chapter_ids, instruction };
    await localService.stream({
        url: 'document/generate_all',
        method: 'POST',
        data: payload,
        headers: {
            'Content-Type': 'application/json',
        },
    });
    } finally { finish(); }
};
export const generateCatalog = async (payload: {
    id?: string | number;
    name: string;
    requirement: string;
    reference_id?: string | number;
}, onProgress: (chunk: string) => void): Promise<void> => {
    const response = await localService.stream({
        url: documentApi.generateCatalog,
        method: 'POST',
        data: payload,
        headers: {
            'Content-Type': 'application/json',
        },
    });
    await readStreamResponse(response, onProgress);
};
export const generateCatalogSteps = async (payload: {
    name: string;
    template_id?: string | number;
    req_desc?: string;
    req_info?: string;
    requirement: string;
    reference_id?: string | number;
}, onProgress: (chunk: string) => void): Promise<void> => {
    const response = await localService.stream({
        url: documentApi.generateCatalogSteps,
        method: 'POST',
        data: payload,
        headers: {
            'Content-Type': 'application/json',
        },
    });
    await readStreamResponse(response, onProgress);
};
export const generateDocumentContent = async (payload: {
    doc_id: string | number;
    chapter_id: number;
    instruction: string;
}, onProgress: (chunk: string) => void): Promise<void> => {
    const response = await localService.stream({
        url: 'document/generate_content',
        method: 'POST',
        data: payload,
        headers: {
            'Content-Type': 'application/json',
        },
    });
    await readStreamResponse(response, onProgress);
};
export const editDocument = async (obj: editDocumentReq): Promise<editDocumentRes | null> => {
    try {
        const payload = obj.name === undefined ? obj : { ...obj, name: normalizeDocumentName(obj.name) };
        const res = await localService.post<editDocumentRes>(documentApi.editDocument, payload);
        const { code, msg } = res;
        if (code === 200) {
            return res;
        }
        antdMessage.error(msg || t("修改失败"));
        return null;
    }
    catch (error: any) {
        antdMessage.error(error?.msg || error?.message || t("修改失败"));
        return null;
    }
};
export const updateDocumentCatalogStatus = async (id: string | number, name: string): Promise<boolean> => {
    const res = await localService.post<any>(documentApi.editDocument, {
        id,
        chapter: 1,
        name: normalizeDocumentName(name),
    });
    return res?.code === 200;
};
export const deleteDocument = async (obj: deleteDocumentReq): Promise<deleteDocumentRes | null> => {
    const res = await localService.post<deleteDocumentRes>(documentApi.deleteDocument, obj);
    const { code, msg } = res;
    if (code === 200) {
        return res;
    }
    else {
        antdMessage.error(msg);
        return null;
    }
};
export const copyDocument = async (obj: copyDocumentReq): Promise<copyDocumentRes | null> => {
    const res = await localService.post<copyDocumentRes>(documentApi.copyDocument, obj);
    const { code, msg } = res;
    if (code === 200) {
        return res;
    }
    else {
        antdMessage.error(msg);
        return null;
    }
};
export const getDocumentDetail = async (obj: getDocumentDetailReq): Promise<getDocumentDetailRes | null> => {
    const res = await localService.get<getDocumentDetailRes>(documentApi.documentDetail, { params: obj });
    const { code, msg } = res;
    if (code === 200) {
        return res;
    }
    else {
        antdMessage.error(msg);
        return null;
    }
};
export const uploadReference = async (doc_id: string, file: File): Promise<uploadReferenceRes | null> => {
    const payload = {
        doc_id,
        file_name: file.name,
        content_type: file.type || 'application/octet-stream',
        file_content: await fileToBase64(file),
    };
    const res = await localService.post<uploadReferenceRes>(documentApi.uploadReference, payload);
    const { code, msg } = res;
    if (code === 200) {
        return res;
    }
    else {
        antdMessage.error(msg);
        return null;
    }
};
export const saveReference = async (doc_id: string | number, references: any[], reference_type: number = 1): Promise<any> => {
    const res = await localService.post<any>(documentApi.saveReference, {
        doc_id,
        references,
        reference_type
    });
    const { code, msg } = res;
    if (code === 200) {
        return res;
    }
    else {
        antdMessage.error(msg);
        return null;
    }
};
export const getDocumentReference = async (doc_id: string | number, reference_type: number = 0): Promise<any> => {
    const res = await localService.get<any>(documentApi.getReference, { params: { id: doc_id, reference_type } });
    const { code, msg } = res;
    if (code === 200) {
        return res;
    }
    else {
        antdMessage.error(msg);
        return null;
    }
};
export const deleteReference = async (id: string | number): Promise<any> => {
    const res = await localService.post<any>(documentApi.deleteReference, { id });
    const { code, msg } = res;
    if (code === 200) {
        return res;
    }
    else {
        antdMessage.error(msg);
        return null;
    }
};
export const downloadReference = async (id: string | number): Promise<any> => {
    const res = await localService.get<any>(documentApi.downloadReference, { params: { id } });
    const { code, msg } = res;
    if (code === 200) {
        return res;
    }
    else {
        antdMessage.error(msg);
        return null;
    }
};
export const exportDocument = async (doc_id: string, format: 'word' | 'pdf' = 'word', chapter_html_map?: Record<string, string>): Promise<{
    blob: Blob;
    fileName: string;
} | null> => {
    const { exportLocalDocument } = await import('@/local/export');
    return exportLocalDocument(doc_id, format, chapter_html_map);
};
export const getTemplateList = async (params: docTemplateListReq): Promise<docTemplateListRes | null> => {
    const res = await localService.get<docTemplateListRes>(documentApi.templateList, { params });
    if (res.code === 200) {
        return res;
    }
    else {
        antdMessage.error(res.msg);
        return null;
    }
};
export const addTemplate = async (payload: templateUploadReq): Promise<any> => {
    try {
        const res = await localService.post<any>(documentApi.addTemplate, payload);
        if (res.code === 200) {
            return res;
        }
        antdMessage.error(res.msg || t("上传失败"));
        return null;
    }
    catch (error: any) {
        antdMessage.error(error?.msg || error?.message || t("上传失败"));
        return null;
    }
};
export const deleteTemplate = async (id: string | number): Promise<any> => {
    try {
        const res = await localService.post<any>(documentApi.deleteTemplate, { id });
        if (res.code === 200) {
            return res;
        }
        antdMessage.error(res.msg || t("删除失败"));
        return null;
    }
    catch (error: any) {
        antdMessage.error(error?.msg || error?.message || t("删除失败"));
        return null;
    }
};
export const downloadTemplate = async (id: string | number): Promise<any> => {
    const res = await localService.get<any>(documentApi.downloadTemplate, { params: { id } });
    if (res.code === 200) {
        return res;
    }
    else {
        antdMessage.error(res.msg);
        return null;
    }
};
export const editTemplate = async (payload: templateUploadReq): Promise<any> => {
    try {
        const res = await localService.post<any>(documentApi.editTemplate, payload);
        if (res.code === 200) {
            return res;
        }
        antdMessage.error(res.msg || t("修改失败"));
        return null;
    }
    catch (error: any) {
        antdMessage.error(error?.msg || error?.message || t("修改失败"));
        return null;
    }
};

export { parseLocalDocumentFile as parseDocumentFile } from '@/local/parse';

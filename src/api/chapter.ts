import localService from '@/local/service';
import { antdMessage } from '@/utils/antdApp';

export interface ApiResponse<T = any> {
  code: number;
  msg: string;
  data: T;
}

export interface saveChapterReq {
  doc_id: string | number;
  tree_data: any[];
}

export interface saveChapterContentReq {
  chapter_id: string | number;
  content: string;
}

export interface getChapterTreeReq {
  doc_id: string | number;
}

export interface getChapterDetailReq {
  chapter_id: string | number;
}

export const saveChapter = async (obj: saveChapterReq) => {
  const res = await localService.post<ApiResponse>('chapter/save', obj);
  const { code, msg } = res;
  if (code === 200) {
    return res;
  } else {
    antdMessage.error(msg);
    return null;
  }
};

export const saveChapterContent = async (obj: saveChapterContentReq) => {
  const res = await localService.post<ApiResponse>('chapter/content/save', obj);
  const { code, msg } = res;
  if (code === 200) {
    return res;
  } else {
    return null;
  }
};

export const getChapterTree = async (obj: getChapterTreeReq) => {
  const res = await localService.get<ApiResponse<any[]>>('chapter/tree', { params: obj });
  const { code, msg } = res;
  if (code === 200) {
    return res;
  } else {
    antdMessage.error(msg);
    return null;
  }
};

export const getChapterDetail = async (obj: getChapterDetailReq) => {
  const res = await localService.get<ApiResponse<any>>('chapter/detail', { params: obj });
  const { code, msg } = res;
  if (code === 200) {
    return res;
  } else {
    return null;
  }
};

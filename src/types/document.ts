import { HttpRes, pageReq } from '@/types/base';

export interface documentListReq extends pageReq {
  name?: string;
  doc_type?: number;
  status?: number;
  created_at_start?: string;
  created_at_end?: string;
}

export interface documentListItem {
  id?: string | number;
  user_id?: string | number;
  name?: string;
  doc_type?: string | number;
  status?: string | number;
  created_at?: string | number;
  updated_at?: string | number;
  chapter?: number;
  has_catalog?: boolean;
  req_desc?: string;
  req_info?: string;
  template_id?: string | number;
  template_name?: string;
  reference_doc_id?: string;
  fail_reason?: string;
}

export interface documentListData {
  list?: documentListItem[] | null;
  total_count?: number;
}

export interface documentListRes extends HttpRes {
  data: documentListData | null;
}

export interface addDocumentReq {
  name?: string;
  doc_type?: number;
  status?: number;
  req_desc?: string;
  req_info?: string;
  template_id?: string | number | null;
}

export interface addDocumentRes extends HttpRes {
  data: Record<string, unknown> | null;
}

export interface editDocumentReq {
  id?: string | number;
  name?: string;
  doc_type?: number;
  status?: number;
  req_desc?: string;
  req_info?: string;
  is_del?: string | number;
  template_id?: string | number | null;
}

export interface editDocumentRes extends HttpRes {
  data: Record<string, unknown> | null;
}

export interface deleteDocumentReq {
  id: string | number;
}

export interface deleteDocumentRes extends HttpRes {
  data: Record<string, unknown> | null;
}

export interface copyDocumentReq {
  id: string | number;
}

export interface copyDocumentRes extends HttpRes {
  data: Record<string, unknown> | null;
}

export interface getDocumentDetailReq {
  id: string | number;
}

export interface getDocumentDetailRes extends HttpRes {
  data: documentListItem | null;
}

export interface documentReferenceListReq extends pageReq {
  doc_type?: number;
}

export interface documentReferenceListRes extends HttpRes {
  data: documentListData | null;
}

export interface uploadReferenceRes extends HttpRes {
  data: {
    unique_id: string;
    file_name: string;
    file_path: string;
  } | null;
}

export interface aiAssistantReq {
  doc_id: string | number;
  chapter_id?: string | number;
  requirement_type: number;
  selected_content: string;
  instruction?: string;
}

export interface docTemplateListItem {
  id: string | number;
  user_id?: string | number;
  name: string;
  doc_type: number;
  created_at: string;
  file_path: string;
  file_name?: string;
}

export interface docTemplateListReq extends pageReq {
  name?: string;
  doc_type?: number;
}

export interface docTemplateListRes extends HttpRes {
  data: {
    list: docTemplateListItem[];
    total_count: number;
  } | null;
}

export interface templateUploadReq {
  id?: string | number;
  name: string;
  doc_type?: number;
  file_name?: string;
  file_content?: string;
  content_type?: string;
}

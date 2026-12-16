import { HttpRes, pageReq } from '@/types/base';

export interface reviewRuleListReq extends pageReq {
  name?: string;
  created_at_start?: string;
  created_at_end?: string;
}

export interface reviewRuleItem {
  id?: string | number;
  user_id?: number | string;
  name?: string;
  content?: string;
  rule_name?: string;
  rule_content?: string;
  created_at?: string | number;
  updated_at?: string | number;
}

export interface reviewRuleListData {
  list?: reviewRuleItem[] | null;
  total_count?: number;
}

export interface reviewRuleListRes extends HttpRes {
  data: reviewRuleListData | null;
}

export interface addReviewRuleReq {
  name?: string;
  content?: string;
}

export interface addReviewRuleRes extends HttpRes {
  data: Record<string, unknown> | null;
}

export interface editReviewRuleReq {
  id?: string | number;
  name?: string;
  content?: string;
  is_del?: string | number;
}

export interface editReviewRuleRes extends HttpRes {
  data: Record<string, unknown> | null;
}

export interface reviewRecordListReq extends pageReq {
  document_name?: string;
  rule_name?: string;
  status?: number;
  start_time?: string;
  end_time?: string;
}

export interface reviewRecordItem {
  id?: string | number;
  doc_id?: string | number;
  user_id?: string | number;
  doc_name?: string;
  document_id?: string | number;
  document_name?: string;
  rule_id?: string | number;
  rule_ids?: Array<string | number>;
  rule_name?: string;
  rule_names?: string[];
  review_time?: string | number;
  status?: number;
  result?: string;
  reason?: string;
  resaon?: string;
  result_url?: string;
}

export interface reviewRecordListData {
  list?: reviewRecordItem[] | null;
  total_count?: number;
}

export interface reviewRecordListRes extends HttpRes {
  data: reviewRecordListData | null;
}

export interface addReviewRecordReq {
  doc_id?: string | number;
  rule_ids?: Array<string | number>;
}

export interface addReviewRecordRes extends HttpRes {
  data: Record<string, unknown> | null;
}

export interface ReviewDetailItem {
  chapter_title?: string;
  role_info?: string;
  doc_content?: string;
  correcting_advice?: string;
  tempId?: string;
}

export interface reviewRecordDetailReq {
  id: string | number;
}

export interface reviewRecordDetailData {
  status?: number;
  result?: ReviewDetailItem[] | null;
  reason?: string;
}

export interface reviewRecordDetailRes extends HttpRes {
  data: reviewRecordDetailData | null;
}

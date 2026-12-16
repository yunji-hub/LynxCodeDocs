export interface HttpRes {
  code?: number;
  message?: string;
  msg?: string;
}

export interface pageReq {
  page?: number;
  pageSize?: number;
}

export interface timeReq {
  start_date?: string | number;
  end_date?: string | number;
}

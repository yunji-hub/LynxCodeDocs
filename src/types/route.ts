import { RouteObject } from 'react-router-dom';

export interface RouteMeta {
  label?: string;
  icon?: string;
  key?: string;
  roles?: string;
  hideInMenu?: boolean;
}

export type RouteItem = {
  meta?: RouteMeta;
  children?: RouteItem[];
} & Omit<RouteObject, 'children'>;

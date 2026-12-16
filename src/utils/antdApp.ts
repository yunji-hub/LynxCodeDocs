import { App } from 'antd';
import type { MessageInstance } from 'antd/es/message/interface';
import type { NotificationInstance } from 'antd/es/notification/interface';

type AntdAppApis = ReturnType<typeof App.useApp> & {
  message: MessageInstance;
  notification: NotificationInstance;
};

let appApis: AntdAppApis | null = null;

export const bindAntdApp = (apis: AntdAppApis) => {
  appApis = apis;
};

const warnMissingApp = (apiName: string) => {
};

const createApiProxy = <T extends object>(
  apiName: keyof AntdAppApis,
): T =>
  new Proxy({} as T, {
    get(_target, propKey) {
      return (...args: any[]) => {
        const api = appApis?.[apiName] as Record<string, any> | undefined;
        const method = api?.[propKey as string];

        if (typeof method !== 'function') {
          warnMissingApp(String(apiName));
          return undefined;
        }

        return method(...args);
      };
    },
  });

export const antdMessage = createApiProxy<MessageInstance>('message');
export const antdNotification =
  createApiProxy<NotificationInstance>('notification');
export const antdModal = createApiProxy<AntdAppApis['modal']>('modal');

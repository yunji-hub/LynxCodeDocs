export interface ClientUpdate {version: string; currentVersion: string; notes: string; phase?: 'idle' | 'preparing' | 'downloading' | 'completed' | 'failed'; receivedBytes?: number; totalBytes?: number; fileName?: string; error?: string}
declare global { interface Window { openCore?: {
 report: (type: string, kind?: string) => void;
 getUpdate: () => Promise<ClientUpdate | null>;
 onUpdate: (callback: (value: ClientUpdate) => void) => () => void;
 updateAction: (action: 'download' | 'later' | 'cancel' | 'show-file') => Promise<boolean>;
} } }
export function reportGeneratedDocument() { try {window.openCore?.report('generated');} catch {} }
export function reportClientError(type: string, error: unknown) {
 const text = error instanceof Error ? error.message : '';
 const kind = /timeout|timed out|超时/i.test(text) ? 'timeout' : /network|fetch|网络/i.test(text) ? 'network' : /401|403|unauthoriz/i.test(text) ? 'auth' : 'unknown';
 try {window.openCore?.report(type, kind);} catch {}
}
// Raw messages, document titles, request URLs, prompts and stacks never cross IPC.
if (typeof window !== 'undefined') window.addEventListener('error', event => reportClientError('runtime', event.error));
if (typeof window !== 'undefined') window.addEventListener('unhandledrejection', event => reportClientError('unhandled', event.reason));

"""Optional Playwright UI regression; all network and desktop IPC are isolated fixtures."""
import mimetypes
from pathlib import Path
from urllib.parse import urlparse, unquote
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / 'dist'
OUT = ROOT / '.release' / 'ui-smoke'


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        for mode in ['light', 'dark']:
            page = browser.new_page(viewport={'width': 1280, 'height': 900})
            failures = []
            page.on('pageerror', lambda e: failures.append(str(e)))
            page.add_init_script("localStorage.setItem('genrev-theme', '" + mode + "');")
            page.add_init_script('''(() => {
              window.__actions=[];
              window.__info={version:'0.1.1',currentVersion:'0.1.0',phase:'idle',notes:'优化文档生成体验\\n修复已知问题\\n<script>untrusted notes</script>'};
              window.openCore={report(){},getUpdate:async()=>window.__info,onUpdate:callback=>{window.__update=callback;return ()=>{};},updateAction:async action=>{
                window.__actions.push(action);
                if(action==='download'){
                  window.__info={...window.__info,phase:'downloading',receivedBytes:52428800,totalBytes:104857600};window.__update(window.__info);
                  return new Promise(resolve=>{window.__downloadDone=resolve;});
                }return true;
              }};
              window.__finish=error=>{window.__info={...window.__info,phase:error?'failed':'completed',error:error||'',receivedBytes:104857600};window.__update(window.__info);window.__downloadDone(!error);};
            })();''')

            def serve(route):
                rel = unquote(urlparse(route.request.url).path).lstrip('/') or 'index.html'
                file = (DIST / rel).resolve()
                if DIST.resolve() not in file.parents or not file.is_file():
                    route.fulfill(status=404, body='Not found')
                    return
                route.fulfill(body=file.read_bytes(), content_type=mimetypes.guess_type(str(file))[0] or 'application/octet-stream')

            page.route('**/*', serve)
            page.goto('http://desktop.test/')
            dialog = page.get_by_role('dialog')
            expect(dialog).to_be_visible()
            expect(dialog.get_by_role('heading', name='发现新版本')).to_be_visible()
            expect(dialog.get_by_text('v0.1.0', exact=True)).to_be_visible()
            expect(dialog.get_by_text('v0.1.1', exact=True)).to_be_visible()
            expect(dialog.locator('[data-testid="update-notes"]')).to_contain_text('<script>untrusted notes</script>')
            assert dialog.locator('[data-testid="update-notes"] script').count() == 0
            page.screenshot(path=str(OUT / ('update-' + mode + '.png')))
            dialog.get_by_role('button', name='立即下载').click()
            expect(dialog.get_by_text('50.0 / 100.0 MB', exact=True)).to_be_visible()
            expect(dialog.get_by_role('button', name='取消下载')).to_be_visible()
            page.evaluate('window.__finish("asset_missing")')
            expect(dialog.get_by_text('此版本尚未上传适合当前系统的安装包。', exact=True)).to_be_visible()
            dialog.get_by_role('button', name='立即下载').click()
            page.evaluate('window.__finish()')
            expect(dialog.get_by_role('heading', name='下载完成')).to_be_visible()
            dialog.get_by_role('button', name='打开文件夹').click()
            expect(dialog).not_to_be_visible()
            assert page.evaluate('window.__actions') == ['download', 'download', 'show-file', 'later']
            assert not failures, failures
            page.close()
        browser.close()
    print('PASS: light/dark update modal, plain-text notes, download progress, failure/retry, completion and open-folder actions')


if __name__ == '__main__':
    main()

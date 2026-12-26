"""Exercise a local copy of the static site using an existing Playwright installation.

Usage: python3 tools/preview_check.py OUTPUT_DIRECTORY [--render-still]
The optional still is a snapshot of the procedural model for non-scripted clients.
"""
import argparse
from base64 import b64decode
from http.server import ThreadingHTTPServer
from preview import Files, ROOT
from pathlib import Path
from threading import Thread

from playwright.sync_api import sync_playwright

def check_layout(page, width):
    failures = page.evaluate('''() => {
        const items = [...document.querySelectorAll('h1, h2, h3, .btn, p, dt, dd, .trace, .shell, pre, summary, .logos span, .steps li, .reader, .package-link, .release-badge, footer .wrap, footer a, .bar nav a')];
        return items.filter(el => {
            const r = el.getBoundingClientRect();
            // Connecting lines intentionally bridge steps. Check only the visible label there.
            if (el.matches('.steps li')) {
                const label = document.createRange();
                label.selectNodeContents(el.lastChild);
                const box = label.getBoundingClientRect();
                return box.left < r.left-1 || box.right > r.right+1;
            }
            return r.left < -1 || r.right > innerWidth+1 || el.scrollWidth > el.clientWidth + 1;
        }).map(el => el.outerHTML.slice(0,85));
    }''')
    assert not failures, (width, failures)
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), width
    assert page.evaluate('''() => {
        const header = [...document.querySelectorAll('.bar > *')].map(el => el.getBoundingClientRect()).filter(r=>r.width);
        return header.every((r,i) => i===0 || r.left >= header[i-1].right);
    }'''), ('header overlap',width)


def check_resources(page, home):
    package = 'https://pypi.org/project/kv-secrets/'
    email = 'mailto:support@kvsecure.com'
    links = page.locator('a[href]').evaluate_all(
        """anchors => anchors.filter(a => a.origin !== location.origin)
           .map(a => a.href)""")
    assert set(links) == ({package} if home else {package, email}), links
    header = page.locator('header').get_by_role('link', name='PyPI', exact=True)
    assert header.get_attribute('href') == package
    header.click(trial=True)
    for location in ('footer', '#quickstart' if home else '#install'):
        region = page.locator(location)
        text = region.inner_text()
        assert 'kv-secrets 0.4.0 pre-release' in text and 'withdrawn' in text.lower()
        release = region.get_by_role('link', name='0.3.0 on PyPI')
        assert release.is_visible() and release.get_attribute('href') == package
    if not home:
        assert page.locator('.reader > .release-badge').inner_text() == 'kv-secrets 0.4.0 pre-release'
        assert page.locator(f'#support a[href="{email}"]').is_visible()


def check_demo(page):
    def select(name):
        page.get_by_role('button',name=name,exact=True).click()

    def at(label):
        assert page.locator('#signal').inner_text()==label

    for branch in ('deny','alter','approve'):
        select('Follow request')
        at('Unlocked')
        select('Check policy')
        at('Permit required')
        if branch=='deny':
            select('Test a blocked route')
            at('Denied')
            select('Back to the write')
        select('Review write')
        at('Waiting')
        if branch=='deny':
            select('Deny')
            at('Refused')
            select('Restart')
        else:
            select('Approve once')
            at('Approved')
            if branch=='alter':
                select('Change the body')
                at('Refused')
                select('Retry original request')
            else:
                select('Retry with permit')
            at('Permit spent')
            assert '"number": 42' in page.locator('#payload').inner_text()
            select('Run again')
        at('Request')


def check(port,out,render):
    with sync_playwright() as p:
        browser = p.chromium.launch()
        print(f'Chromium {browser.version}, loopback port {port}', flush=True)
        errors = []
        base = f'http://127.0.0.1:{port}/'

        def visit(w,h,url='',*,offline=False,**options):
            page=browser.new_page(viewport={'width':w,'height':h},**options)
            page.set_default_timeout(5500)
            page.on('pageerror', lambda exc: errors.append(str(exc)))
            page.on('console', lambda m: errors.append(m.text) if m.type in ['error','warning'] or 'WebGL' in m.text else None)
            page.on('requestfailed', lambda req: errors.append(req.url))
            page.on('response', lambda r: errors.append((r.url,r.status)) if r.status>=400 else None)
            allowed=ROOT.as_uri()+'/' if offline else base
            page.on('request',lambda r:errors.append(r.url) if not r.url.startswith(allowed) else None)
            page.goto(allowed+url)
            page.evaluate('document.fonts.ready')
            if options.get("java_script_enabled",True):
                assert page.evaluate('document.fonts.check("500 16px Inter")')
            page.wait_for_timeout(220)
            return page

        try:
            for name,w,h in [('desktop',1440,900),('mobile',390,844)]:
                mobile = name=='mobile'
                page=visit(w,h,has_touch=mobile,is_mobile=mobile)
                check_layout(page,w)
                check_resources(page,True)
                assert page.locator('#motion').is_visible()
                page.screenshot(path=out/(name+'.png'))
                page.locator('#motion').click()
                page.wait_for_timeout(150)
                assert page.locator('#motion').get_attribute('aria-label')=='Play animation'
                if name=='desktop':
                    page.screenshot(path=out/'all-sections.png',full_page=True)
                if render and not mobile:
                    data=page.locator('#vault').evaluate('''c=>{
                        const still=document.createElement("canvas");
                        still.width=1050;still.height=660;
                        still.getContext("2d").drawImage(c,0,0,1050,660);
                        return still.toDataURL("image/webp",.86).split(",")[1]
                    }''')
                    (out/'vault.webp').write_bytes(b64decode(data))
                page.evaluate("document.documentElement.style.scrollBehavior='auto'")
                if mobile:
                    page.locator('.menu').tap()
                    page.locator('#main-nav a[href="#workflow"]').tap()
                    assert not page.locator('#main-nav').is_visible()
                else:
                    def frame():
                        return page.locator('#vault').evaluate("c=>c.toDataURL('image/webp',.65).slice(-450)")
                    before=frame()
                    page.mouse.move(1040,325)
                    page.mouse.down()
                    page.mouse.move(1220,285,steps=4)
                    page.mouse.up()
                    page.wait_for_timeout(120)
                    assert before!=frame(), 'drag did not rotate the vault'
                    page.locator('#vault').press('Home')
                    page.locator('.intro a[href="#workflow"]').click()
                assert page.url.endswith('#workflow')
                page.locator('.demo').scroll_into_view_if_needed()
                page.locator('.demo').screenshot(path=out/(name+'-demo.png'))
                check_demo(page)
                page.locator('#quickstart').screenshot(path=out/(name+'-quickstart.png'))
                page.locator('footer').screenshot(path=out/(name+'-footer.png'))
                page.locator('summary').nth(1).click()
                assert page.locator('details[open] p').is_visible()
                page.locator('.command .copy').first.click()
                page.locator('.copy span:not([hidden])').first.wait_for()
                page.locator('.docs-link').click()
                page.wait_for_url('**/docs.html')
                page.evaluate('document.fonts.ready')
                check_layout(page,w)
                check_resources(page,False)
                page.screenshot(path=out/(name+'-docs.png'))
                page.evaluate("document.documentElement.style.scrollBehavior='auto'")
                page.locator('#support').screenshot(path=out/(name+'-support.png'))
                page.locator('footer').screenshot(path=out/(name+'-docs-footer.png'))
                page.close()
                print(name,'layout, controls, three permit paths, FAQ, copy and docs passed',flush=True)

            page = visit(1280,800,reduced_motion='reduce')
            assert page.locator('#motion').get_attribute('aria-label')=='Play animation'
            initial=page.evaluate("document.querySelector('canvas').toDataURL().slice(-2000)")
            page.wait_for_timeout(300)
            assert page.evaluate("document.querySelector('canvas').toDataURL().slice(-2000)")==initial
            widths = (320,360,365,366,375,412,600,760,761,768,820,900,901,912,980,981,1024,1081,1120,1121,1200,1280,1600,1920)
            for width in widths:
                page.set_viewport_size({'width':width,'height':820})
                check_layout(page,width)
                if width==768:
                    page.screenshot(path=out/'tablet.png')
            page.goto(base+'docs.html')
            page.evaluate('document.fonts.ready')
            for width in widths:
                page.set_viewport_size({'width':width,'height':820})
                check_layout(page,width)
            for old,new in [('guide.html','docs.html'),('faq.html','index.html#faq'),('feedback.html','docs.html#support')]:
                page.goto(base+old)
                page.wait_for_url('**/'+new)
            page.close()
            page=visit(1280,800,java_script_enabled=False)
            assert page.locator('.still').evaluate('img=>img.complete && img.naturalWidth>0')
            assert page.locator('noscript a').is_visible()
            page.screenshot(path=out/'no-script.png')
            page.close()
            offline=visit(1280,800,'index.html',offline=True,reduced_motion='reduce')
            assert offline.locator('#motion').is_visible()
            offline.get_by_role('button',name='Follow request').click()
            assert offline.locator('#signal').inner_text()=='Unlocked'
            offline.close()
            print('Direct file preview passed')
            print('Responsive sweep, reduced motion, previous links and no-script fallback passed')
        finally:
            browser.close()
            print('Browser messages or external requests',errors,flush=True)
        assert not errors, errors


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output',type=Path)
    parser.add_argument('--render-still',action='store_true')
    args=parser.parse_args()
    args.output.mkdir(parents=True,exist_ok=True)
    with ThreadingHTTPServer(('127.0.0.1',0),Files) as server:
        worker=Thread(target=server.serve_forever,daemon=True)
        worker.start()
        try:
            check(server.server_port,args.output,args.render_still)
        finally:
            server.shutdown()
            worker.join()
    print('Preview stopped')


if __name__=='__main__':
    main()

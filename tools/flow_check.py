#!/usr/bin/env python3
"""Проход по экранам главной страницы с моком API на ПК и телефоне. Снимки в out/flow/<size>/.
Проверяет: нет ошибок JS, нужные экраны появляются, на телефоне поле ввода и кнопка видны при фокусе."""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from shoot import MockApi, serve
from playwright.sync_api import sync_playwright

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'out', 'flow')
failures = []


def check(cond, msg):
    if not cond:
        failures.append(msg)
        print('FAIL:', msg)


def run(p, base, size, phase, me=None):
    w, h = size
    mobile = w < 700
    ctx = p.chromium.launch().new_context(viewport={'width': w, 'height': h}, is_mobile=mobile, has_touch=mobile)
    if me:
        ctx.add_init_script(f"localStorage.setItem('santa_me', {json.dumps(json.dumps(me))})")
    page = ctx.new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    api = MockApi(phase)

    def route(r):
        req = r.request
        path = '/' + req.url.split('/', 3)[3].split('?')[0]
        body = json.loads(req.post_data) if req.post_data else None
        status, data = api.handle(req.method, path, body)
        r.fulfill(status=status, content_type='application/json', body=json.dumps(data, ensure_ascii=False))

    page.route('**/api/**', route)
    page.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(status=200, content_type='text/css', body=''))
    page.goto(f'{base}/index.html?shoot=1')
    page.wait_for_timeout(400)
    page.evaluate('window.__shoot.step(0.1)')
    d = os.path.join(OUT, f'{w}x{h}')
    os.makedirs(d, exist_ok=True)
    shot = lambda name: page.screenshot(path=os.path.join(d, f'{phase}-{name}.png'), full_page=True)
    step = lambda s: page.evaluate('s => window.__shoot.step(s)', s)
    visible = lambda sel: page.locator(sel).is_visible()

    if phase == 'collecting' and not me:
        shot('1-start')
        check(visible('[data-screen="collect"]'), f'{w}: collect screen visible')
        page.click('#btn-start')
        page.wait_for_timeout(50)
        step(1.2)
        shot('2-intro')
        step(1.5)
        page.wait_for_timeout(50)
        check(visible('#form-write'), f'{w}: write form visible after intro')
        if mobile:
            page.focus('#form-write input[name=rpname]')
            page.wait_for_timeout(200)
            box = page.locator('#form-write input[name=rpname]').bounding_box()
            check(box and 0 <= box['y'] and box['y'] + box['height'] <= h, f'{w}: name input inside viewport on focus {box}')
        shot('3-write')
        page.fill('#form-write input[name=rpname]', 'Иван_Петров')
        page.fill('#form-write textarea[name=wish]', 'Тёплый шарф')
        page.click('#form-write button[type=submit]')
        page.wait_for_timeout(200)
        step(3.0)
        shot('4-machine')
        step(5.0)
        page.wait_for_timeout(50)
        check(visible('[data-screen="thanks"]'), f'{w}: thanks visible')
        check('K7M-Q3P' in page.inner_text('[data-screen="thanks"]'), f'{w}: code shown')
        shot('5-thanks')
    elif phase == 'collecting' and me:
        check(visible('[data-screen="in-bag"]'), f'{w}: in-bag visible')
        shot('in-bag')
    elif phase == 'drawing':
        check(visible('#form-draw'), f'{w}: draw form visible')
        check(page.input_value('#form-draw input[name=rpname]') == (me or {}).get('name', ''), f'{w}: name prefilled')
        shot('1-draw')
        page.click('#form-draw button[type=submit]')
        page.wait_for_timeout(200)
        step(2.2)
        shot('2-lever')
        step(1.8)
        page.wait_for_timeout(50)
        check(visible('[data-screen="reveal"]'), f'{w}: reveal visible')
        step(1.0)
        shot('3-reveal')
    elif phase == 'finished':
        check(visible('[data-screen="finished-guest"]'), f'{w}: finished-guest visible')
        shot('guest')

    check(not errors, f'{w} {phase}: page errors {errors}')
    ctx.browser.close()


def main():
    srv = serve()
    base = f'http://127.0.0.1:{srv.server_address[1]}'
    me = {'name': 'Иван_Петров', 'code': 'K7M-Q3P'}
    with sync_playwright() as p:
        for size in [(1280, 800), (375, 667)]:
            run(p, base, size, 'collecting')
            run(p, base, size, 'collecting', me)
            run(p, base, size, 'drawing', me)
            run(p, base, size, 'finished')
    srv.shutdown()
    print('FLOW', 'FAILED' if failures else 'OK', len(failures))
    sys.exit(1 if failures else 0)


if __name__ == '__main__':
    main()

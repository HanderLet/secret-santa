#!/usr/bin/env python3
"""Съёмка страниц сайта: статический сервер public/, мок /api/*, скриншоты и видео.

Страница в режиме ?shoot=1 переходит на ручные часы и экспортирует window.__shoot:
  __shoot.run(name, args) -> длительность сцены в секундах (запускает последовательность)
  __shoot.step(dt)        -> продвинуть время на dt
Примеры:
  python tools/shoot.py --script static --args '"inside"' --shots 0.5 --out out/static
  python tools/shoot.py --script submit --video --out out/submit
"""
import argparse, functools, http.server, json, os, shutil, subprocess, threading, time
from datetime import datetime, timedelta, timezone
from playwright.sync_api import sync_playwright

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public')


class MockApi:
    def __init__(self, phase):
        self.phase = phase
        self.items = [{'id': f'id{i}', 'name': n, 'wish': 'Книгу' if i % 2 else None, 'no_gift': None,
                       'created_at': '2026-12-08T10:00:00Z', 'has_drawn': phase != 'collecting' and i < 2,
                       'note_taken': phase != 'collecting' and i < 2, 'locked_until': None}
                      for i, n in enumerate(['Иван_Петров', 'Мария_Лебедева', 'Артём_Соколов', 'Ольга_Кузнецова'])]

    def state(self):
        total = len(self.items)
        deadline = (datetime.now(timezone.utc) + timedelta(days=2, hours=3)).isoformat() if self.phase == 'collecting' \
            else (datetime.now(timezone.utc) - timedelta(hours=1)).isoformat()
        remaining = 0 if self.phase == 'finished' else total - 2 if self.phase == 'drawing' else total
        return {'ok': True, 'phase': self.phase, 'deadline': deadline, 'total': total, 'remaining': remaining,
                'drawing_started': self.phase != 'collecting'}

    def handle(self, method, path, body):
        if path == '/api/state':
            return 200, self.state()
        if path == '/api/submit':
            return 200, {'ok': True, 'name': (body or {}).get('name', 'Игрок'), 'code': 'K7M-Q3P'}
        if path == '/api/draw':
            return 200, {'ok': True, 'again': False,
                         'target': {'name': 'Мария_Лебедева', 'wish': 'Тёплый шарф с эмблемой факультета',
                                    'no_gift': 'Сладкое'}}
        if path == '/api/admin/login':
            return 200, {'ok': True}
        if path == '/api/admin/list':
            return 200, {'ok': True, 'items': self.items, 'state': self.state()}
        if path == '/api/admin/pairs':
            return 200, {'ok': True, 'pairs': [{'santa': 'Иван_Петров', 'target': 'Мария_Лебедева'}]}
        if path.startswith('/api/admin/'):
            return 200, {'ok': True, 'code': 'X2Y-Z3W'}
        return 404, {'ok': False, 'error': 'not_found'}


def serve():
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass
    handler = functools.partial(Quiet, directory=os.path.abspath(ROOT))
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--page', default='index.html')
    ap.add_argument('--size', default='1280x720')
    ap.add_argument('--phase', default='collecting')
    ap.add_argument('--script', default=None)
    ap.add_argument('--args', default='null', help='JSON-аргумент для __shoot.run')
    ap.add_argument('--shots', default='')
    ap.add_argument('--video', action='store_true')
    ap.add_argument('--fps', type=int, default=30)
    ap.add_argument('--tail', type=float, default=1.0, help='секунд после конца сцены в видео')
    ap.add_argument('--selector', default=None, help='снимать только элемент (по умолчанию вся страница)')
    ap.add_argument('--live', type=float, default=0, help='живой режим: подождать N секунд и снять')
    ap.add_argument('--focus', default=None, help='селектор поля для фокуса перед снимком')
    ap.add_argument('--out', required=True)
    a = ap.parse_args()

    w, h = map(int, a.size.split('x'))
    os.makedirs(a.out, exist_ok=True)
    api = MockApi(a.phase)
    srv = serve()
    base = f'http://127.0.0.1:{srv.server_address[1]}'
    shoot_q = '' if a.live else '?shoot=1'

    with sync_playwright() as p:
        browser = p.chromium.launch()
        mobile = w < 700
        ctx = browser.new_context(viewport={'width': w, 'height': h}, device_scale_factor=1, is_mobile=mobile, has_touch=mobile)
        page = ctx.new_page()
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)

        def route(r):
            req = r.request
            path = '/' + req.url.split('/', 3)[3].split('?')[0]
            body = None
            try:
                body = json.loads(req.post_data) if req.post_data else None
            except Exception:
                pass
            status, data = api.handle(req.method, path, body)
            r.fulfill(status=status, content_type='application/json', body=json.dumps(data, ensure_ascii=False))

        page.route('**/api/**', route)
        page.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(status=200, content_type='text/css', body=''))
        page.goto(f'{base}/{a.page}{shoot_q}')
        page.wait_for_timeout(300)
        target = page.locator(a.selector) if a.selector else page

        if a.live:
            page.wait_for_timeout(int(a.live * 1000))
            if a.focus:
                page.focus(a.focus)
                page.wait_for_timeout(300)
            target.screenshot(path=os.path.join(a.out, 'live.png'))
        elif a.script:
            page.add_style_tag(content='#panel, .skip { display: none !important; }')
            duration = page.evaluate('([n, x]) => window.__shoot.run(n, x)', [a.script, json.loads(a.args)])
            duration = float(duration or 0)
            if a.shots:
                t = 0.0
                for s in sorted(float(x) for x in a.shots.split(',')):
                    page.evaluate('dt => window.__shoot.step(dt)', s - t)
                    t = s
                    target.screenshot(path=os.path.join(a.out, f'{s:05.2f}.png'))
            if a.video:
                frames = os.path.join(a.out, 'frames')
                shutil.rmtree(frames, ignore_errors=True)
                os.makedirs(frames)
                n = int((duration + a.tail) * a.fps)
                for i in range(n):
                    page.evaluate('dt => window.__shoot.step(dt)', 1 / a.fps)
                    target.screenshot(path=os.path.join(frames, f'{i:05d}.png'))
                mp4 = os.path.join(a.out, f'{a.script}.mp4')
                subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-framerate', str(a.fps), '-i',
                                os.path.join(frames, '%05d.png'), '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2:flags=neighbor',
                                '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', mp4], check=True)
                print('video', mp4, f'{n} frames')
        else:
            target.screenshot(path=os.path.join(a.out, 'page.png'))

        if errors:
            print('PAGE ERRORS:', *errors, sep='\n  ')
        browser.close()
    srv.shutdown()


if __name__ == '__main__':
    main()

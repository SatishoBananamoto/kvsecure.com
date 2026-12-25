"""Loopback-only preview. Serve public files, never project history or tooling."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
PAGES = ('index.html', 'docs.html', 'guide.html', 'faq.html', 'feedback.html')
PUBLIC = {*PAGES, 'interface.js', 'vault.js', 'screen.css'}


class Files(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def log_message(self, *args):
        pass

    def send_head(self):
        route = urlsplit(self.path).path
        name = route.removeprefix('/')
        if route == '/':
            self.path = '/index.html'
        elif name not in PUBLIC:
            file = Path(name)
            if not (file.parent == Path('assets') and file.suffix in {'.svg','.webp','.css','.txt'}
                    and not file.name.startswith('.') and (ROOT / file).resolve().parent == ROOT / 'assets'):
                self.send_error(404)
                return None
        return super().send_head()


if __name__ == '__main__':
    with ThreadingHTTPServer(('127.0.0.1', 0), Files) as httpd:
        print(f'Open http://127.0.0.1:{httpd.server_port}/ on this computer. Ctrl+C stops the preview.', flush=True)
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            pass

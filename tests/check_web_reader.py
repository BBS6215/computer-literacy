"""Run the bookmark suite against the actual web edition on a disposable loopback port."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from subprocess import run
from sys import argv
from threading import Thread


class QuietHandler(SimpleHTTPRequestHandler):
    def do_GET(self):
        # The site owns the favicon, which is absent in a stand-alone book build.
        if self.path == '/favicon.ico':
            self.send_response(204)
            self.end_headers()
        else:
            super().do_GET()

    def log_request(self, *args):
        pass


if __name__ == '__main__':
    tests = Path(__file__).resolve().parent
    root = Path(argv[1]).resolve() if len(argv) > 1 else tests.parent / 'dist/web'
    if not (root / 'zh/jisuanji/index.html').is_file():
        raise SystemExit(f'Build the web edition first: {root}')
    handler = partial(QuietHandler, directory=str(root))
    with ThreadingHTTPServer(('127.0.0.1', 0), handler) as server:
        worker = Thread(target=server.serve_forever, daemon=True)
        worker.start()
        try:
            run(['node', str(tests / 'check_reader.cjs'),
                 f'http://127.0.0.1:{server.server_port}', *argv[2:]], check=True)
        finally:
            server.shutdown()
            worker.join()

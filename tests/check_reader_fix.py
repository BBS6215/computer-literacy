"""Verify the v9.9.1 reader fix against the original publication hashes."""

from hashlib import sha256
import json
from pathlib import Path
import sys

from lxml import html

ROOT = Path(__file__).resolve().parents[1]
dist = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / 'dist'
reference = json.loads((ROOT / 'tests/web-v9.9.1.sha256.json').read_bytes())
pages = json.loads((ROOT / 'content/editions.json').read_bytes())['pages']
bookmarks = json.loads((ROOT / 'content/bookmarks.json').read_bytes())
prefix = '/zh/jisuanji/'
web = dist / 'web' / prefix.strip('/')


def require(condition, message):
    if not condition:
        raise SystemExit(message)


actual = {file.relative_to(web).as_posix(): sha256(file.read_bytes()).hexdigest()
          for file in web.rglob('*') if file.is_file()}
require(actual.keys() == reference.keys(), 'The web file inventory differs from the historical baseline')
changed = {name for name, old_hash in reference.items() if actual[name] != old_hash}
require(changed == {'reader.js'}, f'Expected only a newer reader.js. Changed: {sorted(changed)}')

index, = web.glob('search-*.json')
require(len(json.loads(index.read_bytes())['records']) == 987, 'Expected 987 search records')
require(sum(map(len, bookmarks.values())) == 420, 'Expected 420 bookmark rules')

volumes = ((key, page) for key, page in pages.items() if page['volume'])
for number, (key, page) in zip('一二三四五六七', volumes, strict=True):
    web_html = web / page['route'].removeprefix(prefix) / 'index.html'
    offline_html = dist / 'offline' / page['offline']
    for file, mode in ((web_html, '在线'), (offline_html, '离线')):
        dom = html.fromstring(file.read_bytes(), parser=html.HTMLParser(encoding='utf-8'))
        badge = dom.xpath('//header[@id="top"]/p[@class="eyebrow"]')
        require(len(badge) == 1 and badge[0].text_content() == f'卷{number} {mode}阅读',
                f'{key} {mode} volume heading is incorrect')

print('v9.9.1 reader fix: only reader.js differs online; both editions label all seven volumes correctly')

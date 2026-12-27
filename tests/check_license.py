"""Validate reader licenses, with an optional comparison against round two."""

from argparse import ArgumentParser
from hashlib import sha256
import json
import re
from pathlib import Path
from zipfile import ZipFile

from lxml import html

BASE = '130f333bce9fd3555beb7e4d753ac63dbbd72e9d'
ROOT = Path(__file__).resolve().parents[1]
CC = 'https://creativecommons.org/licenses/by/4.0/legalcode.zh-hans'
MIT = 'https://opensource.org/license/mit'
BOOK = '/zh/jisuanji/'
OFL = 'OFL-NotoSerifSC.txt'
FONT_URL = 'https://openfontlicense.org/open-font-license-official-text/'
SURVEY = 'https://survey.stackoverflow.co/2026/technology/data/web-framework'
ODBL = 'https://opendatacommons.org/licenses/odbl/1-0/'
AUTHOR = '北叔 / Uncle BEI'


def require(condition, message):
    if not condition:
        raise SystemExit(message)


def read_approved(folder, edition):
    stem = f'computer-literacy-v9.9.1-{edition}'
    manifest_path = folder / f'{stem}.manifest.json'
    raw = manifest_path.read_bytes()
    manifest = json.loads(raw)
    rows = manifest['files']
    require(manifest['sourceCommit'] == BASE and manifest['contentVersion'] == 'v9.9.1'
            and manifest['edition'] == edition and manifest['kind'] == 'release',
            f'Expected the approved second-round manifest: {manifest_path}')
    with ZipFile(folder / f'{stem}.zip') as bundle:
        files = {entry['path']: bundle.read(entry['path']) for entry in rows}
        expected = set(files) | ({'manifest.json'} if edition == 'web' else set())
        require(len(rows) == len(files) == 15 and set(bundle.namelist()) == expected
                and len(bundle.namelist()) == len(expected),
                f'Unexpected second-round package inventory: {edition}')
        if edition == 'web':
            require(bundle.read('manifest.json') == raw, 'Second-round web manifests differ')
    for entry in rows:
        data = files[entry['path']]
        require(len(data) == entry['bytes'] and sha256(data).hexdigest() == entry['sha256'],
                f'Second-round file differs from its manifest: {edition}/{entry["path"]}')
    return files


def verify_page(data, mit, version, font_href, location):
    doc = html.fromstring(data)
    panels = doc.xpath('//footer/details[@id="book-license" and @data-noindex and not(@hidden)]')
    require(len(panels) == 1 and len(doc.xpath('//*[@id="book-license"]')) == 1,
            f'{location}: missing or duplicate footer license panel')
    panel = panels[0]
    require(panel.xpath('string(./summary)').strip() == '版权与许可',
            f'{location}: missing license summary')
    require(panel.xpath('string(.//*[@id="book-license-version"])') == version
            and AUTHOR in panel.xpath('string(./p[1])'),
            f'{location}: missing book author or content version')
    notices = panel.xpath('.//pre[@id="book-mit-notice"]')
    require(len(notices) == 1 and notices[0].text_content() == mit,
            f'{location}: incomplete MIT text or copyright notice')

    links = {link.get('href') for link in panel.iter('a')}
    require({CC, MIT, FONT_URL, 'https://unclebei.com/zh/jisuanji/'} <= links,
            f'{location}: missing official source or license link')
    require(panel.xpath('.//a[@id="book-font-license"]/@href') == [font_href],
            f'{location}: bundled font license link does not resolve to {font_href}')
    survey = panel.xpath('./p[a[@href=$survey] and a[@href=$odbl]]', survey=SURVEY, odbl=ODBL)
    labels = ('卷一', 'Stack Exchange Inc.（2026）', 'Stack Overflow Developer Survey', 'ODbL 1.0')
    require(len(survey) == 1 and all(label in survey[0].text_content() for label in labels),
            f'{location}: missing survey attribution or ODbL notice')
    require(not panel.xpath('.//*[@data-search-record]'), f'{location}: license added to the search index')


def compare_second_round(files, previous, notice, edition, prefix):
    require(files.keys() == previous.keys(), f'Unexpected paths against the second round: {edition}')
    mark = b'<details id="book-license" data-noindex="">'
    for name, data in files.items():
        if name.endswith('.html'):
            start = data.index(mark)
            end = data.index(b'</footer>', start)
            require(data[:start] + data[end:] == previous[name], f'Unrelated HTML change: {edition}/{name}')
        elif name in {prefix + 'reader.js', prefix + 'reader.css'}:
            require(data == notice + previous[name],
                    f'Reader changed beyond the license header: {edition}/{name}')
        else:
            require(data == previous[name], f'Unrelated asset/index change: {edition}/{name}')
    print(f'{edition}: 15 files, only the footer license and MIT headers differ from round two')


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('dist', type=Path, nargs='?', default=ROOT / 'dist', help='built editions (default: dist)')
    parser.add_argument('second_round', type=Path, nargs='?', help='optional approved round-two package directory')
    args = parser.parse_args()

    edition_info = json.loads((ROOT / 'content/editions.json').read_bytes())
    mit = (ROOT / 'LICENSE-CODE').read_text(encoding='utf8').rstrip()
    require(f'Copyright (c) 2026 {AUTHOR}' in mit, 'Missing author copyright in LICENSE-CODE')
    notice = ('/*\n' + mit + '\n*/\n').encode()
    font_license = (ROOT / 'assets' / OFL).read_bytes()

    for edition in ('offline', 'web'):
        folder = args.dist / edition
        files = {path.relative_to(folder).as_posix(): path.read_bytes()
                 for path in folder.rglob('*') if path.is_file()}
        prefix = BOOK.lstrip('/') if edition == 'web' else ''
        html_paths = {page['route'].lstrip('/') + 'index.html' if edition == 'web' else page['offline']
                      for page in edition_info['pages'].values()}
        require({name for name in files if name.endswith('.html')} == html_paths,
                f'{edition}: missing or unexpected reader pages')
        require(files.get(prefix + OFL) == font_license,
                f'{edition}: bundled font license missing or differs from assets/{OFL}')
        for ext, selector in (('js', '//script[@src]/@src'), ('css', '//link[@rel="stylesheet"]/@href')):
            asset = 'reader.' + ext
            if edition == 'web':
                pattern = r'reader-' + re.escape(edition_info['version']) + r'-([a-f0-9]{12})\.' + ext
                names = [p[len(prefix):] for p in files if p.startswith(prefix + 'reader') and p.endswith('.' + ext)]
                match = re.fullmatch(pattern, names[0]) if len(names) == 1 else None
                require(match and sha256(files[prefix + names[0]]).hexdigest().startswith(match[1]),
                        f'{edition}: expected one versioned {ext} matching its digest')
                asset = names[0]
            for page in html_paths:
                expected = BOOK + asset if edition == 'web' else asset
                require(html.fromstring(files[page]).xpath(selector) == [expected], f'{page}: wrong {ext} asset')
            name = prefix + asset
            require(files.get(name, b'').startswith(notice),
                    f'{edition}/{name}: missing full MIT header or copyright notice')
        font_href = BOOK + OFL if edition == 'web' else OFL
        for name in sorted(html_paths):
            verify_page(files[name], mit, edition_info['version'], font_href, f'{edition}/{name}')
        print(f'{edition}: {len(html_paths)} reader pages and their license notices checked')
        if args.second_round:
            compare_second_round(files, read_approved(args.second_round, edition), notice, edition, prefix)


if __name__ == '__main__':
    main()

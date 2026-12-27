"""Render the online and offline editions from the same book source."""

from copy import deepcopy
from hashlib import sha256
import json
from pathlib import Path
import re
from urllib.parse import unquote, urlsplit

from lxml import html

ROOT = Path(__file__).resolve().parents[1]
BOOK = '/zh/jisuanji/'
SITE = 'https://unclebei.com'
FONT = 'LiteracySerifSC.woff2'
OFL = 'OFL-NotoSerifSC.txt'
LINK_ATTRIBUTES = ('href', 'src', 'poster', 'action', 'cite', 'xlink:href')
SEARCH_BOUNDARY = ('.//*[self::noscript or @data-search-record or @data-noindex or '
                   'contains(concat(" ",normalize-space(@class)," ")," search-unit ")]')
READING_POINTS = ('./div[@class="reading"]//*[self::h2 or self::h3 or '
                  '(self::summary and parent::details)][@id]')


def require(condition, detail):
    if not condition:
        raise ValueError(detail)


def json_bytes(value):
    return (json.dumps(value, ensure_ascii=False, separators=(',', ':')) + '\n').encode()


def compact_json(value):
    return json_bytes(value).decode().rstrip('\n')


def parse(text):
    return html.fromstring(text, parser=html.HTMLParser(encoding='utf-8', remove_comments=True))


def normalized(text):
    return re.sub(r'\s+', ' ', text).strip()


def anchors(root):
    nodes = root.xpath('descendant-or-self::*[@id]')
    by_id = {node.get('id'): node for node in nodes}
    require(len(by_id) == len(nodes), 'Duplicate anchor in book page')
    return by_id


def search_text(element):
    clone = deepcopy(element)
    for node in clone.xpath(SEARCH_BOUNDARY):
        node.drop_tree()
    return normalized(clone.text_content())


def serialize(dom):
    data = html.tostring(dom, encoding='utf-8', method='html', doctype='<!doctype html>')
    data = data.replace(b'<details class="book-file" open="">', b'<details class="book-file" open>')
    return re.sub(rb'(?m)^[ \t]+(?=\n)', b'', data)


def html_node(tag, text=None, **attrs):
    element = html.Element(tag, **attrs)
    element.text = text
    return element


class Book:
    def __init__(self, root=ROOT):
        self.root = root
        self.code_license = (root / 'LICENSE-CODE').read_text(encoding='utf-8').rstrip()
        editions = self.data('editions.json')
        self.version = editions['version']
        require(re.fullmatch(r'v\d+\.\d+\.\d+', self.version), 'Invalid content version')
        self.pages = editions['pages']
        self.names = {page['route']: page['offline'] for page in self.pages.values()}
        require(len(self.names) == len(self.pages) == len(set(self.names.values())), 'Duplicate page route or filename')
        self.volumes = {key: page for key, page in self.pages.items() if page['volume']}
        self.legacy = self.data('bookmarks.json')
        self.outline = self.content_fragment('outline.html')
        self.mains = {key: self.load_main(key, page) for key, page in self.pages.items()}
        # The visible catalog is the sole ordered source for both editions.
        stops = self.mains['catalog'].xpath('.//*[@id="intro-route"]/ol/li/a')
        self.route = [link.get('href') for link in stops]
        require(len(self.route) == len(set(self.route)) == 28, 'Expected 28 distinct reading stops')
        chapters = {page['route'] + '#' + node.get('id')
                    for key, page in self.volumes.items()
                    for node in self.mains[key].xpath('.//article[@id]')}
        require(set(self.route) <= chapters, 'Intro route contains an unknown chapter')
        self.points = {
            key: {node.get('id'): normalized(node.text_content()) for node in self.mains[key].xpath(READING_POINTS)}
            for key in self.volumes
        }
        self.rows = self.search_rows()
        self.payload = json_bytes({'sourceEdition': self.version, 'records': self.rows})
        tag = sha256(self.payload).hexdigest()[:12]
        self.index = f'search-{self.version}-{tag}.json'
        self.offline_index = f'search-{self.version}-{tag}.js'

        notice = ('/*\n' + self.code_license + '\n*/\n').encode()
        def asset(name):
            return (root / 'reader' / name).read_bytes()
        self.styles = notice + asset('book.css') + b'\n' + asset('reader.css')
        reader = asset('reader.js')
        self.script = notice + self.reader_variant(reader, b'online')
        self.local_script = notice + asset('offline.js') + self.reader_variant(reader, b'offline')
        self.js = f'reader-{self.version}-{sha256(self.script).hexdigest()[:12]}.js'
        self.css = f'reader-{self.version}-{sha256(self.styles).hexdigest()[:12]}.css'

    def data(self, name):
        return json.loads((self.root / 'content' / name).read_bytes())

    def template(self, name):
        return parse((self.root / 'reader' / name).read_text(encoding='utf-8').strip())

    def content_fragment(self, name, wrapper=None):
        source = (self.root / 'content' / name).read_text(encoding='utf-8')
        # Indented lines split compact source markup without changing the published whitespace.
        source = source.replace('\n\t\t\t<', '<')
        return parse(f'{wrapper[0]}{source}{wrapper[1]}' if wrapper else source.strip())

    def load_main(self, key, page):
        main = self.content_fragment(f'{key}.html', ('<main class="main" id="book-main" tabindex="-1">', '</main>'))
        require(not (main.text or '').strip(), f'Wrap top-level text in a block in {key}')
        main.text = None
        for index, region in enumerate(main):
            require(not (region.tail or '').strip(), f'Wrap text between top-level regions in {key}')
            region.tail = page.get('region_tails', {}).get(str(index))
        return main

    def search_rows(self):
        targets = {key: anchors(main) for key, main in self.mains.items()}
        entries = []
        for order, source in enumerate(self.data('search.json')):
            page, ident = source['page'], source['anchor']
            require(ident in targets[page], f'Missing search target: {page}#{ident}')
            element = targets[page][ident]
            require('data-search-record' not in element.attrib, f'Duplicate search target: {page}#{ident}')
            metadata = {name: value for name, value in source.items() if name not in {'page', 'anchor'}}
            element.set('data-search-record', compact_json(metadata))
            element.set('data-search-order', str(order))
            entries.append((element, metadata, self.pages[page]['route'] + '#' + ident))
        rows = [{**metadata, 'id': el.get('id'), 'href': href, 'text': search_text(el)}
                for el, metadata, href in entries]
        require(len({row['content_id'] for row in rows}) == len(rows), 'Duplicate search content ID')
        return rows

    def head(self, page, offline):
        title = page['title'] + '｜计算机技术通识'
        desc = page['description']
        url = SITE + page['route']
        head = html.Element('head')
        head.append(html.Element('meta', charset='utf-8'))
        head.append(html.Element('meta', name='viewport', content='width=device-width,initial-scale=1'))
        head.append(html_node('title', title))
        font = (self.root / 'reader/font.css').read_text(encoding='utf-8')
        if page['route'] != BOOK + 'technology-reference/':
            head.append(html_node('style', font.replace(BOOK + FONT, FONT) if offline else font))
        head.append(html.Element('link', rel='stylesheet', href='reader.css' if offline else BOOK + self.css))
        if offline:
            return head
        head[-1].tail = '\n'
        head.append(html.Element('link', rel='icon', href='/favicon.ico', sizes='any'))
        head[-1].tail = '\n'
        head.append(html.Element('link', rel='canonical', href=url))
        for lang in ('zh-Hans', 'x-default'):
            head.append(html.Element('link', rel='alternate', hreflang=lang, href=url))
        head.append(html.Element('meta', name='description', content=desc))
        for name, value in {
            'og:type': 'website' if page['route'] == BOOK else 'article',
            'og:locale': 'zh_CN',
            'og:site_name': '北叔 / Uncle BEI',
            'og:title': title,
            'og:description': desc,
            'og:url': url,
            'og:image': SITE + '/assets/ip/uncle-bei-share.jpg',
            'og:image:width': '1200',
            'og:image:height': '630',
            'og:image:alt': '北叔 / Uncle BEI',
        }.items():
            head.append(html.Element('meta', property=name, content=value))
        head.append(html.Element('meta', name='twitter:card', content='summary_large_image'))
        schema = {
            '@context': 'https://schema.org',
            '@type': 'Book' if page['route'] == BOOK else 'Article',
            'headline': title, 'name': title, 'description': desc, 'inLanguage': 'zh-Hans', 'url': url,
            'author': {'@type': 'Person', 'name': '北叔 / Uncle BEI', 'url': SITE + '/zh/about/'},
        }
        head.append(html_node('script', compact_json(schema), type='application/ld+json'))
        return head

    def sidebar(self, page):
        sidebar = deepcopy(self.outline)
        route = page['route']
        branch, = sidebar.xpath('.//div[@class="outline-entry"]/a[@href=$top]', top=route + '#top')
        # Keep attribute order and open the active top-level branch.
        attrs = {key: value for key, value in branch.attrib.items() if key != 'href'}
        branch.attrib.clear()
        branch.attrib.update({'href': route + '#top', 'aria-current': 'location', **attrs})
        branch.getnext().set('open', '')
        for anchor in sidebar.xpath('.//a[starts-with(@href,$fragment)]', fragment=route + '#'):
            anchor.set('href', anchor.get('href').removeprefix(route))
        return sidebar

    def controls(self, key):
        controls = self.template('reading-controls.html')
        for name, page in self.volumes.items():
            if key in self.volumes and name != key:
                continue
            attrs = {'data-volume-path': page['route'], 'data-volume-name': page['title'], 'hidden': ''}
            if key not in self.volumes:
                attrs['data-volume-points'] = compact_json(self.points[name])
            controls.append(html.Element('span', attrs))
        return controls

    def main(self, key, page, offline):
        main = deepcopy(self.mains[key])
        search = self.template('search.html')
        search.xpath('.//*[@id="search-status"]')[0].text = page['search_prompt']
        footer = self.template('footer.html')
        footer.text = footer.text.replace('v9.9.1', self.version)
        if offline:
            footer.text = footer.text.replace('本在线版', '本离线版')
        if key == 'reading-companion':
            footer.set('id', 'supplement-origin')
        license_info = self.template('license.html')
        license_info.get_element_by_id('book-license-version').text = self.version
        license_info.get_element_by_id('book-mit-notice').text = self.code_license
        license_info.get_element_by_id('book-font-license').set('href', OFL if offline else BOOK + OFL)
        footer.append(license_info)
        resources = self.template('resources.html')
        footer.append(resources)
        replacements = {'search': search, 'reading-controls': self.controls(key), 'footer': footer}
        for slot in main.xpath('.//book-slot'):
            part = replacements.pop(slot.get('name'))
            part.tail = slot.tail
            slot.getparent().replace(slot, part)
        require(not replacements, f'Missing reader slots in {key}')
        if offline and page['volume']:
            eyebrow, = main.xpath('./header[@id="top"]/p[@class="eyebrow"]')
            eyebrow.text = eyebrow.text.replace(' 在线阅读', ' 离线阅读')
        if key == 'catalog':
            for volume in self.volumes.values():
                route = volume['route']
                link, = main.xpath('.//*[@id="book-overview"]//ul[@class="book-volumes"]/li/a[@href=$path]', path=route)
                label = html.Element('span', {'data-volume-progress': route, 'class': 'volume-progress-label'})
                label.text = '未读'
                link.find('strong').append(label)
            for element in main.xpath('.//*[@id="top"]/p[@class="small"]'):
                if element.text and element.text.startswith('本在线版基于'):
                    element.text = element.text.replace('v9.9.1', self.version)
                    if offline:
                        element.text = element.text.replace('本在线版', '本离线版')
            if offline:
                for element in main.xpath('.//*[@id="catalog" or @id="volumes"]//p'):
                    if element.text:
                        element.text = element.text.replace('在线阅读', '离线阅读').replace('在线可读', '离线可读')
        return main

    def document(self, key, offline=False):
        page = self.pages[key]
        route = page['route']
        doc = html.Element('html', lang='zh-Hans')
        doc.append(self.head(page, offline))
        body = html.Element('body', {'class': 'book-edition ' + ('home-page' if key == 'catalog' else 'reading-page')})
        doc.append(body)
        if page['volume']:
            body.set('data-reading-volume', '')
            body.append(self.template('progress.html'))
        body.set('data-book-page', route)
        body.set('data-search-index', self.offline_index if offline else BOOK + self.index)
        body.append(self.template('skip.html'))
        bar = self.template('topbar.html')
        bar.find('span').text = self.version + (' 离线阅读版' if offline else ' 在线阅读版')
        bar.xpath('./span[@id="current-reading"]')[0].text = page['bar_label']
        if not offline:
            bar.append(parse('<nav class="book-language" aria-label="站点与语言">'
                             '<a class="book-site-home" href="/zh/">北叔首页</a>'
                             f'<a href="{route}" hreflang="zh-Hans" aria-current="page">中文</a>'
                             '<span aria-hidden="true">/</span><a href="/en/" lang="en" hreflang="en">English</a></nav>'))
        body.append(bar)
        shell = html.Element('div', {'class': 'shell'})
        shell.extend((self.sidebar(page), self.main(key, page, offline)))
        body.append(shell)
        body.append(html_node('script', compact_json(self.legacy.get(key, {})),
                              id='legacy-redirects', type='application/json'))
        if offline:
            body.append(html_node('script', compact_json(self.names), id='offline-book-pages', type='application/json'))
            self.local_links(doc)
        if key == 'catalog' or page['volume']:
            body.append(html_node('script', compact_json(self.route), id='route-steps', type='application/json'))
        body.append(html.Element('script', src='reader.js' if offline else BOOK + self.js, defer=''))
        if page['demo']:
            demo = (self.root / 'reader/demo.js').read_text(encoding='utf-8')
            body.append(html_node('script', demo))
        return doc

    def local_links(self, doc):
        for element in doc.iter():
            for attr in LINK_ATTRIBUTES:
                value = element.get(attr, '')
                if value.startswith(BOOK):
                    target = urlsplit(value)
                    name = self.names.get(target.path)
                    require(name, f'Unknown offline book target: {value}')
                    element.set(attr, name + ('#' + target.fragment if target.fragment else ''))

    def files(self):
        web, offline = {}, {}
        for key, page in self.pages.items():
            relative = page['route'].removeprefix(BOOK)
            web[relative + 'index.html'] = serialize(self.document(key))
            offline[page['offline']] = serialize(self.document(key, offline=True))
        web[self.index] = self.payload
        offline[self.offline_index] = b'globalThis.literacySearch = ' + self.payload.rstrip(b'\n') + b';\n'
        for name in (FONT, OFL):
            web[name] = offline[name] = (self.root / 'assets' / name).read_bytes()
        web[self.css] = offline['reader.css'] = self.styles
        web[self.js] = self.script
        offline['reader.js'] = self.local_script
        self.verify_links(web, offline)
        return {'web/zh/jisuanji/' + path: data for path, data in web.items()} | {
            'offline/' + path: data for path, data in offline.items()}

    @staticmethod
    def reader_variant(data, edition):
        result = []
        for line in data.splitlines(keepends=True):
            variant = re.search(rb' // @(online|offline)(?=\r?\n$)', line)
            if variant:
                if variant[1] == edition:
                    result.append(line[:variant.start()] + line[variant.end():])
            else:
                result.append(line)
        return b''.join(result)

    def verify_links(self, web, offline):
        live = {page['route']: anchors(parse(web[page['route'].removeprefix(BOOK) + 'index.html']))
                for page in self.pages.values()}
        local = {p: anchors(parse(data)) for p, data in offline.items() if p.endswith('.html')}
        for page in self.pages.values():
            require(set(live[page['route']]) == (set(local[page['offline']]) - {'offline-book-pages'}), 'Offline and web anchors differ')
        for key, page in self.pages.items():
            route = page['route']
            bookmarks = self.legacy.get(key, {})
            for source, destination in bookmarks.items():
                target = urlsplit(destination)
                require(target.path in live and unquote(target.fragment) in live[target.path],
                        f'Unknown bookmark target: {route}#{source}')
                dest_key = next(name for name, spec in self.pages.items() if spec['route'] == target.path)
                require(self.legacy.get(dest_key, {}).get(unquote(target.fragment), destination) == destination,
                        f'Bookmark would redirect beyond its destination: {route}#{source}')
            for element in parse(web[route.removeprefix(BOOK) + 'index.html']).iter():
                for attr in LINK_ATTRIBUTES:
                    value = element.get(attr, '')
                    if value.startswith('#') and value != '#':
                        require(unquote(value[1:]) in live[route], f'Broken same-page link: {route}{value}')
                    elif value.startswith(BOOK):
                        ref = urlsplit(value)
                        if ref.path in live:
                            require(not ref.fragment or unquote(ref.fragment) in live[ref.path],
                                    f'Broken book link: {route} -> {value}')
                        else:
                            require(ref.path.removeprefix(BOOK) in web, f'Missing book resource: {value}')
        for row in self.rows:
            ref = urlsplit(row['href'])
            require(search_text(live[ref.path][unquote(ref.fragment)]) == row['text'],
                    f'Web search text differs from its rendered source: {row["id"]}')
            require(search_text(local[self.names[ref.path]][unquote(ref.fragment)]) == row['text'],
                    f'Offline search text differs from its rendered source: {row["id"]}')

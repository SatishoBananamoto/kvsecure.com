"""Check all public pages and their dependencies without starting a browser."""
import re
from collections import defaultdict
from html.parser import HTMLParser
from urllib.parse import urlsplit
from xml.etree import ElementTree
from preview import PAGES, ROOT, PUBLIC

GITHUB = 'https://github.com/SatishoBananamoto/kv-secrets'
ISSUES = GITHUB + '/issues'
SECURITY = GITHUB + '/blob/main/SECURITY.md'
PYPI = 'https://pypi.org/project/kv-secrets/'
EMAIL = 'mailto:support@kvsecure.com'
DESTINATIONS = {GITHUB, ISSUES, SECURITY, PYPI}
REGIONS = {'header', 'footer', 'section'}


class Page(HTMLParser):
    def __init__(self, name):
        super().__init__()
        self.ids, self.links, self.name = set(), [], name
        self.regions = []
        self.outbound = defaultdict(set)
        self.text = defaultdict(list)
        self.feed((ROOT / name).read_text())
        self.close()

    def handle_starttag(self, tag, attributes):
        attrs = dict(attributes)
        if tag in REGIONS:
            self.regions.append('#' + attrs.get('id', '') if tag == 'section' else tag)
        if 'id' in attrs:
            assert attrs['id'] not in self.ids, f"{self.name}: duplicate id {attrs['id']}"
            self.ids.add(attrs['id'])
        if tag == 'img':
            assert 'alt' in attrs, self.name
        if tag == 'meta' and attrs.get('http-equiv') == 'refresh':
            self.links.append(attrs['content'].split('url=')[1])
        for attr in ('href', 'src', 'poster'):
            if attr in attrs:
                link = attrs[attr]
                if tag == 'a' and attr == 'href' and link in DESTINATIONS | {EMAIL}:
                    for region in self.regions:
                        self.outbound[region].add(link)
                else:
                    self.links.append(link)

    def handle_endtag(self, tag):
        if tag in REGIONS:
            self.regions.pop()

    def handle_data(self, data):
        for region in self.regions:
            self.text[region].append(data)

    def require_links(self, region, expected):
        missing = expected - self.outbound[region]
        assert not missing, (self.name, region, 'missing links', missing)

    def check_versions(self, region):
        self.require_links(region, {PYPI})
        text = ' '.join(''.join(self.text[region]).split())
        for marker in ('kv-secrets 0.4.0 pre-release', '0.3.0 on PyPI'):
            assert marker in text, (self.name, region, 'missing', marker)


def main():
    pages = {name: Page(name) for name in PAGES}
    home, docs = pages['index.html'], pages['docs.html']
    for page in (home, docs):
        page.require_links('footer', DESTINATIONS)
        page.check_versions('footer')
    home.require_links('header', {GITHUB})
    docs.require_links('#support', {ISSUES, SECURITY, EMAIL})
    home.check_versions('#quickstart')
    docs.check_versions('#install')
    assets = {str(p.relative_to(ROOT)) for p in (ROOT/'assets').iterdir() if p.is_file()}
    for page in pages.values():
        for link in page.links:
            target = urlsplit(link)
            name = target.path or page.name
            assert not target.scheme and not target.netloc, (page.name, link)
            assert name in PUBLIC | assets and (ROOT/name).is_file(), (page.name, link)
            if target.fragment:
                assert target.fragment in pages[name].ids, (page.name, link)
    for path in re.findall(r'url\(([^)]+)\)', (ROOT/'screen.css').read_text()):
        assert path in assets, path
    for svg in (ROOT/'assets').glob('*.svg'):
        tree = ElementTree.parse(svg)
        for node in tree.iter():
            assert node.tag.split('}')[-1] not in {'script', 'foreignObject'}, svg
            assert not any(k.startswith('on') or 'href' in k for k in node.attrib), svg
    assert (ROOT/'CNAME').read_text().strip()=='kvsecure.com'
    assert (ROOT/'assets/vault.webp').read_bytes()[8:12]==b'WEBP'
    print(f'{len(pages)} pages, {len(assets)} assets, links, anchors, version notices and domain verified')


if __name__ == '__main__':
    main()

"""Check all public pages and their dependencies without starting a browser."""
import re
from html.parser import HTMLParser
from urllib.parse import urlsplit
from xml.etree import ElementTree
from preview import PAGES, ROOT, PUBLIC


class Page(HTMLParser):
    def __init__(self, name):
        super().__init__()
        self.ids, self.links, self.name = set(), [], name
        self.feed((ROOT / name).read_text())
        self.close()

    def handle_starttag(self, tag, attributes):
        attrs = dict(attributes)
        if 'id' in attrs:
            assert attrs['id'] not in self.ids, f"{self.name}: duplicate id {attrs['id']}"
            self.ids.add(attrs['id'])
        if tag == 'img':
            assert 'alt' in attrs, self.name
        if tag == 'meta' and attrs.get('http-equiv') == 'refresh':
            self.links.append(attrs['content'].split('url=')[1])
        for attr in ('href','src'):
            if attr in attrs:
                self.links.append(attrs[attr])


def main():
    pages = {name: Page(name) for name in PAGES}
    assets = {str(p.relative_to(ROOT)) for p in (ROOT/'assets').iterdir() if p.is_file()}
    for page in pages.values():
        for link in page.links:
            if link == 'mailto:support@kvsecure.com':
                continue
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
    print(f'{len(pages)} pages, {len(assets)} assets, local links, anchors and domain verified')


if __name__ == '__main__':
    main()

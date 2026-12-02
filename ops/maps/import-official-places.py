"""Import reusable coordinate columns and exact-link branch evidence from reviewed publishers."""
import argparse
from collections import defaultdict
from html.parser import HTMLParser
import hashlib
import json
from pathlib import Path
import re
import subprocess
from urllib.parse import urlsplit


MAP_LINK = r'https://maps\.app\.goo\.gl/[\w-]+'
CGA = {
    'kind': 'cga-contact-table',
    'url': 'https://www.cga.gov.tw/GipOpen/wSite/public/Attachment/f113072205.pdf',
    'license_url': 'https://www.cga.gov.tw/GipOpen/wSite/ct?ctNode=3233&mp=999&xItem=28755',
    'publisher': '海洋委員會海巡署',
    'country': 'TW',
}


def cga_contacts(filename):
    document = subprocess.run(['pdftotext', '-layout', str(filename), '-'],
                              capture_output=True, text=True, check=True).stdout
    if 'Google地圖位置' not in document or '座標' not in document:
        raise ValueError('Unrecognized contact-table columns')
    matches = defaultdict(list)
    row_pattern = re.compile(
        r'(https://maps\.app\.goo\.gl/)\s*N(\d{2}\.\d+)[°º]([^N]*?)'
        r'([\w-]{7,})\s+E(\d{3}\.\d+)[°º]')
    for row in row_pattern.finditer(document):
        # Read the address only inside this coordinate pair's table row.
        address = re.search(r'\b\d{3,6}\s*([\u4e00-\u9fff][^\s]+(?:號|地號))', row[3])
        if not address:
            continue
        position = (float(row[2]), float(row[5]))
        if not (21.8 < position[0] < 25.4 and 119.7 < position[1] < 122.1):
            continue
        matches[row[1]+row[4]].append((address[1], *position))
    for url, rows in matches.items():
        points = set(rows)
        if len(points) != 1:
            continue
        address, lat, lon = next(iter(points))
        yield dict(mapUrl=url, id='cga:'+hashlib.sha256(url.encode()).hexdigest()[:20], name=CGA['publisher'],
                   country=CGA['country'], address=address, lat=lat, lon=lon, level='place',
                   source='Taiwan Government Open Data', sourceUrl=CGA['url'], licenseUrl=CGA['license_url'],
                   licenses=[[CGA['publisher'],'TW-OGL-1.0']], positionField='座標')


class StructuredPlaces(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.blocks, self.block = [], None

    def handle_starttag(self, tag, attrs):
        if tag == 'script' and dict(attrs).get('type') == 'application/ld+json':
            self.block = []

    def handle_endtag(self, tag):
        if tag == 'script' and self.block is not None:
            self.blocks.append(''.join(self.block))
            self.block = None

    def handle_data(self, data):
        if self.block is not None:
            self.block.append(data)


def walk(value):
    if isinstance(value, list):
        for item in value:
            yield from walk(item)
    elif isinstance(value, dict):
        yield value
        for child in value.values():
            yield from walk(child)


def structured_branches(filename, publisher, country):
    if urlsplit(publisher).scheme != 'https':
        raise ValueError('Expected a reviewed HTTPS publisher')
    parser = StructuredPlaces()
    parser.feed(filename.read_text(errors='replace'))
    for raw in parser.blocks:
        try:
            objects = json.loads(raw)
        except ValueError:
            continue
        for entity in walk(objects):
            postal = entity.get('address')
            if not isinstance(postal, dict):
                continue
            street = postal.get('streetAddress')
            name = entity.get('name')
            links = [entity.get('hasMap'), entity.get('sameAs')]
            for link in (item for value in links for item in (value if isinstance(value,list) else [value])):
                if isinstance(name,str) and isinstance(street,str) and isinstance(link,str) and re.fullmatch(MAP_LINK,link):
                    yield dict(mapUrl=link, name=name, address=street, country=country, sourceUrl=publisher)


class ListedBranches(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.name, self.parts, self.heading, self.address = None, [], None, None
        self.records = []

    def handle_starttag(self, tag, attrs):
        if tag in ('h2','h3','h4'):
            self.heading, self.parts = tag, []
        elif tag == 'a' and self.name and self.address:
            link = dict(attrs).get('href','')
            if re.fullmatch(MAP_LINK, link):
                self.records.append((self.name, self.address, link))
                self.name, self.address = None, None

    def handle_endtag(self, tag):
        if tag == self.heading:
            self.name = ' '.join(''.join(self.parts).split())
            self.address, self.heading = None, None

    def handle_data(self, data):
        if self.heading:
            self.parts.append(data)
        elif self.name and re.match(r'^\s*\d+[\d/– -]*\s+\S.+,\s*\S', data):
            self.address = ' '.join(data.split())


def listed_branches(filename, publisher, country):
    parser = ListedBranches()
    parser.feed(filename.read_text(errors='replace'))
    for name, address, url in parser.records:
        yield dict(mapUrl=url, name=name, address=address, country=country, sourceUrl=publisher)


def published_page(filename, publisher, kind):
    raw = filename.read_text(errors='replace')
    if kind == 'jp-operator':
        title = re.search(r'<title>([^<]+)</title>',raw)
        offers = defaultdict(set)
        for match in re.finditer(r'住所\s+([^<]+)<br',raw):
            nearby = raw[match.end():match.end()+1200]
            for link in re.findall(MAP_LINK,nearby):
                offers[link].add(' '.join(match[1].split()))
        for link, addresses in offers.items():
            if len(addresses) == 1 and title:
                yield dict(mapUrl=link, name=title[1].split('｜')[0], address=next(iter(addresses)),
                           country='JP', sourceUrl=publisher)
    elif kind == 'th-park':
        title = re.search(r'<title>([^<]+)</title>',raw)
        fields = title[1].split(' | ') if title else []
        if len(fields) >= 3 and re.match(r'^\d+,.+District,.+\d{5}',fields[-1]):
            yield dict(name=fields[0],address=fields[-1],country='TH',sourceUrl=publisher)
    elif kind == 'tw-tourism':
        title = re.search(r'<meta[^>]+property="og:title"[^>]+content="([^"]+)"',raw)
        address = re.search(r'"address":"([^"]+)","management":',raw)
        if title and address:
            yield dict(name=re.split(r'[－|｜]',title[1])[0],address=address[1],country='TW',sourceUrl=publisher)


def nlsc_facilities(filename):
    source = 'https://data.gov.tw/dataset/139251'
    for item in json.loads(filename.read_text()):
        fields = ('id','name','addr','lat','lon')
        if any(not item.get(field) for field in fields) or item.get('type') != 'Point':
            continue
        lat, lon = float(item['lat']), float(item['lon'])
        if 21.8 < lat < 25.4 and 119.7 < lon < 122.1:
            yield dict(id='nlsc:'+item['id'],name=item['name'],address=item['addr'],
                       country='TW',level='place',lat=lat,lon=lon,source='Taiwan Government Open Data',
                       sourceUrl=source,licenseUrl=source,positionField='NLSC lon/lat',
                       licenses=[['內政部國土測繪中心','TW-OGL-1.0']])


def wikidata_localities(filename):
    for identifier, locality in json.loads(filename.read_text())['entities'].items():
        claims = locality.get('claims', {})
        def values(key):
            return set(row.get('mainsnak',{}).get('datavalue',{}).get('value',{}).get('id') for row in claims.get(key,[]))
        if 'Q869' not in values('P17') or 'Q1077097' not in values('P31'):
            continue
        labels = locality.get('labels',{})
        latin = labels.get('en',{}).get('value','')
        thai = re.sub(r'^ตำบล','',labels.get('th',{}).get('value','')).strip()
        if latin and thai:
            yield dict(country='TH',latin=latin,native=thai,sourceUrl='https://www.wikidata.org/wiki/'+identifier)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest='source',required=True)
    cga = sub.add_parser('cga-contact-table')
    cga.add_argument('input',type=Path)
    cga.add_argument('output',type=Path)
    wiki = sub.add_parser('wikidata-localities')
    wiki.add_argument('input',type=Path)
    wiki.add_argument('output',type=Path)
    page = sub.add_parser('publisher-page')
    page.add_argument('input',type=Path)
    page.add_argument('output',type=Path)
    page.add_argument('--publisher',required=True)
    page.add_argument('--kind',required=True,choices=['jp-operator','th-park','tw-tourism'])
    nlsc = sub.add_parser('nlsc-facilities')
    nlsc.add_argument('input',type=Path)
    nlsc.add_argument('output',type=Path)
    html = sub.add_parser('structured-branches')
    html.add_argument('input',type=Path)
    html.add_argument('output',type=Path)
    html.add_argument('--publisher',required=True)
    html.add_argument('--country',required=True,choices=['TH','KR','JP','TW'])
    html.add_argument('--listed',action='store_true')
    args = parser.parse_args()
    if args.source == 'cga-contact-table':
        records = list(cga_contacts(args.input))
    elif args.source == 'wikidata-localities':
        records = list(wikidata_localities(args.input))
    elif args.source == 'publisher-page':
        records = list(published_page(args.input,args.publisher,args.kind))
    elif args.source == 'nlsc-facilities':
        records = list(nlsc_facilities(args.input))
    else:
        read = listed_branches if args.listed else structured_branches
        records = list(read(args.input,args.publisher,args.country))
    args.output.write_text(json.dumps(records,ensure_ascii=False,indent=2)+'\n')
    print(len(records))


if __name__ == '__main__':
    main()

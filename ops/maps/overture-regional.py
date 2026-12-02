"""Stream the Overture Places release shards that intersect the regional index."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import io
import json
import struct
from pathlib import Path

import pyarrow.parquet as parquet
import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry


def intersects(left, right):
    return all(left[i] <= right[i + 2] and right[i] <= left[i + 2] for i in (0, 1))


def client():
    session = requests.Session()
    session.mount('https://', HTTPAdapter(max_retries=Retry(
        total=3, backoff_factor=0.3, status_forcelist=(429, 500, 502, 503, 504))))
    return session


class RangeFile(io.RawIOBase):
    def __init__(self, url, size):
        self.url, self.size = url, size
        self.position = 0
        self.session = client()
        trailer = self.fetch(size - 8, size)
        length, signature = struct.unpack('<I4s', trailer)
        if signature != b'PAR1' or length > min(size - 8, 64 * 1024 * 1024):
            raise ValueError('Invalid Parquet footer')
        self.footer_start = size - 8 - length
        self.footer = self.fetch(self.footer_start, size - 8) + trailer

    def fetch(self, start, end):
        # Give each byte range a distinct cache key. Verify the response before reading.
        with self.session.get(self.url, params={'voyage_range': f'{start}-{end}'},
                              headers={'Range': f'bytes={start}-{end-1}'},
                              stream=True, timeout=(12, 75)) as response:
            expected = f'bytes {start}-{end-1}/{self.size}'
            if response.status_code != 206 or response.headers.get('Content-Range') != expected:
                raise IOError(f'Unexpected range response {response.status_code} for {start}:{end}')
            payload = response.content
            if len(payload) != end - start:
                raise IOError('Truncated Parquet range')
            return payload

    def seekable(self):
        return True

    def readable(self):
        return True

    def tell(self):
        return self.position

    def seek(self, offset, whence=io.SEEK_SET):
        origins = {io.SEEK_SET: 0, io.SEEK_CUR: self.position, io.SEEK_END: self.size}
        self.position = origins[whence] + offset
        return self.position

    def read(self, size=-1):
        start = self.position
        end = self.size if size < 0 else min(self.size, start + size)
        if start >= end:
            return b''
        self.position = end
        if start >= self.footer_start:
            return self.footer[start-self.footer_start:end-self.footer_start]
        if end > self.footer_start:
            return self.fetch(start, self.footer_start) + self.footer[:end-self.footer_start]
        return self.fetch(start, end)

    def close(self):
        self.session.close()
        super().close()


def regional_groups(source, regions):
    indices = {source.metadata.schema.column(i).path: i for i in range(source.metadata.num_columns)}
    columns = [indices[f'bbox.{key}'] for key in ('xmin','ymin','xmax','ymax')]
    for i in range(source.num_row_groups):
        stats = [source.metadata.row_group(i).column(j).statistics for j in columns]
        if not all(s and s.has_min_max for s in stats):
            yield i
            continue
        extent = [stats[0].min, stats[1].min, stats[2].max, stats[3].max]
        if any(intersects(extent, region) for region in regions):
            yield i


def extract(item, regions, directory):
    if not any(intersects(item['bbox'], region) for region in regions):
        return
    asset = item['assets']['aws']
    output = directory / (item['id'] + '.parquet')
    staging = output.with_suffix('.building')
    with RangeFile(asset['href'], asset['file:size']) as remote:
        # Pre-buffering coalesces adjacent column ranges; one shard is read per worker.
        source = parquet.ParquetFile(remote, pre_buffer=True)
        groups = list(regional_groups(source, regions))
        print(f"{item['id']}: {len(groups)}/{source.num_row_groups} row groups intersect", flush=True)
        if not groups:
            return
        columns = ('id','names','addresses','bbox','basic_category','confidence','sources','operating_status')
        # Row group bounding boxes are conservative. The index builder filters exact coordinates.
        with parquet.ParquetWriter(staging, source.read_row_group(groups[0], columns=columns).schema) as writer:
            for n, group in enumerate(groups):
                writer.write_table(source.read_row_group(group, columns=columns))
                print(f"{item['id']}: {n+1}/{len(groups)}", flush=True)
    staging.rename(output)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--release', required=True)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    if not args.release.replace('-', '').replace('.', '').isdigit():
        parser.error('Invalid release')
    from runpy import run_path
    regions = run_path(str(Path(__file__).with_name('build-place-index.py')))['REGIONS']
    boxes = [[c,a,d,b] for areas in regions.values() for a,b,c,d in areas]
    session = client()
    catalog_url = f'https://stac.overturemaps.org/{args.release}/places/place/collection.json'
    response = session.get(catalog_url, timeout=30)
    response.raise_for_status()
    def item(link):
        result = client().get(link['href'], timeout=30)
        result.raise_for_status()
        return result.json()
    args.output.mkdir(parents=True, exist_ok=True)
    with ThreadPoolExecutor(max_workers=8) as executor:
        items = list(executor.map(item, [l for l in response.json()['links'] if l['rel']=='item']))
    with ThreadPoolExecutor(max_workers=3) as executor:
        tasks = [executor.submit(extract, i, boxes, args.output) for i in items]
        for task in tasks:
            task.result()


if __name__ == '__main__':
    main()

"""Build the optional isolated mall source from a merchant page and Wikidata."""

import argparse
import json
from html.parser import HTMLParser
from math import cos, hypot, radians
from pathlib import Path
from urllib.parse import urlsplit

COUNTRIES = {"Q869": "TH", "Q884": "KR", "Q17": "JP", "Q865": "TW"}
MALL_TYPES = {"Q11315", "Q1497364"}


class StructuredData(HTMLParser):
    def __init__(self):
        super().__init__()
        self.active = False
        self.records = []

    def handle_starttag(self, tag, attrs):
        if tag == "script":
            self.active = dict(attrs).get("type") == "application/ld+json"

    def handle_endtag(self, tag):
        if tag == "script":
            self.active = False

    def handle_data(self, data):
        if self.active:
            try:
                record = json.loads(data)
            except json.JSONDecodeError:
                return
            if isinstance(record, dict) and record.get("@type") == "ShoppingCenter":
                self.records.append(record)


def values(entity, property_id):
    return [claim["mainsnak"]["datavalue"]["value"]
            for claim in entity["claims"].get(property_id, [])
            if claim.get("rank") != "deprecated" and "datavalue" in claim["mainsnak"]]


def host(url):
    return urlsplit(url).hostname.removeprefix("www.")


def verify(page, entity):
    official, = values(entity, "P856")
    if host(official) != host(page["url"]):
        raise ValueError("Wikidata and the merchant page identify different websites")
    country, = values(entity, "P17")
    address = page["address"]
    if COUNTRIES.get(country["id"]) != address["addressCountry"]:
        raise ValueError("Country conflict")
    if not MALL_TYPES.intersection(row["id"] for row in values(entity, "P31")):
        raise ValueError("Unconfirmed mall")
    point, = values(entity, "P625")
    lat, lon = point["latitude"], point["longitude"]
    distance_m = 111195 * hypot(lat - page["geo"]["latitude"],
                                (lon - page["geo"]["longitude"]) * cos(radians(lat)))
    if point["globe"] != "http://www.wikidata.org/entity/Q2" or point["precision"] > 0.001 or distance_m > 100:
        raise ValueError("Inconsistent or imprecise coordinates")
    aliases = [page["name"], *(v["value"] for v in entity["labels"].values()),
               *(v["value"] for group in entity["aliases"].values() for v in group)]
    street, region, city, postal = (address[key] for key in (
        "streetAddress", "addressLocality", "addressRegion", "postalCode"))
    return {
        "country": address["addressCountry"], "aliases": sorted(set(aliases)),
        "street": street, "postal": postal, "official": official,
        "place": {"id": entity["id"], "name": entity["labels"]["en"]["value"],
                  "address": f"{street}, {region}, {city} {postal}", "region": region,
                  "lat": lat, "lon": lon, "level": "mall", "source": "Wikidata",
                  "release": str(entity["lastrevid"]), "licenses": [["Wikidata", "CC0-1.0"]]},
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("merchant_html", type=Path)
    parser.add_argument("wikidata_entity_json", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    page = StructuredData()
    page.feed(args.merchant_html.read_text())
    mall, = page.records
    entity, = json.loads(args.wikidata_entity_json.read_text())["entities"].values()
    result = verify(mall, entity)
    args.output.write_text(json.dumps([result], ensure_ascii=False) + "\n")


if __name__ == "__main__":
    main()

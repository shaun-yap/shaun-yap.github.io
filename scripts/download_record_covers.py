"""Download missing vinyl covers from MusicBrainz/Cover Art Archive.

Run from the repository root with:
    py -3.12 scripts/download_record_covers.py
"""

import csv
import json
import re
import sys
import time
from email.utils import parsedate_to_datetime
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen


ROOT = Path(__file__).resolve().parents[1]
CSV_PATH = ROOT / "data" / "records.csv"
COVER_DIR = ROOT / "images" / "recordcovers"
USER_AGENT = (
    "VinylRecordCoverDownloader/1.0 "
    "(https://github.com/shaun-yap/shaun-yap.github.io)"
)
MIN_REQUEST_INTERVAL = 10
MAX_RETRIES = 5


class ThrottledClient:
    def __init__(self):
        self.last_request_at = 0.0

    def _wait_for_slot(self):
        elapsed = time.monotonic() - self.last_request_at
        if elapsed < MIN_REQUEST_INTERVAL:
            time.sleep(MIN_REQUEST_INTERVAL - elapsed)

    def get(self, url, accept):
        for attempt in range(MAX_RETRIES + 1):
            self._wait_for_slot()
            self.last_request_at = time.monotonic()
            request = Request(
                url,
                headers={
                    "Accept": accept,
                    "User-Agent": USER_AGENT,
                },
            )

            try:
                with urlopen(request, timeout=30) as response:
                    return response.read(), response.headers.get("Content-Type", "")
            except HTTPError as error:
                retryable = error.code == 429 or 500 <= error.code <= 599
                if not retryable or attempt == MAX_RETRIES:
                    raise
                retry_after = error.headers.get("Retry-After")
                delay = self._retry_delay(retry_after, attempt)
                print(
                    f"HTTP {error.code}; retrying in {delay:.1f}s "
                    f"({attempt + 1}/{MAX_RETRIES})",
                    file=sys.stderr,
                )
                time.sleep(delay)
            except URLError:
                if attempt == MAX_RETRIES:
                    raise
                delay = 2 ** attempt
                print(
                    f"Network error; retrying in {delay}s "
                    f"({attempt + 1}/{MAX_RETRIES})",
                    file=sys.stderr,
                )
                time.sleep(delay)

        raise RuntimeError("Request retry loop ended unexpectedly")

    @staticmethod
    def _retry_delay(retry_after, attempt):
        if retry_after:
            try:
                return max(float(retry_after), MIN_REQUEST_INTERVAL)
            except ValueError:
                try:
                    retry_at = parsedate_to_datetime(retry_after).timestamp()
                    return max(retry_at - time.time(), MIN_REQUEST_INTERVAL)
                except (TypeError, ValueError, OverflowError):
                    pass
        return max(2 ** attempt, MIN_REQUEST_INTERVAL)


def normalize(value):
    return re.sub(r"\s+", " ", str(value or "")).strip().casefold()


def cover_stem(artist, vinyl):
    name = re.sub(r'[<>:"/\\|?*\x00-\x1f]', "-", f"{artist} - {vinyl}")
    name = re.sub(r"\s+", " ", name).strip(" .-_")
    return name[:140].rstrip(" .-_") or "vinyl-cover"


def find_existing_cover(artist, vinyl):
    stem = cover_stem(artist, vinyl).casefold()
    extensions = {".jpg", ".jpeg", ".png", ".webp"}
    candidates = sorted(COVER_DIR.iterdir(), key=lambda path: path.name.casefold())
    return next(
        (
            path
            for path in candidates
            if path.is_file()
            and path.suffix.casefold() in extensions
            and (
                path.stem.casefold() == stem
                or path.stem.casefold().startswith(f"{stem}-")
            )
        ),
        None,
    )


def find_header(fieldnames, name):
    for fieldname in fieldnames:
        if fieldname.strip().casefold() == name.casefold():
            return fieldname
    raise ValueError(f"records.csv is missing the {name!r} column")


def search_release(client, artist, vinyl):
    escape_term = lambda value: re.sub(r'([+\-&|!(){}\[\]^"~*?:\\/])', r"\\\1", value)
    query = (
        f'artist:"{escape_term(artist)}" AND '
        f'release:"{escape_term(vinyl)}" AND format:Vinyl'
    )
    url = "https://musicbrainz.org/ws/2/release/?" + urlencode(
        {"query": query, "fmt": "json", "limit": 5}
    )
    body, _ = client.get(url, "application/json")
    releases = json.loads(body.decode("utf-8")).get("releases", [])
    if not releases:
        return None

    exact_title = normalize(vinyl)
    return next(
        (release for release in releases if normalize(release.get("title")) == exact_title),
        releases[0],
    )


def cover_filename(artist, vinyl, release_id, content_type):
    extension = {
        "image/jpeg": ".jpg",
        "image/png": ".png",
        "image/webp": ".webp",
    }.get(content_type.split(";", 1)[0].strip().lower())
    if not extension:
        raise ValueError(f"Cover Art Archive returned unsupported type: {content_type}")

    return f"{cover_stem(artist, vinyl)}-{release_id[:8]}{extension}"


def download_cover(client, release_id):
    url = f"https://coverartarchive.org/release/{release_id}/front-250"
    return client.get(url, "image/*")


def save_records(fieldnames, records):
    temporary_path = CSV_PATH.with_suffix(".csv.tmp")
    with temporary_path.open("w", encoding="utf-8", newline="") as csv_file:
        writer = csv.DictWriter(csv_file, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(records)
    temporary_path.replace(CSV_PATH)


def main():
    with CSV_PATH.open("r", encoding="utf-8-sig", newline="") as csv_file:
        reader = csv.DictReader(csv_file)
        fieldnames = reader.fieldnames
        if not fieldnames:
            raise ValueError("records.csv has no header row")
        records = list(reader)

    cover_field = find_header(fieldnames, "cover")
    artist_field = find_header(fieldnames, "artist")
    vinyl_field = find_header(fieldnames, "vinyl")
    priority_field = find_header(fieldnames, "priority")
    COVER_DIR.mkdir(parents=True, exist_ok=True)
    client = ThrottledClient()
    downloaded = 0
    linked = 0
    skipped = 0

    processing_order = sorted(
        enumerate(records, start=2),
        key=lambda item: (
            normalize(item[1].get(priority_field)) != "high",
            item[0],
        ),
    )
    for index, record in processing_order:
        if str(record.get(cover_field) or "").strip():
            print(f"Row {index}: cover path already set; skipped.")
            skipped += 1
            continue

        artist = str(record.get(artist_field) or "").strip()
        vinyl = str(record.get(vinyl_field) or "").strip()
        if not artist or not vinyl:
            print(f"Row {index}: missing artist or vinyl; skipped.")
            skipped += 1
            continue

        existing_cover = find_existing_cover(artist, vinyl)
        if existing_cover:
            record[cover_field] = existing_cover.name
            save_records(fieldnames, records)
            print(f"Linked existing cover {existing_cover.name}")
            linked += 1
            continue

        release = search_release(client, artist, vinyl)
        if not release or not release.get("id"):
            print(f"No MusicBrainz release found: {artist} — {vinyl}")
            skipped += 1
            continue

        try:
            image_data, content_type = download_cover(client, release["id"])
        except HTTPError as error:
            if error.code == 404:
                print(f"No cover art available: {artist} — {vinyl}")
                skipped += 1
                continue
            raise

        filename = cover_filename(artist, vinyl, release["id"], content_type)
        cover_path = COVER_DIR / filename
        cover_path.write_bytes(image_data)
        record[cover_field] = filename
        save_records(fieldnames, records)
        downloaded += 1
        print(f"Saved {filename}")

    print(f"Finished: downloaded {downloaded}; linked existing {linked}; skipped {skipped}.")


if __name__ == "__main__":
    try:
        main()
    except (HTTPError, URLError, OSError, ValueError, json.JSONDecodeError) as error:
        print(f"Cover download failed: {error}", file=sys.stderr)
        sys.exit(1)

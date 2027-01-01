"""Download missing vinyl covers from MusicBrainz, Discogs, then iTunes.

When no vinyl release or vinyl cover art is available, fall back to the
album release and record that fallback in the CSV notes.

Discogs lookups use the personal access token in the repository-root
``DisCog token`` file, which is excluded from version control.
MusicBrainz HTTP 503 responses start a persisted 10-minute cooldown.

Run from the repository root with:
    py -3.12 scripts/download_record_covers.py
"""

import csv
import json
import random
import re
import sys
import time
from email.utils import parsedate_to_datetime
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode, urlparse
from urllib.request import Request, urlopen


ROOT = Path(__file__).resolve().parents[1]
CSV_PATH = ROOT / "data" / "records.csv"
COVER_DIR = ROOT / "images" / "recordcovers"
DISCOGS_TOKEN_PATH = ROOT / "DisCog token"
MUSICBRAINZ_COOLDOWN_PATH = ROOT / ".musicbrainz_cooldown"
USER_AGENT = (
    "VinylRecordCoverDownloader/1.2 "
    "(https://github.com/shaun-yap/shaun-yap.github.io)"
)
MIN_REQUEST_INTERVAL = 10
REQUEST_INTERVAL_JITTER_SECONDS = 2
HTTP_503_PAUSE_SECONDS = 600
MUSICBRAINZ_COOLDOWN_SECONDS = 600
MAX_RETRIES = 5


class MusicBrainzUnavailable(RuntimeError):
    pass


class ThrottledClient:
    def __init__(self):
        self.last_request_at = 0.0
        self.current_record = None
        self.records_with_503 = []
        self.musicbrainz_disabled_until = self._read_musicbrainz_cooldown()
        self.musicbrainz_cooldown_notice_printed = False

    @staticmethod
    def _read_musicbrainz_cooldown():
        if not MUSICBRAINZ_COOLDOWN_PATH.is_file():
            return 0.0
        try:
            return float(MUSICBRAINZ_COOLDOWN_PATH.read_text(encoding="utf-8"))
        except ValueError as error:
            raise ValueError(
                f"Invalid MusicBrainz cooldown in {MUSICBRAINZ_COOLDOWN_PATH.name}"
            ) from error

    @staticmethod
    def _is_musicbrainz_url(url):
        return urlparse(url).hostname in {
            "musicbrainz.org",
            "coverartarchive.org",
        }

    def _pause_musicbrainz(self):
        self.musicbrainz_disabled_until = (
            time.time() + MUSICBRAINZ_COOLDOWN_SECONDS
        )
        temporary_path = MUSICBRAINZ_COOLDOWN_PATH.with_suffix(".tmp")
        temporary_path.write_text(
            str(self.musicbrainz_disabled_until), encoding="utf-8"
        )
        temporary_path.replace(MUSICBRAINZ_COOLDOWN_PATH)
        self.musicbrainz_cooldown_notice_printed = False

    def _wait_for_slot(self):
        jitter = max(0, REQUEST_INTERVAL_JITTER_SECONDS)
        interval = MIN_REQUEST_INTERVAL + jitter + random.uniform(-jitter, jitter)
        elapsed = time.monotonic() - self.last_request_at
        if elapsed < interval:
            time.sleep(interval - elapsed)

    def get(self, url, accept, extra_headers=None):
        is_musicbrainz = self._is_musicbrainz_url(url)
        if is_musicbrainz and time.time() < self.musicbrainz_disabled_until:
            remaining = self.musicbrainz_disabled_until - time.time()
            raise MusicBrainzUnavailable(
                f"MusicBrainz is paused for another {remaining:.0f} seconds."
            )

        for attempt in range(MAX_RETRIES + 1):
            self._wait_for_slot()
            self.last_request_at = time.monotonic()
            headers = {
                "Accept": accept,
                "User-Agent": USER_AGENT,
            }
            if extra_headers:
                headers.update(extra_headers)
            request = Request(
                url,
                headers=headers,
            )

            try:
                with urlopen(request, timeout=30) as response:
                    return response.read(), response.headers.get("Content-Type", "")
            except HTTPError as error:
                if error.code == 503:
                    if (
                        self.current_record
                        and self.current_record not in self.records_with_503
                    ):
                        self.records_with_503.append(self.current_record)
                    if is_musicbrainz:
                        self._pause_musicbrainz()
                        raise MusicBrainzUnavailable(
                            "MusicBrainz returned HTTP 503; lookups are paused "
                            "for 10 minutes."
                        ) from error
                    if attempt == MAX_RETRIES:
                        raise
                    print(
                        f"HTTP 503; waiting {HTTP_503_PAUSE_SECONDS}s before retry",
                        file=sys.stderr,
                    )
                    time.sleep(HTTP_503_PAUSE_SECONDS)
                    continue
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


def artist_sort_key(value):
    artist = re.sub(r"^the\s+", "", str(value or "").strip(), flags=re.IGNORECASE)
    return normalize(artist)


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


def search_release(client, artist, vinyl, require_vinyl=True):
    escape_term = lambda value: re.sub(r'([+\-&|!(){}\[\]^"~*?:\\/])', r"\\\1", value)
    query = (
        f'artist:"{escape_term(artist)}" AND '
        f'release:"{escape_term(vinyl)}"'
    )
    if require_vinyl:
        query += " AND format:Vinyl"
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


def add_fallback_note(record, notes_field):
    note = "Used album instead of vinyl cover"
    existing = str(record.get(notes_field) or "").strip()
    if note.casefold() not in existing.casefold():
        record[notes_field] = f"{existing}; {note}" if existing else note


def cover_filename(artist, vinyl, release_id, content_type):
    extension = {
        "image/jpeg": ".jpg",
        "image/png": ".png",
        "image/webp": ".webp",
    }.get(content_type.split(";", 1)[0].strip().lower())
    if not extension:
        raise ValueError(f"Unsupported image content type: {content_type}")

    return f"{cover_stem(artist, vinyl)}-{release_id[:8]}{extension}"


def download_cover(client, release_id):
    url = f"https://coverartarchive.org/release/{release_id}/front-250"
    return client.get(url, "image/*")


def download_musicbrainz_cover(client, artist, vinyl):
    release = search_release(client, artist, vinyl, require_vinyl=True)
    used_album_fallback = False
    if not release or not release.get("id"):
        release = search_release(client, artist, vinyl, require_vinyl=False)
        used_album_fallback = bool(release and release.get("id"))
    if not release or not release.get("id"):
        return None

    try:
        image_data, content_type = download_cover(client, release["id"])
    except HTTPError as error:
        if error.code != 404:
            raise
        if used_album_fallback:
            return None

        album_release = search_release(client, artist, vinyl, require_vinyl=False)
        if not album_release or not album_release.get("id"):
            return None
        try:
            image_data, content_type = download_cover(client, album_release["id"])
        except HTTPError as album_error:
            if album_error.code == 404:
                return None
            raise
        release = album_release
        used_album_fallback = True

    return image_data, content_type, release["id"], used_album_fallback


def search_itunes(client, artist, vinyl):
    url = "https://itunes.apple.com/search?" + urlencode(
        {"term": f"{artist} {vinyl}", "entity": "album", "limit": 50}
    )
    body, _ = client.get(url, "application/json")
    results = json.loads(body.decode("utf-8")).get("results", [])

    exact_artist = normalize(artist)
    exact_title = normalize(vinyl)
    for result in results:
        if (
            normalize(result.get("artistName")) == exact_artist
            and normalize(result.get("collectionName")) == exact_title
        ):
            return result
    return next(
        (
            result
            for result in results
            if normalize(result.get("collectionName")) == exact_title
        ),
        None,
    )


def download_itunes_cover(client, artist, vinyl):
    result = search_itunes(client, artist, vinyl)
    if not result:
        return None

    artwork_url = str(result.get("artworkUrl100") or "").strip()
    if not artwork_url:
        return None

    artwork_url = re.sub(r"\d+x\d+bb", "600x600bb", artwork_url)
    try:
        image_data, content_type = client.get(artwork_url, "image/*")
    except HTTPError as error:
        if error.code == 404:
            return None
        raise
    collection_id = str(result.get("collectionId") or "itunes")
    return image_data, content_type, collection_id


def search_discogs(client, token, artist, vinyl):
    url = "https://api.discogs.com/database/search?" + urlencode(
        {
            "artist": artist,
            "release_title": vinyl,
            "type": "release",
            "per_page": 50,
        }
    )
    body, _ = client.get(
        url,
        "application/json",
        {"Authorization": f"Discogs token={token}"},
    )
    results = json.loads(body.decode("utf-8")).get("results", [])
    exact_artist = normalize(artist)
    exact_title = normalize(vinyl)

    for result in results:
        title = str(result.get("title") or "")
        result_artist, separator, result_title = title.partition(" - ")
        if separator:
            artist_matches = normalize(result_artist) == exact_artist
        else:
            artist_matches = True
            result_title = title
        if artist_matches and normalize(result_title) == exact_title:
            return result
    return None


def download_discogs_cover(client, token, artist, vinyl):
    result = search_discogs(client, token, artist, vinyl)
    if not result:
        return None

    artwork_url = str(result.get("cover_image") or "").strip()
    if not artwork_url or artwork_url.casefold().endswith("/spacer.gif"):
        return None
    try:
        image_data, content_type = client.get(artwork_url, "image/*")
    except HTTPError as error:
        if error.code == 404:
            return None
        raise
    release_id = str(result.get("id") or "discogs")
    return image_data, content_type, release_id


def save_records(fieldnames, records):
    temporary_path = CSV_PATH.with_suffix(".csv.tmp")
    with temporary_path.open("w", encoding="utf-8", newline="") as csv_file:
        writer = csv.DictWriter(csv_file, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(records)
    temporary_path.replace(CSV_PATH)


def print_lookup_summary(not_found_records, records_with_503):
    print("\nLookup issues:")
    if not_found_records:
        print("No cover found:")
        for artist, vinyl, reason in not_found_records:
            print(f"  - {artist} — {vinyl}: {reason}")
    else:
        print("No cover found: none")

    if records_with_503:
        print("Records that received HTTP 503 responses:")
        for artist, vinyl in records_with_503:
            print(f"  - {artist} — {vinyl}")
    else:
        print("Records that received HTTP 503 responses: none")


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
    notes_field = find_header(fieldnames, "notes")
    COVER_DIR.mkdir(parents=True, exist_ok=True)
    discogs_token = (
        DISCOGS_TOKEN_PATH.read_text(encoding="utf-8").strip()
        if DISCOGS_TOKEN_PATH.is_file()
        else ""
    )
    if not discogs_token:
        print(
            f"Discogs lookup disabled: add a personal access token to "
            f"{DISCOGS_TOKEN_PATH.name}.",
            file=sys.stderr,
        )
    client = ThrottledClient()
    downloaded = 0
    linked = 0
    skipped = 0
    not_found_records = []

    def processing_key(item):
        row_number, record = item
        is_high_priority = normalize(record.get(priority_field)) == "high"
        return (
            not is_high_priority,
            row_number if is_high_priority else 0,
            "" if is_high_priority else artist_sort_key(record.get(artist_field)),
        )

    processing_order = sorted(
        enumerate(records, start=2),
        key=processing_key,
    )
    try:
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

            client.current_record = (artist, vinyl)
            try:
                musicbrainz_cover = download_musicbrainz_cover(
                    client, artist, vinyl
                )
            except MusicBrainzUnavailable as error:
                if not client.musicbrainz_cooldown_notice_printed:
                    print(str(error), file=sys.stderr)
                    client.musicbrainz_cooldown_notice_printed = True
                musicbrainz_cover = None

            used_album_fallback = False
            if musicbrainz_cover:
                (
                    image_data,
                    content_type,
                    release_id,
                    used_album_fallback,
                ) = musicbrainz_cover
            else:
                fallback_cover = (
                    download_discogs_cover(client, discogs_token, artist, vinyl)
                    if discogs_token
                    else None
                )
                if not fallback_cover:
                    fallback_cover = download_itunes_cover(client, artist, vinyl)
                if not fallback_cover:
                    reason = "No cover found by MusicBrainz, Discogs, or iTunes"
                    print(f"{reason}: {artist} — {vinyl}")
                    not_found_records.append((artist, vinyl, reason))
                    skipped += 1
                    continue
                image_data, content_type, release_id = fallback_cover
                used_album_fallback = True

            filename = cover_filename(artist, vinyl, release_id, content_type)
            cover_path = COVER_DIR / filename
            cover_path.write_bytes(image_data)
            record[cover_field] = filename
            if used_album_fallback:
                add_fallback_note(record, notes_field)
            save_records(fieldnames, records)
            downloaded += 1
            print(f"Saved {filename}")
    finally:
        print_lookup_summary(not_found_records, client.records_with_503)

    print(f"Finished: downloaded {downloaded}; linked existing {linked}; skipped {skipped}.")


if __name__ == "__main__":
    try:
        main()
    except (HTTPError, URLError, OSError, ValueError, json.JSONDecodeError) as error:
        print(f"Cover download failed: {error}", file=sys.stderr)
        sys.exit(1)
    finally:
        if sys.stdin.isatty():
            try:
                input("Press Enter to close...")
            except EOFError:
                pass

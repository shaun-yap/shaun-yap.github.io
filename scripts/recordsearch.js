// Customize these values to rename or localize CSV fields in the page.
const HEADER_LABELS = {
  cover: "Cover image",
  artist: "Artist",
  vinyl: "Vinyl",
  priority: "Priority",
  sweelee: "Swee Lee",
  vinylvox: "Vinyl Vox",
  analogueseduction: "Analogue Seduction",
  boughtprice: "Bought price",
  boughtdate: "Bought date",
  notes: "Notes"
};

const UI_TEXT = {
  rateLoading: "Fetching MYR to JPY rate...",
  rateUnavailable: "Could not load the live MYR → JPY rate.",
  conversionUnavailable: "JPY conversion unavailable",
  noVendorPrice: "No vendor pricing available",
  noSearchResults: "No matching records found.",
  searchPlaceholder: "Search by artist or vinyl...",
  lowestPrice: "Lowest",
  coverSearching: "Finding cover...",
  coverUnavailable: "Cover not found",
  coverLookupFailed: "Cover lookup unavailable"
};

const VENDORS = [
  { key: "sweelee", label: HEADER_LABELS.sweelee },
  { key: "vinylvox", label: HEADER_LABELS.vinylvox },
  { key: "analogueseduction", label: HEADER_LABELS.analogueseduction }
];

const RATE_PROVIDERS = [
  {
    name: "Frankfurter",
    url: "https://api.frankfurter.dev/v1/latest?base=MYR&symbols=JPY",
    getRate: (data) => data?.rates?.JPY,
    getDate: (data) => data?.date
  },
  {
    name: "ExchangeRate-API",
    url: "https://open.er-api.com/v6/latest/MYR",
    getRate: (data) => data?.rates?.JPY,
    getDate: (data) => data?.time_last_update_utc
  }
];

const COVER_LOOKUPS = new Map();

function normalizeRecord(row) {
  return Object.fromEntries(
    Object.entries(row).map(([key, value]) => [key.trim().toLowerCase(), value])
  );
}

function parsePrice(raw) {
  if (raw === null || raw === undefined) return null;
  const cleaned = String(raw).replace(/[^0-9.]/g, "").trim();
  if (!cleaned) return null;
  const price = Number(cleaned);
  return Number.isFinite(price) && price > 0 ? price : null;
}

function getVendors(record) {
  return VENDORS.flatMap(({ key, label }) => {
    const price = parsePrice(record[key]);
    return price === null ? [] : [{ key, label, price }];
  });
}

function hasBoughtPrice(record) {
  const boughtPrice = record.boughtprice ?? record["bought price"];
  return String(boughtPrice ?? "").trim() !== "";
}

function getTopTwentyRecords(records) {
  return records
    .filter((record) => String(record.priority || "").trim().toLowerCase() === "high")
    .filter((record) => !hasBoughtPrice(record))
    .slice(0, 20);
}

async function getMyrToJpyRate() {
  const failures = [];
  for (const provider of RATE_PROVIDERS) {
    try {
      const response = await fetch(provider.url);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);

      const data = await response.json();
      const rate = Number(provider.getRate(data));
      if (!Number.isFinite(rate) || rate <= 0) {
        throw new Error("Response did not include a valid JPY rate");
      }
      return { rate, date: provider.getDate(data), source: provider.name };
    } catch (error) {
      failures.push(`${provider.name}: ${error.message}`);
    }
  }

  throw new Error(failures.join("; "));
}

function assetUrl(path) {
  const baseUrl = String(window.SITE_BASEURL || "").replace(/\/+$/, "");
  return `${baseUrl}${path.startsWith("/") ? path : `/${path}`}`;
}

function formatJpy(amount, rate) {
  if (amount === null) return UI_TEXT.noVendorPrice;
  if (!rate) return UI_TEXT.conversionUnavailable;
  return `≈ ¥${Math.round(amount * rate).toLocaleString()} (${rate.toFixed(2)} JPY/MYR)`;
}

function formatConversion(vendors, rate) {
  if (!vendors.length) return UI_TEXT.noVendorPrice;
  if (!rate) return UI_TEXT.conversionUnavailable;

  const converted = vendors.map(({ price }) => Math.round(price * rate));
  const lowest = Math.min(...converted).toLocaleString();
  const highest = Math.max(...converted).toLocaleString();
  const amount = converted.length === 1 ? `≈ ¥${lowest}` : `≈ ¥${lowest}–¥${highest}`;
  return `${amount} (${rate.toFixed(2)} JPY/MYR)`;
}

function fieldMatchScore(query, field) {
  const queryTokens = normalizeText(query).split(/\s+/).filter(Boolean);
  const fieldTokens = normalizeText(field).split(/\s+/).filter(Boolean);
  if (!queryTokens.length || !fieldTokens.length) return 0;

  const matched = queryTokens.filter((token) => tokenMatches(token, fieldTokens)).length;
  return matched / queryTokens.length;
}

async function lookupItunesCover(artist, vinyl) {
  const url = new URL("https://itunes.apple.com/search");
  url.searchParams.set("term", `${artist} ${vinyl}`);
  url.searchParams.set("entity", "album");
  url.searchParams.set("limit", "50");

  const response = await fetch(url, { headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error(`iTunes cover search failed (HTTP ${response.status})`);

  const data = await response.json();
  const results = Array.isArray(data.results) ? data.results : [];
  const candidates = results
    .filter((result) => typeof result.artworkUrl100 === "string" && result.artworkUrl100.startsWith("https://"))
    .map((result) => {
      const title = normalizeText(result.collectionName);
      const artistName = normalizeText(result.artistName);
      const titleScore = fieldMatchScore(vinyl, title);
      const artistScore = fieldMatchScore(artist, artistName);
      const exactTitle = title === normalizeText(vinyl);
      const exactArtist = artistName === normalizeText(artist);
      return {
        artwork: result.artworkUrl100,
        score: titleScore * 10 + artistScore * 3 + (exactTitle ? 10 : 0) + (exactArtist ? 2 : 0),
        titleScore,
        artistScore
      };
    })
    .filter((result) => result.titleScore >= 0.25 && result.artistScore >= 0.5)
    .sort((left, right) => right.score - left.score);

  if (!candidates.length) return null;
  return candidates[0].artwork.replace(/\/\d+x\d+bb(?=\.)/i, "/600x600bb");
}

function queueCoverLookup(artist, vinyl) {
  const key = `${normalizeText(artist)}|${normalizeText(vinyl)}`;
  if (COVER_LOOKUPS.has(key)) return COVER_LOOKUPS.get(key);

  const lookup = lookupItunesCover(artist, vinyl);
  COVER_LOOKUPS.set(key, lookup);
  return lookup;
}

function createCover(record, artist, vinyl, root) {
  const frame = document.createElement("div");
  frame.className = "cover-frame";

  const placeholder = document.createElement("div");
  placeholder.className = "cover-placeholder";
  placeholder.setAttribute("role", "img");
  placeholder.setAttribute("aria-label", `${HEADER_LABELS.cover}: ${vinyl} by ${artist}`);
  placeholder.textContent = UI_TEXT.coverSearching;

  const image = document.createElement("img");
  image.className = "cover";
  image.alt = `${vinyl} by ${artist}`;
  image.hidden = true;
  image.addEventListener("load", () => {
    placeholder.hidden = true;
    image.hidden = false;
  });

  let lookupStarted = false;
  const findCover = () => {
    if (lookupStarted) return;
    lookupStarted = true;
    queueCoverLookup(artist, vinyl).then((coverUrl) => {
      if (!coverUrl) {
        placeholder.textContent = UI_TEXT.coverUnavailable;
        return;
      }
      image.src = coverUrl;
    }).catch((error) => {
      placeholder.textContent = UI_TEXT.coverLookupFailed;
      console.warn(`Could not find cover for "${vinyl}" by "${artist}".`, error);
    });
  };

  image.addEventListener("error", () => {
    image.hidden = true;
    placeholder.hidden = false;
    if (lookupStarted) {
      placeholder.textContent = UI_TEXT.coverUnavailable;
    } else {
      findCover();
    }
  });

  frame.append(placeholder, image);
  if (record.cover) {
    const coverPath = record.cover.split("/").map(encodeURIComponent).join("/");
    image.src = assetUrl(`/images/recordcovers/${coverPath}`);
  } else if ("IntersectionObserver" in window) {
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      findCover();
    }, { root });
    window.requestAnimationFrame(() => {
      if (frame.isConnected) observer.observe(frame);
    });
  } else {
    findCover();
  }

  return frame;
}

function createRecordCard(record, vendors, rate, featured, coverRoot) {
  const artist = record.artist || "Unknown Artist";
  const vinyl = record.vinyl || "Untitled Vinyl";
  const card = document.createElement("article");
  card.className = "record-card";
  card.appendChild(createCover(record, artist, vinyl, coverRoot || null));

  const title = document.createElement("h3");
  title.textContent = vinyl;
  title.setAttribute("aria-label", `${HEADER_LABELS.vinyl}: ${vinyl}`);

  const artistElement = document.createElement("p");
  artistElement.className = "artist";
  artistElement.textContent = `${HEADER_LABELS.artist}: ${artist}`;
  card.append(title, artistElement);

  if (featured) {
    const lowestVendor = vendors.reduce(
      (lowest, vendor) => (!lowest || vendor.price < lowest.price ? vendor : lowest),
      null
    );
    const priceElement = document.createElement("p");
    priceElement.className = "lowest-price";
    priceElement.textContent = lowestVendor
      ? `${UI_TEXT.lowestPrice}: ${lowestVendor.label} — RM ${lowestVendor.price.toFixed(2)}`
      : UI_TEXT.noVendorPrice;

    const conversionElement = document.createElement("p");
    conversionElement.className = "lowest-jpy";
    conversionElement.textContent = formatJpy(lowestVendor?.price ?? null, rate);
    card.append(priceElement, conversionElement);
    return card;
  }

  const vendorList = document.createElement("ul");
  vendorList.className = "vendor-list";
  vendors.forEach(({ label, price }) => {
    const vendor = document.createElement("li");
    vendor.textContent = `${label}: RM ${price.toFixed(2)}`;
    vendorList.appendChild(vendor);
  });

  const conversionElement = document.createElement("p");
  conversionElement.className = "lowest-jpy";
  conversionElement.textContent = formatConversion(vendors, rate);
  card.append(vendorList, conversionElement);
  return card;
}

function normalizeText(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function editDistance(left, right) {
  let previous = Array.from({ length: right.length + 1 }, (_, index) => index);

  for (let leftIndex = 1; leftIndex <= left.length; leftIndex += 1) {
    const current = [leftIndex];
    for (let rightIndex = 1; rightIndex <= right.length; rightIndex += 1) {
      const substitutionCost = left[leftIndex - 1] === right[rightIndex - 1] ? 0 : 1;
      current[rightIndex] = Math.min(
        current[rightIndex - 1] + 1,
        previous[rightIndex] + 1,
        previous[rightIndex - 1] + substitutionCost
      );
    }
    previous = current;
  }

  return previous[right.length];
}

function tokenMatches(queryToken, fieldTokens) {
  const maxDistance = queryToken.length >= 8 ? 2 : queryToken.length >= 4 ? 1 : 0;
  return fieldTokens.some((fieldToken) => {
    if (fieldToken.startsWith(queryToken)) return true;
    return maxDistance > 0 && editDistance(queryToken, fieldToken) <= maxDistance;
  });
}

function fieldMatches(query, field) {
  if (field.includes(query)) return true;
  const queryTokens = query.split(/\s+/).filter(Boolean);
  const fieldTokens = field.split(/\s+/).filter(Boolean);
  return queryTokens.every((token) => tokenMatches(token, fieldTokens));
}

function setupSearch(records, rate) {
  const input = document.getElementById("search-input");
  const results = document.getElementById("search-results");
  const topTwenty = new Set(getTopTwentyRecords(records));
  input.placeholder = UI_TEXT.searchPlaceholder;

  input.addEventListener("input", () => {
    const query = normalizeText(input.value);
    results.replaceChildren();
    if (!query) return;

    const matches = records.filter((record) => {
      const artist = normalizeText(record.artist);
      const vinyl = normalizeText(record.vinyl);
      return fieldMatches(query, artist) || fieldMatches(query, vinyl);
    });

    if (!matches.length) {
      const emptyState = document.createElement("p");
      emptyState.textContent = UI_TEXT.noSearchResults;
      results.appendChild(emptyState);
      return;
    }

    matches.forEach((record) => {
      const card = createRecordCard(record, getVendors(record), rate, false, null);
      if (hasBoughtPrice(record)) card.classList.add("search-bought");
      if (topTwenty.has(record)) card.classList.add("search-top-twenty");
      results.appendChild(card);
    });
  });
}

function setupFeatured(records, rate) {
  const grid = document.getElementById("featured-grid");
  const featured = getTopTwentyRecords(records);

  featured.forEach((record) => {
    grid.appendChild(createRecordCard(record, getVendors(record), rate, true, grid));
  });

  const previous = document.getElementById("featured-previous");
  const next = document.getElementById("featured-next");
  const step = () => {
    const card = grid.querySelector(".record-card");
    return card ? card.getBoundingClientRect().width + parseFloat(getComputedStyle(grid).gap) : 0;
  };

  previous.addEventListener("click", () => {
    grid.scrollBy({ left: -step(), behavior: "smooth" });
  });
  next.addEventListener("click", () => {
    grid.scrollBy({ left: step(), behavior: "smooth" });
  });

  let timer;
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const startAutoScroll = () => {
    window.clearInterval(timer);
    if (reduceMotion) return;
    timer = window.setInterval(() => {
      if (document.hidden || grid.matches(":hover") || grid.contains(document.activeElement)) return;
      if (grid.scrollWidth <= grid.clientWidth + 1) return;

      const atEnd = grid.scrollLeft + grid.clientWidth >= grid.scrollWidth - 2;
      grid.scrollTo({ left: atEnd ? 0 : grid.scrollLeft + step(), behavior: "smooth" });
    }, 4000);
  };

  grid.addEventListener("mouseenter", () => window.clearInterval(timer));
  grid.addEventListener("mouseleave", startAutoScroll);
  grid.addEventListener("focusin", () => window.clearInterval(timer));
  grid.addEventListener("focusout", startAutoScroll);
  document.addEventListener("visibilitychange", startAutoScroll);
  startAutoScroll();
}

document.addEventListener("DOMContentLoaded", async () => {
  const status = document.getElementById("rate-status");
  status.textContent = UI_TEXT.rateLoading;
  const records = Array.isArray(window.VINYL_DATA)
    ? window.VINYL_DATA.map(normalizeRecord)
    : [];
  let rate = null;

  try {
    const rateInfo = await getMyrToJpyRate();
    rate = rateInfo.rate;
    status.textContent = `MYR → JPY rate: ${rate.toFixed(2)} (${rateInfo.date || "latest"}, ${rateInfo.source})`;
  } catch (error) {
    status.textContent = UI_TEXT.rateUnavailable;
    console.error(error);
  }

  setupFeatured(records, rate);
  setupSearch(records, rate);
});

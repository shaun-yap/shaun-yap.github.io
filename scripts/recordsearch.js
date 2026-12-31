const IGNORE_KEYS = new Set([
  "cover",
  "artist",
  "vinyl",
  "year",
  "priority",
  "bought price",
  "boughtprice",
  "notes"
]);

const RATE_CACHE_KEY = "myr_jpy_rate_v1";
const COVER_CACHE_PREFIX = "vinyl_cover_caa_";

function parsePrice(raw) {
  if (raw === null || raw === undefined) return null;
  const cleaned = String(raw).replace(/[^0-9.]/g, "").trim();
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) && num > 0 ? num : null;
}

function isBoughtRecord(row) {
  const bought = parsePrice(row["bought price"] ?? row.boughtPrice);
  return bought !== null;
}

function extractVendors(row) {
  if (isBoughtRecord(row)) return [];
  const vendors = [];
  for (const [key, value] of Object.entries(row)) {
    const normalizedKey = key.trim().toLowerCase();
    if (IGNORE_KEYS.has(normalizedKey)) continue;
    const price = parsePrice(value);
    if (price !== null) {
      vendors.push({ name: key.trim(), price });
    }
  }
  return vendors;
}

async function getMyrToJpyRate() {
  try {
    const cached = JSON.parse(localStorage.getItem(RATE_CACHE_KEY) || "null");
    const oneDayMs = 24 * 60 * 60 * 1000;
    if (cached && Date.now() - cached.timestamp < oneDayMs && cached.rate) {
      return { rate: cached.rate, date: cached.date, source: "cache" };
    }
  } catch (_) {}

  const res = await fetch("https://api.frankfurter.app/latest?from=MYR&to=JPY");
  if (!res.ok) throw new Error("Rate fetch failed");
  const data = await res.json();
  const rate = data?.rates?.JPY;
  if (!rate) throw new Error("Missing JPY rate");

  localStorage.setItem(
    RATE_CACHE_KEY,
    JSON.stringify({ rate, date: data.date, timestamp: Date.now() })
  );
  return { rate, date: data.date, source: "live" };
}

async function lookupVinylCover(artist, vinyl, imgEl) {
  const cacheKey = `${COVER_CACHE_PREFIX}${(artist || "").toLowerCase()}__${(vinyl || "").toLowerCase()}`;
  const cachedUrl = localStorage.getItem(cacheKey);
  if (cachedUrl) {
    imgEl.src = cachedUrl;
    return;
  }

  try {
    const query = encodeURIComponent(`release:"${vinyl}" AND artist:"${artist}" AND format:Vinyl`);
    const mbRes = await fetch(
      `https://musicbrainz.org/ws/2/release/?query=${query}&fmt=json&limit=1`,
      { headers: { Accept: "application/json" } }
    );
    if (!mbRes.ok) return;
    const mbData = await mbRes.json();
    const mbid = mbData?.releases?.[0]?.id;
    if (!mbid) return;

    const caaUrl = `https://coverartarchive.org/release/${mbid}/front-250`;
    localStorage.setItem(cacheKey, caaUrl);
    imgEl.src = caaUrl;
  } catch (_) {
    // Keep fallback placeholder if lookup fails
  }
}

function attachCoverFallback(imgEl, artist, vinyl) {
  const placeholder = `${window.SITE_BASEURL || ""}/assets/images/placeholder-vinyl.png`;
  let triedApi = false;

  const triggerFallback = async () => {
    if (!triedApi) {
      triedApi = true;
      await lookupVinylCover(artist, vinyl, imgEl);
      return;
    }
    if (imgEl.dataset.placeholderApplied !== "true") {
      imgEl.dataset.placeholderApplied = "true";
      imgEl.src = placeholder;
    }
  };

  imgEl.addEventListener("error", triggerFallback);
  if (imgEl.dataset.needsLookup === "true") {
    triggerFallback();
  }
}

function formatJpy(myrAmount, rate) {
  if (myrAmount === null || !rate) return "No vendor pricing available";
  const jpy = Math.round(myrAmount * rate);
  return `Lowest: RM ${myrAmount.toFixed(2)} ≈ ¥${jpy.toLocaleString()} (${rate.toFixed(2)} JPY/MYR)`;
}

function hydrateFeaturedCards(rate) {
  document.querySelectorAll("#featured-grid .card").forEach((card) => {
    const artist = card.dataset.artist || "";
    const vinyl = card.dataset.vinyl || "";
    const img = card.querySelector("img.cover");
    if (img) attachCoverFallback(img, artist, vinyl);

    const prices = [];
    card.querySelectorAll(".vendor-list li").forEach((li) => {
      const val = parsePrice(li.dataset.price);
      if (val === null) {
        li.remove();
      } else {
        prices.push(val);
      }
    });

    const lowest = prices.length ? Math.min(...prices) : null;
    const target = card.querySelector("[data-jpy-target]");
    if (target) target.textContent = formatJpy(lowest, rate);
  });
}

function renderSearchCard(row, rate) {
  const artist = row.Artist || "Unknown Artist";
  const vinyl = row.Vinyl || "Untitled Vinyl";
  const vendors = extractVendors(row);
  const lowest = vendors.length ? Math.min(...vendors.map((v) => v.price)) : null;

  const card = document.createElement("article");
  card.className = "card";

  const img = document.createElement("img");
  img.className = "cover";
  img.alt = `${vinyl} by ${artist}`;
  img.dataset.needsLookup = row.Cover ? "false" : "true";
  img.src = row.Cover
    ? `${window.SITE_BASEURL || ""}/assets/images/${row.Cover}`
    : `${window.SITE_BASEURL || ""}/assets/images/placeholder-vinyl.png`;
  attachCoverFallback(img, artist, vinyl);

  const title = document.createElement("h3");
  title.textContent = vinyl;

  const artistEl = document.createElement("p");
  artistEl.className = "artist";
  artistEl.textContent = artist;

  const countEl = document.createElement("p");
  countEl.className = "vendor-count";
  countEl.textContent = `${vendors.length} active vendor${vendors.length === 1 ? "" : "s"}`;

  const ul = document.createElement("ul");
  ul.className = "vendor-list";
  vendors.forEach((v) => {
    const li = document.createElement("li");
    li.textContent = `${v.name}: RM ${v.price.toFixed(2)}`;
    ul.appendChild(li);
  });

  const jpyEl = document.createElement("p");
  jpyEl.className = "lowest-jpy";
  jpyEl.textContent = formatJpy(lowest, rate);

  card.append(img, title, artistEl, countEl, ul, jpyEl);
  return card;
}

function setupSearch(dataset, rate) {
  const input = document.getElementById("search-input");
  const resultsEl = document.getElementById("search-results");

  const render = () => {
    const q = input.value.trim().toLowerCase();
    resultsEl.innerHTML = "";
    if (!q) return;

    const matches = dataset.filter((row) => {
      const artist = String(row.Artist || "").toLowerCase();
      const vinyl = String(row.Vinyl || "").toLowerCase();
      return artist.includes(q) || vinyl.includes(q);
    });

    if (!matches.length) {
      resultsEl.innerHTML = "<p>No matching vinyls found.</p>";
      return;
    }

    matches.forEach((row) => resultsEl.appendChild(renderSearchCard(row, rate)));
  };

  input.addEventListener("input", render);
}

document.addEventListener("DOMContentLoaded", async () => {
  const statusEl = document.getElementById("rate-status");
  const dataset = Array.isArray(window.VINYL_DATA) ? window.VINYL_DATA : [];
  let rateInfo = { rate: null, date: null, source: "fallback" };

  try {
    rateInfo = await getMyrToJpyRate();
    statusEl.textContent = `MYR → JPY rate: ${rateInfo.rate.toFixed(2)} (${rateInfo.date || "today"}, ${rateInfo.source})`;
  } catch (_) {
    statusEl.textContent = "Could not load live MYR → JPY rate; showing MYR only.";
  }

  hydrateFeaturedCards(rateInfo.rate);
  setupSearch(dataset, rateInfo.rate);
});
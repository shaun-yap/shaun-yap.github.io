const VENDORS = [
  { key: "sweelee", name: "sweeLee" },
  { key: "vinylvox", name: "vinylVox" },
  { key: "analogueseduction", name: "analogueSeduction" }
];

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
  return VENDORS.flatMap(({ key, name }) => {
    const price = parsePrice(record[key]);
    return price === null ? [] : [{ name, price }];
  });
}

async function getMyrToJpyRate() {
  const response = await fetch("https://api.frankfurter.app/latest?from=MYR&to=JPY");
  if (!response.ok) throw new Error(`Rate fetch failed (${response.status})`);

  const data = await response.json();
  const rate = Number(data?.rates?.JPY);
  if (!Number.isFinite(rate) || rate <= 0) {
    throw new Error("The rate response did not include a valid JPY rate");
  }

  return { rate, date: data.date };
}

function assetUrl(path) {
  const baseUrl = String(window.SITE_BASEURL || "").replace(/\/+$/, "");
  return `${baseUrl}${path.startsWith("/") ? path : `/${path}`}`;
}

function formatJpy(amount, rate) {
  if (amount === null) return "No vendor pricing available";
  if (!rate) return "JPY conversion unavailable";
  return `≈ ¥${Math.round(amount * rate).toLocaleString()} (${rate.toFixed(2)} JPY/MYR)`;
}

function formatConversion(vendors, rate) {
  if (!vendors.length) return "No vendor pricing available";
  if (!rate) return "JPY conversion unavailable";

  const converted = vendors.map(({ price }) => Math.round(price * rate));
  const lowest = Math.min(...converted).toLocaleString();
  const highest = Math.max(...converted).toLocaleString();
  const amount = converted.length === 1 ? `≈ ¥${lowest}` : `≈ ¥${lowest}–¥${highest}`;
  return `${amount} (${rate.toFixed(2)} JPY/MYR)`;
}

function createRecordCard(record, vendors, rate, featured) {
  const artist = record.artist || "Unknown Artist";
  const vinyl = record.vinyl || "Untitled Vinyl";
  const card = document.createElement("article");
  card.className = "record-card";

  if (record.cover) {
    const cover = document.createElement("img");
    cover.className = "cover";
    cover.src = assetUrl(`/images/recordcovers/${record.cover}`);
    cover.alt = `${vinyl} by ${artist}`;
    cover.addEventListener("error", () => cover.remove());
    card.appendChild(cover);
  }

  const title = document.createElement("h3");
  title.textContent = vinyl;

  const artistElement = document.createElement("p");
  artistElement.className = "artist";
  artistElement.textContent = artist;
  card.append(title, artistElement);

  if (featured) {
    const lowestVendor = vendors.reduce(
      (lowest, vendor) => (!lowest || vendor.price < lowest.price ? vendor : lowest),
      null
    );
    const priceElement = document.createElement("p");
    priceElement.className = "lowest-price";
    priceElement.textContent = lowestVendor
      ? `Lowest: ${lowestVendor.name} — RM ${lowestVendor.price.toFixed(2)}`
      : "No vendor pricing available";

    const conversionElement = document.createElement("p");
    conversionElement.className = "lowest-jpy";
    conversionElement.textContent = formatJpy(lowestVendor?.price ?? null, rate);
    card.append(priceElement, conversionElement);
    return card;
  }

  const vendorList = document.createElement("ul");
  vendorList.className = "vendor-list";
  vendors.forEach(({ name, price }) => {
    const vendor = document.createElement("li");
    vendor.textContent = `${name}: RM ${price.toFixed(2)}`;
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

  input.addEventListener("input", () => {
    const query = normalizeText(input.value);
    results.replaceChildren();
    if (!query) return;

    const matches = records.filter((record) => {
      const artist = normalizeText(record.artist);
      const vinyl = normalizeText(record.vinyl);
      return fieldMatches(query, artist) || fieldMatches(query, vinyl);
    }).filter((record) => getVendors(record).length > 0);

    if (!matches.length) {
      const emptyState = document.createElement("p");
      emptyState.textContent = "No matching vinyls with vendor pricing found.";
      results.appendChild(emptyState);
      return;
    }

    matches.forEach((record) => {
      results.appendChild(createRecordCard(record, getVendors(record), rate, false));
    });
  });
}

function setupFeatured(records, rate) {
  const grid = document.getElementById("featured-grid");
  const featured = records
    .filter((record) => String(record.priority || "").trim().toLowerCase() === "high")
    .slice(0, 10);

  featured.forEach((record) => {
    grid.appendChild(createRecordCard(record, getVendors(record), rate, true));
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
  const records = Array.isArray(window.VINYL_DATA)
    ? window.VINYL_DATA.map(normalizeRecord)
    : [];
  let rate = null;

  try {
    const rateInfo = await getMyrToJpyRate();
    rate = rateInfo.rate;
    status.textContent = `MYR → JPY rate: ${rate.toFixed(2)} (${rateInfo.date || "latest"})`;
  } catch (error) {
    status.textContent = "Could not load the live MYR → JPY rate.";
    console.error(error);
  }

  setupFeatured(records, rate);
  setupSearch(records, rate);
});

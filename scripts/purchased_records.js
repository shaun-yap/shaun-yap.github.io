const RECORD_BATCH_SIZE = 12;

function normalizeRecord(row) {
  return Object.fromEntries(
    Object.entries(row).map(([key, value]) => [key.trim().toLowerCase(), value])
  );
}

function parseBoughtPrice(value) {
  const raw = String(value ?? "").trim();
  if (!raw) return null;

  const price = Number(raw.replace(/[^0-9.-]/g, ""));
  return Number.isFinite(price) && price >= 0 ? price : null;
}

function formatRinggit(amount) {
  return new Intl.NumberFormat("en-MY", {
    useGrouping: true,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(amount);
}

function assetUrl(path) {
  const baseUrl = String(window.SITE_BASEURL || "").replace(/\/+$/, "");
  return `${baseUrl}${path.startsWith("/") ? path : `/${path}`}`;
}

function createPurchaseCard(record) {
  const card = document.createElement("article");
  card.className = "purchase-card";

  const cover = String(record.cover || "").trim();
  if (cover) {
    const image = document.createElement("img");
    image.className = "purchase-cover";
    image.alt = `${record.vinyl || "Untitled Record"} by ${record.artist || "Unknown Artist"}`;
    image.loading = "lazy";
    image.decoding = "async";
    image.src = assetUrl(
      `/images/recordcovers/${cover.split("/").map(encodeURIComponent).join("/")}`
    );
    image.addEventListener("error", () => image.remove());
    card.appendChild(image);
  }

  const title = document.createElement("h2");
  title.textContent = record.vinyl || "Untitled Record";

  const artist = document.createElement("p");
  artist.textContent = `Artist: ${record.artist || "Unknown Artist"}`;

  const price = document.createElement("p");
  price.className = "purchase-price";
  price.textContent = `Bought for RM ${formatRinggit(record.boughtPrice)}`;

  const date = document.createElement("p");
  date.textContent = `Bought: ${String(record.boughtdate || "").trim() || "Date not recorded"}`;

  card.append(title, artist, price, date);
  return card;
}

document.addEventListener("DOMContentLoaded", () => {
  const grid = document.getElementById("purchased-grid");
  const totalElement = document.getElementById("purchased-total");
  const status = document.getElementById("purchased-status");
  const sentinel = document.getElementById("purchased-sentinel");
  const records = Array.isArray(window.VINYL_DATA)
    ? window.VINYL_DATA.map(normalizeRecord)
    : [];
  const purchases = records
    .map((record) => ({
      ...record,
      boughtPrice: parseBoughtPrice(record.boughtprice)
    }))
    .filter((record) => record.boughtPrice !== null);

  const total = purchases.reduce(
    (sum, record) => sum + Math.round(record.boughtPrice * 100),
    0
  ) / 100;
  totalElement.textContent = formatRinggit(total);

  if (!purchases.length) {
    status.textContent = "No purchased records with a bought price yet.";
    return;
  }

  let nextPurchase = 0;
  function appendNextBatch() {
    const batch = purchases.slice(nextPurchase, nextPurchase + RECORD_BATCH_SIZE);
    batch.forEach((purchase) => grid.appendChild(createPurchaseCard(purchase)));
    nextPurchase += batch.length;

    status.textContent = `Showing ${nextPurchase} of ${purchases.length} purchased records.`;
    if (nextPurchase >= purchases.length) {
      status.textContent = `${purchases.length} purchased records shown.`;
      observer?.disconnect();
    }
  }

  let observer;
  if ("IntersectionObserver" in window) {
    observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) appendNextBatch();
    }, { rootMargin: "500px 0px" });
    appendNextBatch();
    if (nextPurchase < purchases.length) observer.observe(sentinel);
  } else {
    while (nextPurchase < purchases.length) appendNextBatch();
  }
});

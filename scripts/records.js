const tableBody = document.getElementById("records-table-body");
const tableHead = document.getElementById("records-table-head");
const table = document.getElementById("records-table");
const status = document.getElementById("exchange-rate-status");
const recordsStatus = document.getElementById("records-load-status");
const coverArtStatus = document.getElementById("cover-art-status");
const pageSizeSelect = document.getElementById("records-page-size");
const previousPageButton = document.getElementById("records-previous-page");
const nextPageButton = document.getElementById("records-next-page");
const paginationStatus = document.getElementById("records-pagination-status");
const myrFormatter = new Intl.NumberFormat("en-MY", {
    style: "currency",
    currency: "MYR"
});
const jpyFormatter = new Intl.NumberFormat("ja-JP", {
    style: "currency",
    currency: "JPY"
});
const mobileVisibleColumnKeys = new Set([
    "vinyl", "artist", "cover", "lowestMyr", "averageMyr", "lowestJpy", "averageJpy"
]);
const mobilePriceColumnKeys = new Set(["lowestMyr", "averageMyr", "lowestJpy", "averageJpy"]);

let records = null;
let headers = [];
let columns = [];
let exchangeRate = null;
let sortKey = null;
let sortDirection = 1;
let currentPage = 1;
let failedCoverSearches = 0;
const coverState = new WeakMap();

function retailerPrices(record) {
    const retailerHeaders = headers.filter((header) => {
        const key = window.recordsCsv.canonicalHeader(header);
        return key === "sweeLee"
            || key === "vinylVox"
            || (key === header && /\(MYR\)\s*$/i.test(header));
    });
    return retailerHeaders
        .map((header) => record[window.recordsCsv.canonicalHeader(header)])
        .filter(Number.isFinite);
}

function retailerPriceSummary(record) {
    const prices = retailerPrices(record);
    if (prices.length === 0) return { lowest: null, average: null };
    return {
        lowest: Math.min(...prices),
        average: prices.length >= 2
            ? prices.reduce((sum, price) => sum + price, 0) / prices.length
            : null
    };
}
function columnDefinitions() {
    const dataColumns = headers
        .filter((header) => window.recordsCsv.canonicalHeader(header) !== "notes")
        .map((header) => {
            const key = window.recordsCsv.canonicalHeader(header);
            const labels = {
                artist: "Artist Name",
                vinyl: "Vinyl Name",
                year: "Pressing Year",
                boughtPrice: "Bought Price (MYR)",
                sweeLee: "Swee Lee (MYR)",
                vinylVox: "Vinyl Vox (MYR)",
                cover: "Cover",
                priority: "Urgency"
            };
            return {
                key,
                label: labels[key] || header,
                getValue: (record) => record[key],
                isCover: key === "cover",
                isMyr: ["boughtPrice", "sweeLee", "vinylVox"].includes(key)
                    || /\bMYR\b/i.test(header)
            };
        });

    return dataColumns.concat([
        {
            key: "lowestMyr",
            label: "Lowest Retail Price (MYR)",
            getValue: (record) => retailerPriceSummary(record).lowest,
            format: myrFormatter
        },
        {
            key: "averageMyr",
            label: "Average Retail Price (MYR)",
            getValue: (record) => retailerPriceSummary(record).average,
            format: myrFormatter
        },
        {
            key: "lowestJpy",
            label: "Lowest Retail Price (JPY)",
            getValue: (record) => {
                const price = retailerPriceSummary(record).lowest;
                return price === null || exchangeRate === null ? null : price * exchangeRate;
            },
            format: jpyFormatter
        },
        {
            key: "averageJpy",
            label: "Average Retail Price (JPY)",
            getValue: (record) => {
                const price = retailerPriceSummary(record).average;
                return price === null || exchangeRate === null ? null : price * exchangeRate;
            },
            format: jpyFormatter
        }
    ]);
}

function renderHeaders() {
    columns = columnDefinitions();
    const headerRow = document.createElement("tr");
    columns.forEach((column) => {
        const header = document.createElement("th");
        header.scope = "col";
        header.dataset.columnKey = column.key;
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = column.label;
        button.dataset.sort = column.key;
        if (sortKey === column.key) {
            header.setAttribute(
                "aria-sort",
                sortDirection === 1 ? "ascending" : "descending"
            );
        }
        button.addEventListener("click", () => {
            sortDirection = sortKey === column.key ? -sortDirection : 1;
            sortKey = column.key;
            currentPage = 1;
            tableHead.querySelectorAll("th").forEach((item) => {
                item.removeAttribute("aria-sort");
            });
            header.setAttribute(
                "aria-sort",
                sortDirection === 1 ? "ascending" : "descending"
            );
            renderRecords();
        });
        if (column.isCover) {
            header.textContent = column.label;
        } else {
            header.append(button);
        }
        headerRow.append(header);
    });
    tableHead.replaceChildren(headerRow);
}

function displayValue(column, record) {
    const value = column.getValue(record);
    if (column.format) return value === null ? "Unavailable" : column.format.format(value);
    if (value === null || value === undefined || value === "") {
        return column.key === "boughtPrice" ? "Unowned" : "Unavailable";
    }
    if (column.isMyr && typeof value === "number") {
        return myrFormatter.format(value);
    }
    return String(value);
}

function coverCell(record, label) {
    const cell = document.createElement("td");
    cell.dataset.label = label;
    cell.dataset.columnKey = "cover";
    cell.dataset.mobileVisible = "true";
    const cover = coverState.get(record);
    if (cover.url) {
        const image = document.createElement("img");
        image.className = "record-cover";
        image.src = cover.url;
        image.alt = `${record.artist} — ${record.vinyl} cover`;
        image.loading = "lazy";
        image.referrerPolicy = "no-referrer";
        image.addEventListener("error", () => {
            if (cover.url !== image.src || cover.fallbackAttempted) {
                cover.url = null;
                cover.loaded = true;
                renderRecords();
                return;
            }
            cover.url = null;
            cover.fallbackAttempted = true;
            findCoverArt(record)
                .then((url) => {
                    cover.url = url;
                    cover.loaded = true;
                    if (!url) failedCoverSearches += 1;
                    updateCoverStatus();
                    renderRecords();
                })
                .catch((error) => {
                    failedCoverSearches += 1;
                    cover.loaded = true;
                    console.error(`Unable to find cover art for "${record.artist} - ${record.vinyl}".`, error);
                    updateCoverStatus();
                    renderRecords();
                });
        }, { once: true });
        cell.append(image);
    } else {
        cell.textContent = cover.loaded ? "No cover found" : "Searching...";
    }
    return cell;
}

function renderRecords() {
    if (records === null) return;

    const sortedRecords = records.map((record, index) => ({ record, index }));
    const activeColumn = columns.find((column) => column.key === sortKey);
    if (activeColumn) {
        sortedRecords.sort((left, right) => {
            const leftValue = activeColumn.getValue(left.record);
            const rightValue = activeColumn.getValue(right.record);
            if (leftValue === null || leftValue === undefined
                || rightValue === null || rightValue === undefined) {
                if (leftValue === rightValue) return left.index - right.index;
                return leftValue === null || leftValue === undefined ? 1 : -1;
            }
            if (leftValue < rightValue) return -sortDirection;
            if (leftValue > rightValue) return sortDirection;
            return left.index - right.index;
        });
    }

    const pageSize = pageSizeSelect.value === "all" ? Infinity : Number(pageSizeSelect.value);
    const pageCount = Number.isFinite(pageSize)
        ? Math.max(1, Math.ceil(sortedRecords.length / pageSize))
        : 1;
    currentPage = Math.min(currentPage, pageCount);
    const startIndex = Number.isFinite(pageSize) ? (currentPage - 1) * pageSize : 0;
    const pageRecords = Number.isFinite(pageSize)
        ? sortedRecords.slice(startIndex, startIndex + pageSize)
        : sortedRecords;

    previousPageButton.disabled = currentPage <= 1 || sortedRecords.length === 0;
    nextPageButton.disabled = currentPage >= pageCount || sortedRecords.length === 0;
    paginationStatus.textContent = sortedRecords.length
        ? `Showing ${startIndex + 1}-${startIndex + pageRecords.length} of ${sortedRecords.length} entries (page ${currentPage} of ${pageCount}).`
        : "Showing 0 of 0 entries.";

    tableBody.replaceChildren();
    if (sortedRecords.length === 0) {
        const row = document.createElement("tr");
        const cell = document.createElement("td");
        cell.colSpan = columns.length;
        cell.textContent = "No records added yet.";
        row.append(cell);
        tableBody.append(row);
        return;
    }

    pageRecords.forEach(({ record }) => {
        const row = document.createElement("tr");
        row.classList.toggle("record-has-cover", Boolean(coverState.get(record).url));
        columns.forEach((column) => {
            if (column.isCover) {
                row.append(coverCell(record, column.label));
                return;
            }
            const cell = document.createElement("td");
            cell.dataset.label = column.label;
            cell.dataset.columnKey = column.key;
            cell.dataset.mobileVisible = String(mobileVisibleColumnKeys.has(column.key));
            if (mobilePriceColumnKeys.has(column.key)) {
                const value = column.getValue(record);
                cell.dataset.mobileEmpty = String(value === null || value === undefined);
            }
            cell.textContent = displayValue(column, record);
            row.append(cell);
        });
        tableBody.append(row);
    });
}

pageSizeSelect.addEventListener("change", () => {
    currentPage = 1;
    renderRecords();
});

previousPageButton.addEventListener("click", () => {
    currentPage = Math.max(1, currentPage - 1);
    renderRecords();
});

nextPageButton.addEventListener("click", () => {
    currentPage += 1;
    renderRecords();
});

function resolveCoverUrl(record) {
    if (typeof record.cover !== "string" || !record.cover.trim()) return null;
    const cover = record.cover.trim();
    if (/^https?:\/\//i.test(cover)) return cover;
    return new URL(cover, new URL(table.dataset.coverBaseUrl, document.baseURI)).href;
}

async function loadRecords() {
    try {
        const response = await fetch(table.dataset.recordsUrl);
        if (!response.ok) {
            throw new Error(`Records request failed (${response.status}).`);
        }

        const parsed = window.recordsCsv.parse(await response.text());
        headers = parsed.headers;
        records = parsed.records;
        records.forEach((record) => {
            coverState.set(record, {
                url: resolveCoverUrl(record),
                loaded: false,
                fallbackAttempted: false
            });
        });
        renderHeaders();
        recordsStatus.textContent = records.length
            ? `${records.length} record${records.length === 1 ? "" : "s"} loaded from records.csv.`
            : "No records added yet. Add entries to records.csv.";
        renderRecords();
        await loadCoverArt();
    } catch (error) {
        console.error("Unable to load records from records.csv.", error);
        recordsStatus.textContent = `Unable to load records.csv: ${error.message}`;
        paginationStatus.textContent = "Unable to display records.";
    }
}

async function findCoverArt(record) {
    const matches = await window.itunesCatalog.searchAlbums(record.artist, record.vinyl);
    return matches.length
        ? matches[0].artworkUrl100.replace(/\/\d+x\d+bb\.jpg$/, "/300x300bb.jpg")
        : null;
}

function updateCoverStatus() {
    if (records === null) return;
    const found = records.filter((record) => coverState.get(record).url).length;
    coverArtStatus.textContent = `Found cover art for ${found} of ${records.length} records.${failedCoverSearches ? ` Search failed for ${failedCoverSearches} record${failedCoverSearches === 1 ? "" : "s"}; see the console for details.` : ""}`;
}

async function loadCoverArt() {
    if (records.length === 0) {
        coverArtStatus.textContent = "No records to search for cover art.";
        return;
    }

    await Promise.all(records.map(async (record) => {
        const cover = coverState.get(record);
        if (cover.url) {
            cover.loaded = true;
            return;
        }
        try {
            cover.url = await findCoverArt(record);
        } catch (error) {
            failedCoverSearches += 1;
            console.error(`Unable to find cover art for "${record.artist} - ${record.vinyl}".`, error);
        }
        cover.loaded = true;
    }));

    updateCoverStatus();
    renderRecords();
}

async function loadExchangeRate() {
    try {
        const response = await fetch("https://open.er-api.com/v6/latest/MYR");
        if (!response.ok) {
            throw new Error(`Exchange-rate request failed (${response.status}).`);
        }

        const data = await response.json();
        const rate = data.rates && data.rates.JPY;
        if (data.result !== "success" || !Number.isFinite(rate) || rate <= 0) {
            throw new Error("The exchange-rate response did not include a valid JPY rate.");
        }

        exchangeRate = rate;
        status.textContent = `1 MYR = ${rate.toFixed(4)} JPY (rate date: ${data.time_last_update_utc}).`;
        renderHeaders();
        renderRecords();
    } catch (error) {
        console.error("Unable to load the MYR to JPY exchange rate.", error);
        status.textContent = "The current exchange rate could not be loaded. JPY prices are unavailable.";
        renderHeaders();
        renderRecords();
    }
}

loadRecords();
loadExchangeRate();

const tableBody = document.getElementById("records-table-body");
const table = document.getElementById("records-table");
const status = document.getElementById("exchange-rate-status");
const recordsStatus = document.getElementById("records-load-status");
const coverArtStatus = document.getElementById("cover-art-status");
const myrFormatter = new Intl.NumberFormat("en-MY", {
    style: "currency",
    currency: "MYR"
});
const jpyFormatter = new Intl.NumberFormat("ja-JP", {
    style: "currency",
    currency: "JPY"
});

let records = null;
let exchangeRate = null;
let sortKey = null;
let sortDirection = 1;

function renderRecords() {
    if (records === null) return;

    const sortedRecords = records.map((record, index) => ({ record, index }));

    if (sortKey) {
        sortedRecords.sort((left, right) => {
            const getSortValue = (record) => {
                if (sortKey === "jpy") {
                    return record.myr === null || exchangeRate === null
                        ? null
                        : record.myr * exchangeRate;
                }
                return record[sortKey];
            };
            const leftValue = getSortValue(left.record);
            const rightValue = getSortValue(right.record);

            if (leftValue === null || rightValue === null) {
                if (leftValue === rightValue) return left.index - right.index;
                return leftValue === null ? 1 : -1;
            }
            if (leftValue < rightValue) return -sortDirection;
            if (leftValue > rightValue) return sortDirection;
            return left.index - right.index;
        });
    }

    tableBody.replaceChildren();

    if (sortedRecords.length === 0) {
        const row = document.createElement("tr");
        const cell = document.createElement("td");
        cell.colSpan = 7;
        cell.textContent = "No records added yet.";
        row.append(cell);
        tableBody.append(row);
        return;
    }

    sortedRecords.forEach(({ record }) => {
        const row = document.createElement("tr");
        const coverCell = document.createElement("td");
        coverCell.dataset.label = "Cover";
        if (record.coverUrl) {
            const image = document.createElement("img");
            image.className = "record-cover";
            image.src = record.coverUrl;
            image.alt = `${record.artist} — ${record.vinyl} cover`;
            image.loading = "lazy";
            image.referrerPolicy = "no-referrer";
            coverCell.append(image);
        } else {
            coverCell.textContent = record.coverLoaded ? "No cover found" : "Searching...";
        }
        row.append(coverCell);

        const values = [
            ["Artist Name", record.artist],
            ["Vinyl Name", record.vinyl],
            ["Vinyl Pressing Year", record.year],
            ["MYR Price", record.myr === null
                ? "Not set"
                : myrFormatter.format(record.myr)],
            ["JPY Price", record.myr === null
                ? "Not set"
                : exchangeRate === null
                    ? "Unavailable"
                    : jpyFormatter.format(record.myr * exchangeRate)],
            ["Bought Price (MYR)", record.boughtPrice === null
                ? "Unowned"
                : myrFormatter.format(record.boughtPrice)]
        ];

        values.forEach(([label, value]) => {
            const cell = document.createElement("td");
            cell.dataset.label = label;
            cell.textContent = value;
            row.append(cell);
        });
        tableBody.append(row);
    });
}

table.querySelectorAll("button[data-sort]").forEach((button) => {
    button.addEventListener("click", () => {
        const nextKey = button.dataset.sort;
        sortDirection = sortKey === nextKey ? -sortDirection : 1;
        sortKey = nextKey;

        table.querySelectorAll("th").forEach((header) => {
            header.removeAttribute("aria-sort");
        });
        button.closest("th").setAttribute(
            "aria-sort",
            sortDirection === 1 ? "ascending" : "descending"
        );
        renderRecords();
    });
});

async function loadRecords() {
    try {
        const response = await fetch(table.dataset.recordsUrl);
        if (!response.ok) {
            throw new Error(`Records request failed (${response.status}).`);
        }

        const data = await response.json();
        const isValidRecord = (record) => record !== null
            && typeof record === "object"
            && typeof record.artist === "string"
            && typeof record.vinyl === "string"
            && Number.isInteger(record.year)
            && (record.myr === null || Number.isFinite(record.myr))
            && (record.boughtPrice === null || Number.isFinite(record.boughtPrice));

        if (!Array.isArray(data) || !data.every(isValidRecord)) {
            throw new Error("Each record must include artist, vinyl, year, myr, and boughtPrice fields.");
        }

        records = data;
        recordsStatus.textContent = records.length
            ? `${records.length} record${records.length === 1 ? "" : "s"} loaded from records.json.`
            : "No records added yet. Add entries to records.json.";
        renderRecords();
        await loadCoverArt();
    } catch (error) {
        console.error("Unable to load records from records.json.", error);
        recordsStatus.textContent = "Unable to load records.json. Check that it contains a valid JSON array.";
    }
}

function searchTokens(value) {
    const ignoredWords = new Set(["a", "an", "and", "of", "the", "for", "to", "in", "on", "edition", "deluxe", "version", "vinyl"]);
    return value
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, " ")
        .trim()
        .split(/\s+/)
        .filter((word) => word && !ignoredWords.has(word));
}

function tokenMatchRatio(search, candidate) {
    const candidateTokens = new Set(searchTokens(candidate));
    const searchTokensList = searchTokens(search);
    if (searchTokensList.length === 0) return 0;
    const matches = searchTokensList.filter((word) => candidateTokens.has(word)).length;
    return matches / searchTokensList.length;
}

async function findCoverArt(record) {
    const baseTitle = record.vinyl.split(/\s+[—–-]\s+/)[0];
    const titleVariants = [...new Set([record.vinyl, baseTitle])];

    for (const title of titleVariants) {
        const term = encodeURIComponent(`${record.artist} ${title}`);
        const response = await fetch(
            `https://itunes.apple.com/search?term=${term}&entity=album&limit=10`
        );
        if (!response.ok) {
            throw new Error(`Album-art search failed (${response.status}).`);
        }

        const data = await response.json();
        if (!Array.isArray(data.results)) {
            throw new Error("Album-art search returned an invalid response.");
        }

        const bestMatch = data.results
            .filter((result) =>
                typeof result.artistName === "string"
                && typeof result.collectionName === "string"
                && typeof result.artworkUrl100 === "string"
            )
            .map((result) => {
                const artistMatch = tokenMatchRatio(record.artist, result.artistName);
                const titleMatch = tokenMatchRatio(title, result.collectionName);
                return { result, artistMatch, titleMatch, score: artistMatch * 2 + titleMatch };
            })
            .filter((match) => match.artistMatch >= 0.5 && match.titleMatch >= 0.3)
            .sort((left, right) => right.score - left.score)[0];

        if (bestMatch) {
            return bestMatch.result.artworkUrl100.replace(/\/\d+x\d+bb\.jpg$/, "/300x300bb.jpg");
        }
    }

    return null;
}

async function loadCoverArt() {
    if (records.length === 0) {
        coverArtStatus.textContent = "No records to search for cover art.";
        return;
    }

    let failedSearches = 0;
    await Promise.all(records.map(async (record) => {
        try {
            record.coverUrl = await findCoverArt(record);
        } catch (error) {
            failedSearches += 1;
            console.error(`Unable to find cover art for "${record.artist} - ${record.vinyl}".`, error);
        }
        record.coverLoaded = true;
    }));

    const found = records.filter((record) => record.coverUrl).length;
    coverArtStatus.textContent = `Found cover art for ${found} of ${records.length} records.${failedSearches ? ` Search failed for ${failedSearches} record${failedSearches === 1 ? "" : "s"}; see the console for details.` : ""}`;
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
        renderRecords();
    } catch (error) {
        console.error("Unable to load the MYR to JPY exchange rate.", error);
        status.textContent = "The current exchange rate could not be loaded. JPY prices are unavailable.";
        renderRecords();
    }
}

loadRecords();
loadExchangeRate();

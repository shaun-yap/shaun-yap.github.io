const form = document.getElementById("record-entry-form");
const artistInput = document.getElementById("entry-artist");
const vinylInput = document.getElementById("entry-vinyl");
const yearInput = document.getElementById("entry-year");
const catalogQueryInput = document.getElementById("entry-catalog-query");
const myrInput = document.getElementById("entry-myr");
const boughtPriceInput = document.getElementById("entry-bought-price");
const searchButton = document.getElementById("search-catalog-button");
const addButton = document.getElementById("add-record-button");
const entryStatus = document.getElementById("entry-status");
const searchResults = document.getElementById("itunes-search-results");
const sweeleeContainer = document.getElementById("sweelee-search-container");
const sweeleeLink = document.getElementById("sweelee-search-link");
const existingCount = document.getElementById("existing-record-count");
const newRecordsList = document.getElementById("new-records-list");
const downloadButton = document.getElementById("download-records-button");
const downloadStatus = document.getElementById("download-status");

let existingRecords = [];
let newRecords = [];
let selectedCoverUrl = null;
let recordsLoaded = false;

function formatMyr(value) {
    return value === null
        ? "Not set"
        : new Intl.NumberFormat("en-MY", {
            style: "currency",
            currency: "MYR"
        }).format(value);
}

function updateButtons() {
    addButton.disabled = !recordsLoaded;
    downloadButton.disabled = !recordsLoaded || newRecords.length === 0;
}

function renderNewRecords() {
    newRecordsList.replaceChildren();

    newRecords.forEach((record, index) => {
        const item = document.createElement("li");
        const summary = document.createElement("span");
        const boughtPrice = record.boughtPrice === null
            ? "Unowned"
            : formatMyr(record.boughtPrice);
        summary.textContent = `${record.artist} — ${record.vinyl} (${record.year}); MYR ${formatMyr(record.myr)}; bought ${boughtPrice}`;
        item.append(summary);

        const removeButton = document.createElement("button");
        removeButton.type = "button";
        removeButton.textContent = "Remove";
        removeButton.setAttribute("aria-label", `Remove ${record.vinyl}`);
        removeButton.addEventListener("click", () => {
            newRecords.splice(index, 1);
            renderNewRecords();
        });
        item.append(removeButton);
        newRecordsList.append(item);
    });

    updateButtons();
}

async function loadExistingRecords() {
    try {
        const response = await fetch(form.dataset.recordsUrl);
        if (!response.ok) {
            throw new Error(`Records request failed (${response.status}).`);
        }

        const records = await response.json();
        const isValidRecord = (record) => record !== null
            && typeof record === "object"
            && typeof record.artist === "string"
            && typeof record.vinyl === "string"
            && Number.isInteger(record.year)
            && (record.myr === null || Number.isFinite(record.myr))
            && (record.boughtPrice === null || Number.isFinite(record.boughtPrice))
            && (record.coverUrl === undefined || typeof record.coverUrl === "string");

        if (!Array.isArray(records) || !records.every(isValidRecord)) {
            throw new Error("records.json contains an invalid record.");
        }

        existingRecords = records;
        recordsLoaded = true;
        existingCount.textContent = `${existingRecords.length} existing record${existingRecords.length === 1 ? "" : "s"} will be kept in the download.`;
        entryStatus.textContent = "Records loaded. Enter artist and vinyl details to search.";
        updateButtons();
    } catch (error) {
        console.error("Unable to load records.json for record entry.", error);
        entryStatus.textContent = "Unable to load records.json. Fix the file before downloading an updated copy.";
        existingCount.textContent = "Existing records could not be loaded; downloading is disabled to prevent overwriting them.";
    }
}

function artworkUrl(result) {
    return result.artworkUrl100.replace(/\/\d+x\d+bb\.jpg$/, "/300x300bb.jpg");
}

function clearSelectedCover() {
    const hadSearchResults = searchResults.childElementCount > 0;
    const hadSelectedCover = selectedCoverUrl !== null;
    selectedCoverUrl = null;
    searchResults.replaceChildren();
    sweeleeContainer.hidden = true;
    if (hadSearchResults || hadSelectedCover) {
        entryStatus.textContent = "Details changed. Search again to select a cover.";
    }
}

artistInput.addEventListener("input", clearSelectedCover);
vinylInput.addEventListener("input", clearSelectedCover);
catalogQueryInput.addEventListener("input", clearSelectedCover);
form.addEventListener("submit", (event) => {
    event.preventDefault();
});

searchButton.addEventListener("click", async () => {
    const query = catalogQueryInput.value.trim();
    if (!query) {
        entryStatus.textContent = "Enter an artist or album name to search.";
        catalogQueryInput.focus();
        return;
    }

    sweeleeLink.href = `https://www.sweelee.com.my/search?q=${encodeURIComponent(query)}`;
    sweeleeContainer.hidden = false;
    searchResults.replaceChildren();
    selectedCoverUrl = null;
    searchButton.disabled = true;
    entryStatus.textContent = "Searching the iTunes album catalog...";

    try {
        const results = await window.itunesCatalog.searchCatalog(query);
        if (results.length === 0) {
            entryStatus.textContent = "No close iTunes album matches found. You can try the Swee Lee search link.";
            return;
        }

        results.forEach((result) => {
            const option = document.createElement("button");
            option.type = "button";
            option.className = "itunes-result";
            option.setAttribute("aria-pressed", "false");

            const image = document.createElement("img");
            image.src = result.artworkUrl100;
            image.alt = "";
            image.loading = "lazy";
            image.referrerPolicy = "no-referrer";
            option.append(image);

            const text = document.createElement("span");
            const resultYear = result.releaseDate.match(/^(\d{4})/);
            text.textContent = `${result.collectionName} — ${result.artistName}${resultYear ? ` (${resultYear[1]})` : ""}`;
            option.append(text);

            option.addEventListener("click", () => {
                searchResults.querySelectorAll(".itunes-result").forEach((item) => {
                    item.setAttribute("aria-pressed", "false");
                });
                option.setAttribute("aria-pressed", "true");
                selectedCoverUrl = artworkUrl(result);
                artistInput.value = result.artistName;
                vinylInput.value = result.collectionName;
                const releaseYear = result.releaseDate.match(/^(\d{4})/);
                yearInput.value = releaseYear ? releaseYear[1] : "";
                entryStatus.textContent = releaseYear
                    ? `Filled artist, vinyl name, and catalog release year from "${result.collectionName}". Verify the year; MYR and bought prices were left unchanged.`
                    : `Filled artist and vinyl name from "${result.collectionName}". iTunes had no release year; MYR and bought prices were left unchanged.`;
            });

            searchResults.append(option);
        });

        entryStatus.textContent = `${results.length} iTunes result${results.length === 1 ? "" : "s"} found. Select a result to fill the record details.`;
    } catch (error) {
        console.error("Unable to search the iTunes catalog.", error);
        entryStatus.textContent = "The iTunes search failed. Try again later or use the Swee Lee search link.";
    } finally {
        searchButton.disabled = false;
    }
});

catalogQueryInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
        event.preventDefault();
        searchButton.click();
    }
});

addButton.addEventListener("click", () => {
    const year = Number(yearInput.value);
    const myr = myrInput.value.trim() === "" ? null : Number(myrInput.value);
    const boughtPrice = boughtPriceInput.value.trim() === ""
        ? null
        : Number(boughtPriceInput.value);

    if (!artistInput.value.trim() || !vinylInput.value.trim()
        || !Number.isInteger(year) || year < 1000 || year > 2100
        || (myr !== null && (!Number.isFinite(myr) || myr < 0))
        || (boughtPrice !== null && (!Number.isFinite(boughtPrice) || boughtPrice < 0))) {
        entryStatus.textContent = "Enter an artist, vinyl name, valid pressing year, and non-negative prices.";
        return;
    }

    const record = {
        artist: artistInput.value.trim(),
        vinyl: vinylInput.value.trim(),
        year,
        myr,
        boughtPrice
    };
    if (selectedCoverUrl) record.coverUrl = selectedCoverUrl;

    newRecords.push(record);
    renderNewRecords();
    form.reset();
    clearSelectedCover();
    entryStatus.textContent = "Record added to the download list.";
    downloadStatus.textContent = "";
});

downloadButton.addEventListener("click", () => {
    if (!recordsLoaded || newRecords.length === 0) return;

    const updatedRecords = [...existingRecords, ...newRecords];
    const file = new Blob([`${JSON.stringify(updatedRecords, null, 2)}\n`], {
        type: "application/json"
    });
    const url = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = url;
    link.download = "records.json";
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    downloadStatus.textContent = "Downloaded records.json. Replace the repository file with this download and publish the site to apply your changes.";
});

loadExistingRecords();

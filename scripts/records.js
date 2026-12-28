const records = [];

const tableBody = document.getElementById("records-table-body");
const table = document.getElementById("records-table");
const status = document.getElementById("exchange-rate-status");
const myrFormatter = new Intl.NumberFormat("en-MY", {
    style: "currency",
    currency: "MYR"
});
const jpyFormatter = new Intl.NumberFormat("ja-JP", {
    style: "currency",
    currency: "JPY"
});

let exchangeRate = null;
let sortKey = null;
let sortDirection = 1;

function renderRecords() {
    const sortedRecords = records.map((record, index) => ({ record, index }));

    if (sortKey) {
        sortedRecords.sort((left, right) => {
            const leftValue = sortKey === "jpy"
                ? left.record.myr * exchangeRate
                : left.record[sortKey];
            const rightValue = sortKey === "jpy"
                ? right.record.myr * exchangeRate
                : right.record[sortKey];

            if (leftValue < rightValue) return -sortDirection;
            if (leftValue > rightValue) return sortDirection;
            return left.index - right.index;
        });
    }

    tableBody.replaceChildren();

    if (sortedRecords.length === 0) {
        const row = document.createElement("tr");
        const cell = document.createElement("td");
        cell.colSpan = 5;
        cell.textContent = "No records added yet.";
        row.append(cell);
        tableBody.append(row);
        return;
    }

    sortedRecords.forEach(({ record }) => {
        const row = document.createElement("tr");
        const values = [
            record.artist,
            record.vinyl,
            record.date,
            myrFormatter.format(record.myr),
            exchangeRate === null
                ? "Unavailable"
                : jpyFormatter.format(record.myr * exchangeRate)
        ];

        values.forEach((value) => {
            const cell = document.createElement("td");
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

renderRecords();
loadExchangeRate();

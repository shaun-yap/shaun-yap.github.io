(function () {
    const standardHeaders = new Map([
        ["artist", "artist"],
        ["artist name", "artist"],
        ["vinyl", "vinyl"],
        ["vinyl name", "vinyl"],
        ["album", "vinyl"],
        ["year", "year"],
        ["pressing year", "year"],
        ["myr", "myr"],
        ["myr price", "myr"],
        ["boughtprice", "boughtPrice"],
        ["bought price (myr)", "boughtPrice"],
        ["sweelee", "sweeLee"],
        ["swee lee (myr)", "sweeLee"],
        ["vinylvox", "vinylVox"],
        ["vinyl vox (myr)", "vinylVox"],
        ["cover", "cover"],
        ["cover image", "cover"],
        ["notes", "notes"]
    ]);
    const numericFields = new Set(["year", "myr", "boughtPrice", "sweeLee", "vinylVox"]);

    function canonicalHeader(header) {
        const normalized = header.trim().toLowerCase();
        return standardHeaders.get(normalized) || header;
    }

    function parse(text) {
        const source = text.replace(/^\uFEFF/, "");
        const rows = [];
        let row = [];
        let field = "";
        let quoted = false;

        for (let index = 0; index < source.length; index += 1) {
            const character = source[index];
            if (quoted) {
                if (character === '"' && source[index + 1] === '"') {
                    field += '"';
                    index += 1;
                } else if (character === '"') {
                    quoted = false;
                } else {
                    field += character;
                }
            } else if (character === '"' && field.length === 0) {
                quoted = true;
            } else if (character === ",") {
                row.push(field);
                field = "";
            } else if (character === "\r" || character === "\n") {
                row.push(field);
                rows.push(row);
                row = [];
                field = "";
                if (character === "\r" && source[index + 1] === "\n") index += 1;
            } else if (character === '"') {
                throw new Error("CSV contains an unexpected quote.");
            } else {
                field += character;
            }
        }

        if (quoted) throw new Error("CSV contains an unterminated quoted field.");
        if (field.length > 0 || row.length > 0) {
            row.push(field);
            rows.push(row);
        }
        if (rows.length === 0) throw new Error("CSV is empty.");

        const headers = rows.shift().map((header) => header.trim());
        const seenHeaders = new Set();
        headers.forEach((header) => {
            const key = canonicalHeader(header);
            if (!header || seenHeaders.has(key)) {
                throw new Error("CSV headers must be non-empty and unique.");
            }
            seenHeaders.add(key);
        });
        if (!headers.some((header) => canonicalHeader(header) === "artist")
            || !headers.some((header) => canonicalHeader(header) === "vinyl")
            || !headers.some((header) => canonicalHeader(header) === "year")) {
            throw new Error("CSV must include artist, vinyl, and year columns.");
        }

        const records = rows
            .filter((cells) => cells.some((value) => value.trim() !== ""))
            .map((cells, rowIndex) => {
                if (cells.length > headers.length) {
                    throw new Error(`CSV row ${rowIndex + 2} has more values than headers.`);
                }
                const record = {};
                headers.forEach((header, index) => {
                    const key = canonicalHeader(header);
                    const rawValue = cells[index] === undefined ? "" : cells[index];
                    const trimmedValue = rawValue.trim();
                    if (!trimmedValue || trimmedValue.toLowerCase() === "null") {
                        record[key] = null;
                    } else if (numericFields.has(key) || /\(MYR\)\s*$/i.test(header)) {
                        const value = Number(trimmedValue);
                        if (!Number.isFinite(value)
                            || (key === "year" && !Number.isInteger(value))) {
                            throw new Error(`CSV row ${rowIndex + 2} has an invalid ${header} value.`);
                        }
                        record[key] = value;
                    } else {
                        record[key] = rawValue;
                    }
                });
                if (typeof record.artist !== "string" || !record.artist.trim()
                    || typeof record.vinyl !== "string" || !record.vinyl.trim()
                    || !Number.isInteger(record.year)) {
                    throw new Error(`CSV row ${rowIndex + 2} must include artist, vinyl, and year.`);
                }
                return record;
            });

        return { headers, records };
    }

    function serialize(headers, records) {
        const escape = (value) => {
            if (value === null || value === undefined) return "";
            const text = String(value);
            return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
        };
        const lines = [headers.map(escape).join(",")];
        records.forEach((record) => {
            lines.push(headers
                .map((header) => escape(record[canonicalHeader(header)]))
                .join(","));
        });
        return `${lines.join("\r\n")}\r\n`;
    }

    window.recordsCsv = { canonicalHeader, parse, serialize };
})();

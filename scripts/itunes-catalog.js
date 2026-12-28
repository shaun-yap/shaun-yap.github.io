(function () {
    const cachePrefix = "vinyl-records:itunes-search:v1:";
    const cacheDuration = 30 * 24 * 60 * 60 * 1000;
    const pendingSearches = new Map();
    const ignoredWords = new Set([
        "a", "an", "and", "of", "the", "for", "to", "in", "on",
        "edition", "deluxe", "version", "vinyl", "high", "low"
    ]);

    function removeQualityTags(value) {
        return value.replace(/<(?:HIGH|LOW)>/gi, "").trim();
    }

    function searchTokens(value) {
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
        const searchWords = searchTokens(search);
        const candidateWords = new Set(searchTokens(candidate));
        if (searchWords.length === 0) return 0;
        return searchWords.filter((word) => candidateWords.has(word)).length / searchWords.length;
    }

    async function fetchAlbums(term) {
        const cacheKey = cachePrefix + encodeURIComponent(term.toLowerCase().trim());

        try {
            const cachedText = window.localStorage.getItem(cacheKey);
            if (cachedText) {
                const cached = JSON.parse(cachedText);
                if (cached.expiresAt > Date.now() && Array.isArray(cached.results)) {
                    return cached.results;
                }
                window.localStorage.removeItem(cacheKey);
            }
        } catch (error) {
            console.warn("Unable to read the iTunes search cache.", error);
        }

        if (pendingSearches.has(cacheKey)) return pendingSearches.get(cacheKey);

        const request = (async () => {
            const url = new URL("https://itunes.apple.com/search");
            url.search = new URLSearchParams({
                term,
                entity: "album",
                country: "MY",
                limit: "10"
            }).toString();
            const response = await fetch(url);
            if (!response.ok) {
                throw new Error(`iTunes album search failed (${response.status}).`);
            }

            const data = await response.json();
            if (!Array.isArray(data.results)) {
                throw new Error("iTunes album search returned an invalid response.");
            }

            const results = data.results
                .filter((result) =>
                    typeof result.artistName === "string"
                    && typeof result.collectionName === "string"
                    && typeof result.artworkUrl100 === "string"
                )
                .map((result) => ({
                    artistName: result.artistName,
                    collectionName: result.collectionName,
                    artworkUrl100: result.artworkUrl100,
                    collectionViewUrl: result.collectionViewUrl || "",
                    releaseDate: result.releaseDate || ""
                }));

            try {
                window.localStorage.setItem(cacheKey, JSON.stringify({
                    expiresAt: Date.now() + cacheDuration,
                    results
                }));
            } catch (error) {
                console.warn("Unable to save the iTunes search cache.", error);
            }

            return results;
        })();
        pendingSearches.set(cacheKey, request);
        try {
            return await request;
        } finally {
            pendingSearches.delete(cacheKey);
        }
    }

    async function searchAlbums(artist, title) {
        const searchArtist = removeQualityTags(artist);
        const searchTitle = removeQualityTags(title);
        const mainTitle = searchTitle.split(/\s+[—–-]\s+/)[0].trim();
        const titleVariants = [...new Set([searchTitle, mainTitle])];

        for (const titleVariant of titleVariants) {
            const results = await fetchAlbums(`${searchArtist} ${titleVariant}`);
            const ranked = results
                .map((result) => {
                    const artistMatch = tokenMatchRatio(searchArtist, result.artistName);
                    const titleMatch = tokenMatchRatio(titleVariant, result.collectionName);
                    return {
                        ...result,
                        artistMatch,
                        titleMatch,
                        score: artistMatch * 2 + titleMatch
                    };
                })
                .filter((result) => result.artistMatch >= 0.5 && result.titleMatch >= 0.3)
                .sort((left, right) => right.score - left.score);

            if (ranked.length > 0) return ranked;
        }

        return [];
    }

    async function searchCatalog(query) {
        return fetchAlbums(removeQualityTags(query));
    }

    window.itunesCatalog = { searchAlbums, searchCatalog };
})();

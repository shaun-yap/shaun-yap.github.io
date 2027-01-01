---
title: "Vinyl Records"
permalink: "/records/"
---

# Vinyl Records

## Top 10 Most Wanted
<p class="rate-status" id="rate-status" aria-live="polite">Fetching MYR to JPY rate...</p>

<section class="record-gallery" id="featured-gallery" aria-label="Top 10 most wanted records">
  <div class="gallery-controls">
    <button type="button" id="featured-previous" aria-label="Previous records">Previous</button>
    <button type="button" id="featured-next" aria-label="Next records">Next</button>
  </div>
  <div class="featured-track" id="featured-grid" aria-live="polite"></div>
</section>

## Search Catalog

<label for="search-input">Search by artist or vinyl</label>
<input
  type="search"
  id="search-input"
  placeholder="Search by artist or vinyl..."
  autocomplete="off"
/>
<div id="search-results" class="search-grid" aria-live="polite"></div>

<style>
  .record-gallery {
    margin: 1rem 0 2rem;
  }

  .gallery-controls {
    display: flex;
    justify-content: flex-end;
    gap: 0.5rem;
    margin-bottom: 0.75rem;
  }

  .gallery-controls button {
    border: 1px solid #157878;
    border-radius: 0.25rem;
    background: #fff;
    color: #157878;
    cursor: pointer;
    padding: 0.4rem 0.7rem;
  }

  .featured-track {
    display: flex;
    gap: 1rem;
    overflow-x: auto;
    overscroll-behavior-x: contain;
    scroll-behavior: smooth;
    scroll-snap-type: x mandatory;
    scrollbar-width: none;
  }

  .featured-track::-webkit-scrollbar {
    display: none;
  }

  .record-card {
    box-sizing: border-box;
    min-width: 0;
    border: 1px solid #d8e0e0;
    border-radius: 0.5rem;
    background: #fff;
    padding: 1rem;
    scroll-snap-align: start;
  }

  .featured-track .record-card {
    flex: 1 0 calc((100% - 4rem) / 5);
  }

  .record-card h3 {
    margin: 0 0 0.4rem;
    overflow-wrap: anywhere;
  }

  .record-card p,
  .record-card .vendor-list li {
    overflow-wrap: anywhere;
  }

  .record-card .artist {
    margin: 0 0 0.6rem;
  }

  .record-card .cover {
    display: block;
    width: 100%;
    aspect-ratio: 1;
    margin-bottom: 0.75rem;
    object-fit: cover;
  }

  .record-card .cover[hidden],
  .cover-placeholder[hidden] {
    display: none;
  }

  .cover-frame {
    margin-bottom: 0.75rem;
  }

  .cover-placeholder {
    display: grid;
    width: 100%;
    aspect-ratio: 1;
    place-items: center;
    background: #f1f4f4;
    color: #526060;
    padding: 0.5rem;
    text-align: center;
    box-sizing: border-box;
  }

  .record-card .vendor-list {
    margin: 0.5rem 0;
    padding-left: 1.25rem;
  }

  .record-card .lowest-jpy {
    font-weight: 700;
  }

  .search-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr));
    gap: 1rem;
    margin-top: 1rem;
  }

  .search-grid .record-card.search-bought {
    background: #f1f1f1;
    border-color: #bdbdbd;
    color: #707070;
  }

  .search-grid .record-card.search-bought h3 {
    color: #666;
  }

  .search-grid .record-card.search-bought .cover {
    filter: grayscale(1);
    opacity: 0.75;
  }

  .search-grid .record-card.search-top-twenty {
    border: 2px solid #c62828;
  }

  #search-input {
    box-sizing: border-box;
    width: 100%;
    margin-top: 0.4rem;
    padding: 0.65rem;
  }

  @media (max-width: 700px) {
    .featured-track .record-card {
      flex-basis: calc((100% - 2rem) / 3);
      padding: 0.6rem;
      font-size: 0.85rem;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .featured-track {
      scroll-behavior: auto;
    }
  }
</style>

<script>
  window.VINYL_DATA = {{ site.data.records | jsonify }};
  window.SITE_BASEURL = {{ '' | relative_url | jsonify }};
</script>
<script src="{{ '/scripts/recordsearch.js' | relative_url }}" defer></script>

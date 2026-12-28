---
title: "Record Entry"
permalink: "/recordentry/"
---

# Record Entry

Search iTunes for a matching album cover, add the record, then download an updated `records.json`. Replace the existing file in the repository and publish the site to make the new records visible to everyone.

<p>Search by artist or album name, then select a result to fill artist, vinyl name, and the catalog release year.\
Uses iTunes API, which maxes out around 20 API calls per minute per IP. iTunes does not identify the exact vinyl pressing year, so verify that year.\
Prices remain manual because I can't be arsed to implement APIs, I barely know what I'm doing.</p>

<form id="record-entry-form" data-records-url="{{ '/records.json' | relative_url }}" novalidate>
  <div class="record-catalog-search">
    <label for="entry-catalog-query">Search iTunes by artist or album</label>
    <div>
      <input id="entry-catalog-query" name="catalogQuery" type="search">
      <button id="search-catalog-button" type="button">Search iTunes</button>
    </div>
  </div>
  <div class="record-entry-fields">
    <label>
      Artist
      <input id="entry-artist" name="artist" type="text" required>
    </label>
    <label>
      Vinyl name
      <input id="entry-vinyl" name="vinyl" type="text" required>
    </label>
    <label>
      Pressing year
      <input id="entry-year" name="year" type="number" min="1000" max="2100" step="1" required>
    </label>
    <label>
      MYR price (optional)
      <input id="entry-myr" name="myr" type="number" min="0" step="0.01">
    </label>
    <label>
      Bought price in MYR (optional)
      <input id="entry-bought-price" name="boughtPrice" type="number" min="0" step="0.01">
    </label>
  </div>
  <button id="add-record-button" type="button" disabled>Add record</button>
</form>

<p id="entry-status" role="status" aria-live="polite">Loading the existing records...</p>
<p id="sweelee-search-container" hidden>
  <a id="sweelee-search-link" href="#" target="_blank" rel="noopener noreferrer">Search Swee Lee in a new tab</a>
</p>
<div id="itunes-search-results" class="itunes-search-results" aria-live="polite"></div>

<section class="record-export-section">
  <h2>Records to add</h2>
  <p id="existing-record-count">Loading existing record count...</p>
  <ul id="new-records-list"></ul>
  <button id="download-records-button" type="button" disabled>Download updated records.json</button>
  <p id="download-status" role="status" aria-live="polite"></p>
</section>

<style>
  .record-catalog-search {
    margin-bottom: 1.25rem;
  }

  .record-catalog-search > label {
    display: block;
    margin-bottom: 0.35rem;
    font-weight: 600;
  }

  .record-catalog-search > div {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }

  .record-catalog-search input {
    flex: 1 1 15rem;
    min-width: 0;
    min-height: 2.5rem;
    padding: 0.5rem;
  }

  .record-entry-fields {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 15rem), 1fr));
    gap: 1rem;
    margin-bottom: 1rem;
  }

  .record-entry-fields label {
    display: grid;
    gap: 0.35rem;
    font-weight: 600;
  }

  .record-entry-fields input {
    box-sizing: border-box;
    width: 100%;
    min-height: 2.5rem;
    padding: 0.5rem;
  }

  .itunes-search-results {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 18rem), 1fr));
    gap: 0.75rem;
    margin: 1rem 0;
  }

  .itunes-result {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    padding: 0.65rem;
    border: 1px solid #dce6f0;
    border-radius: 0.4rem;
    background: #fff;
    color: inherit;
    cursor: pointer;
    text-align: left;
  }

  .itunes-result[aria-pressed="true"] {
    border-color: #159957;
    box-shadow: 0 0 0 2px #159957;
  }

  .itunes-result img {
    flex: 0 0 4rem;
    width: 4rem;
    height: 4rem;
    object-fit: cover;
  }

  .itunes-result span {
    overflow-wrap: anywhere;
  }

  #new-records-list {
    padding-left: 1.5rem;
  }

  #new-records-list li {
    margin: 0.5rem 0;
  }

  #new-records-list button {
    margin-left: 0.75rem;
  }

  .record-export-section {
    margin-top: 2rem;
    padding-top: 1rem;
    border-top: 1px solid #dce6f0;
  }
</style>

<script src="{{ '/scripts/itunes-catalog.js' | relative_url }}"></script>
<script src="{{ '/scripts/recordentry.js' | relative_url }}"></script>

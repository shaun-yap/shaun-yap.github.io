---
title: "Vinyl Records"
permalink: "/records/"
---

# Vinyl Records

<!--Retailer prices are entered in MYR. The table shows the lowest and average available retailer price, with both converted to JPY using the latest available exchange rate.
Add optional cover filenames to the `cover` column; files are loaded from `images/recordcovers/`. If that column is blank or a local cover cannot be loaded, the table searches iTunes for artwork.
Every CSV header except `notes` is shown as a table column, so adding a column to `records.csv` requires no table-code changes.
The `sweeLee` and `vinylVox` columns are the Swee Lee and Vinyl Vox MYR prices; blank cells or `null` mean unavailable. Add future retailer columns with a `(MYR)` suffix to include them in the retailer price summaries. Legacy MYR prices have been migrated into the Swee Lee column.
Use the `notes` column for private record details; it is retained in the CSV but not displayed in the table.
Choose 10, 25, 50, or all entries per page. Sorting applies to the full record list and then displays the selected page size.
Mobile cards show only the vinyl, artist, cover, and available lowest/average retailer price summaries with their JPY conversions.
-->



<p id="exchange-rate-status" role="status" aria-live="polite">Fetching the current MYR to JPY exchange rate...</p>
<p id="records-load-status" role="status" aria-live="polite">Loading records...</p>
<p id="cover-art-status" role="status" aria-live="polite">Searching for album cover art...</p>

<div class="records-pagination">
  <label for="records-page-size">Entries per page</label>
  <select id="records-page-size">
    <option value="10" selected>10</option>
    <option value="25">25</option>
    <option value="50">50</option>
    <option value="all">All</option>
  </select>
  <button id="records-previous-page" type="button" disabled>Previous</button>
  <button id="records-next-page" type="button" disabled>Next</button>
  <p id="records-pagination-status" role="status" aria-live="polite">Loading records...</p>
</div>

<div class="records-table-container">
  <table id="records-table" class="records-table" data-records-url="{{ '/records.csv' | relative_url }}" data-cover-base-url="{{ '/images/recordcovers/' | relative_url }}">
    <thead id="records-table-head"></thead>
    <tbody id="records-table-body"></tbody>
  </table>
</div>

<style>
  .records-table-container {
    max-width: 100%;
    overflow-x: auto;
  }

  #records-table {
    width: 100%;
  }

  #records-table tbody td {
    box-sizing: border-box;
    height: 1.5rem;
    max-height: 1.5rem;
    padding-top: 0;
    padding-bottom: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    vertical-align: middle;
    white-space: nowrap;
  }

  #records-table tbody tr.record-has-cover td {
    height: 6rem;
    max-height: 6rem;
  }

  .records-pagination {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.5rem;
    margin: 1rem 0;
  }

  .records-pagination p {
    flex-basis: 100%;
    margin: 0;
  }

  .record-cover {
    display: block;
    width: 6rem;
    height: 6rem;
    object-fit: cover;
    border-radius: 0.25rem;
  }

  #records-table th button {
    color: inherit;
    font: inherit;
    font-weight: 700;
    padding: 0;
    border: 0;
    background: none;
    cursor: pointer;
    text-align: left;
  }

  #records-table th button:focus-visible {
    outline: 2px solid currentColor;
    outline-offset: 3px;
  }

  @media screen and (max-width: 768px) {
    .records-table-container {
      overflow: visible;
    }

    #records-table,
    #records-table tbody,
    #records-table tr,
    #records-table td {
      display: block;
      width: 100%;
    }

    #records-table {
      overflow: visible;
    }

    #records-table thead {
      display: none;
    }

    #records-table tbody tr {
      box-sizing: border-box;
      display: flex;
      flex-direction: column;
      margin: 0 0 1rem;
      padding: 0.5rem 1rem;
      border: 1px solid #dce6f0;
      border-radius: 0.5rem;
      background: #fff;
    }

    #records-table tbody td {
      display: grid;
      grid-template-columns: minmax(8.5rem, 42%) minmax(0, 1fr);
      gap: 0.75rem;
      height: auto;
      max-height: none;
      padding: 0.5rem 0;
      border: 0;
      overflow: visible;
      overflow-wrap: anywhere;
      text-overflow: clip;
      text-align: left;
      white-space: normal;
    }

    #records-table tbody td:first-child {
      display: grid;
    }

    #records-table tbody td::before {
      content: attr(data-label);
      font-weight: 700;
    }

    #records-table tbody td[colspan] {
      display: block;
    }

    #records-table tbody td:not([data-mobile-visible="true"]):not([colspan]),
    #records-table tbody td[data-mobile-empty="true"] {
      display: none;
    }

    #records-table tbody td[data-column-key="vinyl"] {
      order: 1;
    }

    #records-table tbody td[data-column-key="artist"] {
      order: 2;
    }

    #records-table tbody td[data-column-key="cover"] {
      order: 3;
    }

    #records-table tbody td[data-column-key="lowestMyr"] {
      order: 4;
    }

    #records-table tbody td[data-column-key="averageMyr"] {
      order: 5;
    }

    #records-table tbody td[data-column-key="lowestJpy"] {
      order: 6;
    }

    #records-table tbody td[data-column-key="averageJpy"] {
      order: 7;
    }

    .record-cover {
      width: 5rem;
      height: 5rem;
    }
  }
</style>

<script src="{{ '/scripts/records-csv.js' | relative_url }}"></script>
<script src="{{ '/scripts/itunes-catalog.js' | relative_url }}"></script>
<script src="{{ '/scripts/records.js' | relative_url }}"></script>

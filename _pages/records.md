---
title: "Vinyl Records"
permalink: "/records/"
---

# Vinyl Records

The JPY prices are converted from MYR using the latest available exchange rate.
Cover thumbnails use the closest album-art match found for the artist and vinyl name; they may not match the exact pressing.

<p id="exchange-rate-status" role="status" aria-live="polite">Fetching the current MYR to JPY exchange rate...</p>
<p id="records-load-status" role="status" aria-live="polite">Loading records...</p>
<p id="cover-art-status" role="status" aria-live="polite">Searching for album cover art...</p>

<div class="records-table-container">
  <table id="records-table" class="records-table" data-records-url="{{ '/records.json' | relative_url }}">
    <thead>
      <tr>
        <th scope="col">Cover</th>
        <th scope="col"><button type="button" data-sort="artist">Artist Name</button></th>
        <th scope="col"><button type="button" data-sort="vinyl">Vinyl Name</button></th>
        <th scope="col"><button type="button" data-sort="year">Vinyl Pressing Year</button></th>
        <th scope="col"><button type="button" data-sort="myr">MYR Price</button></th>
        <th scope="col"><button type="button" data-sort="jpy">JPY Price</button></th>
        <th scope="col"><button type="button" data-sort="boughtPrice">Bought Price (MYR)</button></th>
      </tr>
    </thead>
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

  #records-table th:first-child,
  #records-table td:first-child {
    display: none;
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
      padding: 0.5rem 0;
      border: 0;
      overflow-wrap: anywhere;
      text-align: left;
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

    .record-cover {
      width: 5rem;
      height: 5rem;
    }
  }
</style>

<script src="{{ '/scripts/records.js' | relative_url }}"></script>

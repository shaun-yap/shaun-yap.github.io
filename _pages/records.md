---
title: "Vinyl Records"
permalink: "/records/"
---

# Vinyl Records

The JPY prices are converted from MYR using the latest available exchange rate.

<p id="exchange-rate-status" role="status" aria-live="polite">Fetching the current MYR to JPY exchange rate...</p>
<p id="records-load-status" role="status" aria-live="polite">Loading records...</p>

<div style="overflow-x: auto;">
  <table id="records-table" data-records-url="{{ '/records.json' | relative_url }}">
    <thead>
      <tr>
        <th scope="col"><button type="button" data-sort="artist">Artist Name</button></th>
        <th scope="col"><button type="button" data-sort="vinyl">Vinyl Name</button></th>
        <th scope="col"><button type="button" data-sort="owned">Owned</button></th>
        <th scope="col"><button type="button" data-sort="date">Vinyl Pressing Date</button></th>
        <th scope="col"><button type="button" data-sort="myr">MYR Price</button></th>
        <th scope="col"><button type="button" data-sort="jpy">JPY Price</button></th>
        <th scope="col"><button type="button" data-sort="boughtPrice">Bought Price (MYR)</button></th>
      </tr>
    </thead>
    <tbody id="records-table-body"></tbody>
  </table>
</div>

<script src="{{ '/scripts/records.js' | relative_url }}"></script>

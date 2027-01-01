---
title: "Purchased Records"
permalink: "/purchased-records/"
---

<section class="purchased-summary" aria-live="polite">
  <p>RM <span id="purchased-total">XX</span> spent... and counting on another expensive hobby.</p>
</section>

<section aria-label="Purchased records">
  <div class="purchased-grid" id="purchased-grid"></div>
  <p class="purchased-status" id="purchased-status" role="status">Loading purchased records...</p>
  <div id="purchased-sentinel" aria-hidden="true"></div>
</section>

<style>
  .purchased-summary {
    margin: 1rem 0 2rem;
    text-align: center;
  }

  .purchased-summary p {
    font-size: clamp(1.5rem, 4vw, 2.5rem);
    font-weight: 700;
    line-height: 1.25;
  }

  .purchased-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 240px), 1fr));
    gap: 1rem;
  }

  .purchase-card {
    box-sizing: border-box;
    min-width: 0;
    padding: 1rem;
    border: 1px solid #d8e0e0;
    border-radius: 0.5rem;
    background: #fff;
  }

  .purchase-cover {
    display: block;
    width: 100%;
    max-width: 16rem;
    aspect-ratio: 1 / 1;
    height: auto;
    margin: 0 auto 1rem;
    border-radius: 0.25rem;
    background: #f2f5f5;
    object-fit: cover;
  }

  .purchase-card h2 {
    margin: 0 0 0.5rem;
    font-size: 1.15rem;
    overflow-wrap: anywhere;
  }

  .purchase-card p {
    margin: 0.35rem 0;
    overflow-wrap: anywhere;
  }

  .purchase-price {
    font-weight: 700;
  }

  .purchased-status {
    text-align: center;
  }
</style>

<script>
  window.VINYL_DATA = {{ site.data.records | jsonify }};
  window.SITE_BASEURL = {{ '' | relative_url | jsonify }};
</script>
<script src="{{ '/scripts/purchased_records.js' | relative_url }}" defer></script>

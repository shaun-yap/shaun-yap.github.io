---
title: "Vinyl Records"
permalink: "/records/"
---

# Vinyl Records

## Top 10 Most Wanted
<p class="rate-status" id="rate-status">Fetching MYR to JPY rate...</p>

<div class="card-grid" id="featured-grid">
  {% assign featured = site.data.vinyls | where: "priority", "High" %}
  {% for item in featured limit: 10 %}
    <article
      class="card"
      data-artist="{{ item.Artist | escape }}"
      data-vinyl="{{ item.Vinyl | escape }}"
      data-cover="{{ item.Cover | escape }}"
    >
      <img
        class="cover"
        src="{{ '/assets/images/' | append: item.Cover | relative_url }}"
        alt="{{ item.Vinyl | escape }} by {{ item.Artist | escape }}"
        data-needs-lookup="{% if item.Cover == blank %}true{% else %}false{% endif %}"
      />
      <h3>{{ item.Vinyl }}</h3>
      <p class="artist">{{ item.Artist }}</p>

      <ul class="vendor-list">
        {% for pair in item %}
          {% assign key = pair[0] %}
          {% assign val = pair[1] %}
          {% unless key == "Cover" or key == "Artist" or key == "Vinyl" or key == "year" or key == "priority" or key == "bought price" or key == "boughtPrice" or key == "notes" %}
            {% if val != blank %}
              <li data-vendor="{{ key | escape }}" data-price="{{ val | escape }}">
                {{ key }}: RM {{ val }}
              </li>
            {% endif %}
          {% endunless %}
        {% endfor %}
      </ul>

      <p class="lowest-jpy" data-jpy-target>Calculating JPY...</p>
    </article>
  {% endfor %}
</div>

## Search Catalog

<input
  type="text"
  id="search-input"
  placeholder="Search by vinyl name, artist name, or partial..."
  autocomplete="off"
/>
<div id="search-results" class="card-grid"></div>

<script>
  window.VINYL_DATA = {{ site.data.records | jsonify }};
  window.SITE_BASEURL = {{ '' | relative_url | jsonify }};
</script>
<script src="{{ '/assets/js/recordsearch.js' | relative_url }}" defer></script>
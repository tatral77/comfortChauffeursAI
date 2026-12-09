# Google reviews on the home page

The home page can show your Google rating, the number of reviews and the latest reviews Google returns (up to five), below the reviews you publish yourself in Admin. It stays hidden until it is set up, and shows nothing if Google cannot be reached.

## Switch it on
1. Find your business's **Place ID**: in Google's Place ID Finder (developers.google.com/maps/documentation/places/web-service/place-id), search your business name and copy the ID (starts `ChIJ...`). It must be your Google Business Profile listing.
2. On Railway, in the **API** service, add `GOOGLE_PLACE_ID` with that ID. The `GOOGLE_MAPS_API_KEY` already used for addresses is reused; its Google Cloud project must have **Places API (New)** enabled (it is already needed for address search).
3. Redeploy. Check `https://<your API>/api/v1/places/google-reviews` shows `"available": true`.

## Things to know
- Reviews are shown exactly as Google returns them, including low ratings. Choosing only the good ones would mislead customers (and breaks UK rules on reviews), so nothing is filtered.
- Google returns at most five reviews, chosen by Google, not the five newest. The rating and count are for all reviews.
- The result is kept for 12 hours, so the cost is a few lookups a day. Reading reviews is a higher-priced Google Places field than an address lookup, so check the cost in Google Cloud once it runs.
- "See all reviews" and "Write a review" link to your Google listing; the Google attribution is shown as Google asks.
- Not added: star ratings in search results. Google does not show them for a business's own reviews of itself, and marking them up risks a penalty.
- Not added: automatic "please review us" messages. They count as marketing, which needs separate consent; a plain "Write a review" link is on the page instead.

Test: `tests/google_reviews.test.js`.

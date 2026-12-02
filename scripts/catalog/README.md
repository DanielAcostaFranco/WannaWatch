# Recommendation model

WannaWatch ranks movies with two parts:

1. **Movie vectors** (built here, offline). Every normal feature film on TMDB gets a 128-number vector: about 51,000 movies of 60+ minutes, not TV movies, with at least 25 votes. Shorts, TV movies and titles almost nobody has rated are left out, since there's nothing to learn about who'd like them. Two sources go into it:
   - TMDB's "people who liked this also liked" graph, a signal from real users' co-likes. It is turned into PPMI (positive pointwise mutual information).
   - Descriptive features, weighted with TF-IDF: keywords, director, cast, writers, composer, collection, language, country, decade and genres.

   Both blocks are compressed together with randomized SVD. Movies that feel alike end up close together, even when they don't share a genre.
2. **A personal taste profile** (in the app, `src/taste.js`). Each person's profile is a vector in the same space: the weighted sum of what they liked, minus a gentler weight for what they didn't. "Loved it" and high ratings count more, and a pass counts least.
   - **Ranking:** a movie's score is its similarity to the profile, plus a nudge toward well-known, well-rated films. That nudge is strong for new users and fades as the profile fills in.
   - **Exploration:** Thompson-style noise on the profile, which shrinks with feedback.
   - **Variety** (`DECK_VARIETY` in `src/taste.js`): liking several films of one kind used to fill the deck with near-copies (100% superhero films after a while, in `variety.mjs`'s simulation). Now a film loses points the more of the last 20 cards it resembles, and every 4th card comes from another part of the person's taste: a film close to something else they liked, unlike the recent cards. In the same simulation, superhero films settle around half the deck, with at most 2–3 in a row.

New users start by picking a few movies they love, which gives the profile a strong first signal.

**New releases between rebuilds.** Once a day the apps ask TMDB for popular recent films the catalog doesn't have yet (`recentReleases` in `src/tmdb.js`): ones out in theaters in the last 90 days, and ones released to stream or rent in the user's region in the last 60. Each one gets a stand-in vector, the weighted average of the catalog films TMDB says its fans also liked, and is added to the in-memory catalog (`refreshReleases` in `src/catalog.js`). They're ranked like any other film and labeled "New release". They're kept for 150 days, or until a rebuild gives them a full vector.

**Parents guide.** `public/catalog/parents.json` gives films five levels from 0 (none) to 10 (very strong): bad language, drugs & alcohol, violence & gore, sex & nudity, and sensitive themes. They're AI estimates written by Claude in a Claude Code session (no API key), most-voted films first, and the movie sheet labels them as estimates. The file is separate from the catalog, so adding films doesn't need a rebuild. Films without levels just don't show the section. After a rebuild or a batch of new releases, `node scripts/catalog/parents.mjs` lists the next films to rate, and `--check` validates the file.

## Rebuild

```bash
node scripts/catalog/fetch.mjs                           # picks the catalog, fetches TMDB signals (cached in .cache/)
node --max-old-space-size=8192 scripts/catalog/build.mjs  # ~4 min: vectors → public/catalog/catalog-v2.json (~15 MB)
```

The token comes from `.env.local`. A first fetch takes about 25 minutes.

**To add new releases**, delete `.cache/ids.json` and run both scripts again. Movies already fetched stay cached, so only the new ones are downloaded. Then bump `CATALOG_VERSION` in `build.mjs` and `CATALOG_FILE` in `src/catalog.js`. A new version means a new vector space: the apps rebuild each taste profile from the person's reactions, and the iPhone app downloads the new file once and keeps it.

## Measure

```bash
node scripts/catalog/evaluate.mjs                 # compare models
node scripts/catalog/evaluate.mjs --compare       # current catalog vs the previous one (.cache/v1/ids.json)
node scripts/catalog/demo.mjs 129 372058 862      # what someone who loves these movies would see
node scripts/catalog/experiment.mjs --profile     # try settings on a subset of people
node scripts/catalog/variety.mjs                  # does the deck get stuck on one kind of movie?
node scripts/catalog/variety.mjs --accuracy       # what the deck's variety costs in accuracy
```

The evaluation uses MovieLens "small", real ratings from about 600 people. It is downloaded into `.cache/movielens` and is only used for measuring, never shipped in the app, because its license doesn't allow commercial use.

- **Method:** each person's first 70% of ratings are the model's input. We then check whether the movies they rated 4+ afterwards appear in its top 20, out of the whole catalog.
- **"Beyond blockbusters"** counts only hits outside the 400 most-voted films, so a model can't look good just by recommending what's popular.

Results (601 people, 2026-11-24):

| Model | NDCG@20 | Hit rate | Hit rate after 5 ratings | Beyond blockbusters NDCG / hit |
|---|---|---|---|---|
| Most popular | 0.052 | 42% | 38% | 0 / 0% |
| Previous app model (genres + feature regression) | 0.039 | 35% | 16% | 0.019 / 19% |
| **Taste vectors (current)** | **0.082** | **54%** | **38%** | **0.029 / 28%** |

### Catalog of ~51,000 (2026-11-25)

Same people (602) and the same movies to predict. A film missing from a catalog can't be recommended or learned from by it.

| Catalog | NDCG@20 | Hit rate | Hit rate after 5 ratings | Beyond blockbusters NDCG / hit |
|---|---|---|---|---|
| Previous (11,272 films) | 0.080 | 55% | 35% | 0.028 / 27% |
| **Current (50,911 films)** | 0.074 | 54% | **39%** | 0.025 / 26% |

Pushing the bigger catalog harder toward popular films raises NDCG to as much as 0.093, but halves the beyond-blockbusters hit rate (13%). The taste settings were kept, since they favor real taste over popularity.


### Deck variety (2026-11-30)

Measured with the deck's own ranking (variety on), same 602 people. Variety always costs some accuracy on this test, because it only rewards guessing the next film, not a deck that keeps showing the rest of someone's taste.

| Deck | NDCG@20 | Hit rate | Hit rate after 5 ratings | Beyond blockbusters NDCG / hit | Superhero share (simulation) |
|---|---|---|---|---|---|
| Previous variety | 0.080 | 56% | 41% | 0.022 / 24% | 100% |
| **Current variety** | 0.071 | 55% | **42%** | 0.017 / 21% | **48%** |

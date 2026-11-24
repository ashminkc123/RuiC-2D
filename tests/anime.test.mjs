// Tests for AniMatch anime data (lib/anime.mjs). AniList is mocked; no network needed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { genresFrom, titleFrom, findCandidates, offlineCandidates } from "../lib/anime.mjs";

test("reads moods and genres from everyday words", () => {
  assert.deepEqual(genresFrom("something cosy and funny"), ["Comedy", "Slice of Life"]);
  assert.deepEqual(genresFrom("a scary mystery"), ["Horror", "Mystery"]);
  assert.deepEqual(genresFrom("hello"), []);
});

test("finds the title in 'like X' requests", () => {
  assert.equal(titleFrom("something like Frieren but shorter"), "Frieren");
  assert.equal(titleFrom('similar to "Spy x Family", please'), "Spy x Family");
  assert.equal(titleFrom("recommend me an anime"), null);
});

const media = (id, title, genres, extra = {}) => ({
  id,
  title: { english: title, romaji: title },
  seasonYear: 2020,
  format: "TV",
  episodes: 12,
  genres,
  averageScore: 80,
  siteUrl: "https://anilist.co/anime/" + id,
  isAdult: false,
  description: "<i>Desc</i> of " + title,
  ...extra,
});

test("uses AniList recommendations for 'like X' and filters adult/ecchi titles", async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    const body = JSON.parse(init.body);
    calls.push(body);
    if (body.query.includes("recommendations"))
      return Response.json({
        data: {
          Media: {
            ...media(1, "Frieren", ["Adventure", "Fantasy"]),
            recommendations: {
              nodes: [
                { mediaRecommendation: media(2, "Mushishi", ["Slice of Life"]) },
                { mediaRecommendation: media(3, "Bad One", ["Ecchi", "Comedy"]) },
                { mediaRecommendation: media(4, "Delicious in Dungeon", ["Fantasy"]) },
                { mediaRecommendation: media(5, "Adult", ["Drama"], { isAdult: true }) },
              ],
            },
          },
        },
      });
    return Response.json({ data: { Page: { media: [media(6, "Laid-Back Camp", ["Slice of Life"]), media(2, "Mushishi", ["Slice of Life"])] } } });
  };
  const r = await findCandidates("something like Frieren but cosy (test 1)", { fetchImpl });
  assert.equal(r.source, "anilist");
  assert.equal(r.basedOn.title, "Frieren");
  const titles = r.candidates.map((c) => c.title);
  assert.deepEqual(titles, ["Mushishi", "Delicious in Dungeon", "Laid-Back Camp"]);
  assert.ok(!titles.includes("Bad One") && !titles.includes("Adult"));
  assert.equal(r.candidates[0].blurb, "Desc of Mushishi");
  assert.equal(calls[0].variables.q, "Frieren");
});

test("falls back to labelled offline data when AniList fails", async () => {
  const r = await findCandidates("a scary horror show (test 2)", { fetchImpl: async () => { throw Error("offline"); } });
  assert.equal(r.source, "offline");
  assert.ok(r.candidates.some((c) => c.title === "Chainsaw Man"));
});

test("offline matching combines the named show's genres with the mood", () => {
  const list = offlineCandidates(["Slice of Life"], "Frieren", 3).map((c) => c.title);
  assert.equal(list[0], "Violet Evergarden");
  assert.ok(!list.includes("Frieren: Beyond Journey's End"));
});

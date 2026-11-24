// Anime data for the "Anime guide" personality (AniMatch mode).
//
// The language model is only allowed to recommend titles from a candidate list,
// and that list comes from the AniList public GraphQL API (https://anilist.co),
// so the host can't invent shows that don't exist. If AniList can't be reached,
// a small built-in sample list is used and the reply says it's offline data.

const ANILIST = "https://graphql.anilist.co";
const cache = new Map();
const CACHE_MS = 10 * 60 * 1000;

// Words people use -> AniList genres.
const GENRE_WORDS = {
  Action: ["action", "fight", "fighting", "battle", "hype", "shonen", "shounen"],
  Adventure: ["adventure", "journey", "quest", "travel", "explore"],
  Comedy: ["funny", "comedy", "laugh", "hilarious", "silly", "lighthearted", "light-hearted"],
  Drama: ["drama", "emotional", "cry", "sad", "tearjerker", "touching"],
  Fantasy: ["fantasy", "magic", "isekai", "elves", "dragons", "wizard"],
  Horror: ["horror", "scary", "creepy", "spooky", "gore"],
  Mystery: ["mystery", "detective", "puzzle", "whodunit"],
  Psychological: ["psychological", "mind", "mind-bending", "dark"],
  Romance: ["romance", "romantic", "love", "dating", "couple"],
  "Sci-Fi": ["sci-fi", "scifi", "science fiction", "space", "robot", "future", "time travel", "cyberpunk"],
  Mecha: ["mecha", "mech", "giant robot"],
  "Slice of Life": ["slice of life", "cosy", "cozy", "chill", "relaxing", "wholesome", "comfy", "calm", "iyashikei"],
  Sports: ["sport", "sports", "volleyball", "basketball", "soccer", "football", "tennis", "running"],
  Music: ["music", "band", "idol", "singing", "guitar"],
  Supernatural: ["supernatural", "ghost", "spirits", "yokai", "demons", "curse"],
  Thriller: ["thriller", "suspense", "tense"],
};
const EXCLUDED_GENRES = new Set(["Hentai", "Ecchi"]);

export function genresFrom(text) {
  const t = " " + String(text || "").toLowerCase() + " ";
  const out = [];
  for (const [genre, words] of Object.entries(GENRE_WORDS))
    if (words.some((w) => t.includes(" " + w + " ") || t.includes(" " + w + ",") || t.includes(" " + w + ".")))
      out.push(genre);
  return out;
}

// "something like Frieren but shorter" -> "Frieren"
export function titleFrom(text) {
  const m = String(text || "").match(/\b(?:like|similar to|same vibe as|as good as|loved|enjoyed)\s+["“']?([^"”'.,!?;]+?)["”']?(?:\s+(?:but|and|with|except|which|that|because)\b|[.,!?;]|$)/i);
  if (!m) return null;
  const title = m[1].trim();
  return title.length >= 2 && title.length <= 60 ? title : null;
}

function toCandidate(m) {
  const title = m.title?.english || m.title?.romaji || m.title?.native;
  return {
    id: m.id,
    title,
    year: m.seasonYear || m.startDate?.year || null,
    format: m.format || null,
    episodes: m.episodes || null,
    genres: (m.genres || []).filter((g) => !EXCLUDED_GENRES.has(g)),
    score: m.averageScore || null,
    url: m.siteUrl || null,
    blurb: m.description
      ? m.description
          .replace(/<[^>]+>/g, "")
          .replace(/\s+/g, " ")
          .slice(0, 160)
      : "",
  };
}

// Never recommend adult or ecchi titles (the audience may include minors).
const safe = (m) => !!m && !m.isAdult && !(m.genres || []).some((g) => EXCLUDED_GENRES.has(g));

const FIELDS = `id title { romaji english native } seasonYear startDate { year } format episodes genres averageScore siteUrl isAdult description(asHtml: false)`;

async function anilist(query, variables, { fetchImpl = fetch, timeoutMs = 8000 } = {}) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetchImpl(ANILIST, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ query, variables }),
      signal: ctl.signal,
    });
    if (!r.ok) throw Error("AniList HTTP " + r.status);
    const v = await r.json();
    if (v.errors?.length) throw Error(v.errors[0].message);
    return v.data;
  } finally {
    clearTimeout(timer);
  }
}

export async function findCandidates(message, { fetchImpl = fetch, limit = 8, offline = false } = {}) {
  const genres = genresFrom(message);
  const title = titleFrom(message);
  const key = JSON.stringify({ genres, title });
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value;
  let value;
  if (offline) value = { source: "offline", candidates: offlineCandidates(genres, title, limit) };
  else
    try {
      let list = [];
      let basedOn = null;
      if (title) {
        const d = await anilist(
          `query($q:String){ Media(search:$q, type:ANIME, isAdult:false){ ${FIELDS} recommendations(sort:RATING_DESC, perPage:12){ nodes { mediaRecommendation { ${FIELDS} } } } } }`,
          { q: title },
          { fetchImpl },
        );
        if (d?.Media) {
          basedOn = toCandidate(d.Media);
          list = d.Media.recommendations.nodes.map((n) => n.mediaRecommendation).filter(safe);
        }
      }
      if (list.length < 3) {
        const d = await anilist(
          `query($g:[String]){ Page(perPage:20){ media(type:ANIME, isAdult:false, genre_in:$g, sort:[SCORE_DESC, POPULARITY_DESC], popularity_greater:20000){ ${FIELDS} } } }`,
          { g: genres.length ? genres : null },
          { fetchImpl },
        );
        list = list.concat(d.Page.media);
      }
      const seen = new Set(basedOn ? [basedOn.id] : []);
      const candidates = list
        .filter(safe)
        .map(toCandidate)
        .filter((c) => c.title && !seen.has(c.id) && seen.add(c.id))
        .slice(0, limit);
      value = { source: "anilist", basedOn, candidates };
    } catch (error) {
      value = { source: "offline", error: error.message, candidates: offlineCandidates(genres, title, limit) };
    }
  cache.set(key, { at: Date.now(), value });
  return value;
}

// Built-in fallback so the guide still works without internet (clearly labelled offline).
export const OFFLINE_ANIME = [
  { title: "Frieren: Beyond Journey's End", year: 2023, format: "TV", genres: ["Adventure", "Drama", "Fantasy"] },
  { title: "Delicious in Dungeon", year: 2024, format: "TV", genres: ["Adventure", "Comedy", "Fantasy"] },
  { title: "The Apothecary Diaries", year: 2023, format: "TV", genres: ["Drama", "Mystery"] },
  { title: "Spy x Family", year: 2022, format: "TV", genres: ["Action", "Comedy", "Slice of Life"] },
  { title: "Bocchi the Rock!", year: 2022, format: "TV", genres: ["Comedy", "Music", "Slice of Life"] },
  { title: "Laid-Back Camp", year: 2018, format: "TV", genres: ["Comedy", "Slice of Life"] },
  { title: "K-On!", year: 2009, format: "TV", genres: ["Comedy", "Music", "Slice of Life"] },
  { title: "Violet Evergarden", year: 2018, format: "TV", genres: ["Drama", "Fantasy", "Slice of Life"] },
  { title: "Natsume's Book of Friends", year: 2008, format: "TV", genres: ["Drama", "Slice of Life", "Supernatural"] },
  { title: "Mushishi", year: 2005, format: "TV", genres: ["Adventure", "Mystery", "Slice of Life", "Supernatural"] },
  { title: "Your Lie in April", year: 2014, format: "TV", genres: ["Drama", "Music", "Romance"] },
  { title: "Horimiya", year: 2021, format: "TV", genres: ["Comedy", "Romance", "Slice of Life"] },
  { title: "Kaguya-sama: Love is War", year: 2019, format: "TV", genres: ["Comedy", "Psychological", "Romance"] },
  { title: "Toradora!", year: 2008, format: "TV", genres: ["Comedy", "Drama", "Romance", "Slice of Life"] },
  { title: "A Silent Voice", year: 2016, format: "Movie", genres: ["Drama", "Romance"] },
  { title: "Your Name.", year: 2016, format: "Movie", genres: ["Drama", "Romance", "Supernatural"] },
  { title: "Spirited Away", year: 2001, format: "Movie", genres: ["Adventure", "Fantasy", "Supernatural"] },
  { title: "Fullmetal Alchemist: Brotherhood", year: 2009, format: "TV", genres: ["Action", "Adventure", "Drama", "Fantasy"] },
  { title: "Attack on Titan", year: 2013, format: "TV", genres: ["Action", "Drama", "Fantasy", "Mystery"] },
  { title: "Demon Slayer: Kimetsu no Yaiba", year: 2019, format: "TV", genres: ["Action", "Adventure", "Fantasy", "Supernatural"] },
  { title: "Jujutsu Kaisen", year: 2020, format: "TV", genres: ["Action", "Drama", "Supernatural"] },
  { title: "Mob Psycho 100", year: 2016, format: "TV", genres: ["Action", "Comedy", "Supernatural"] },
  { title: "One Punch Man", year: 2015, format: "TV", genres: ["Action", "Comedy", "Sci-Fi", "Supernatural"] },
  { title: "Haikyu!!", year: 2014, format: "TV", genres: ["Comedy", "Drama", "Sports"] },
  { title: "Ping Pong the Animation", year: 2014, format: "TV", genres: ["Psychological", "Sports"] },
  { title: "Steins;Gate", year: 2011, format: "TV", genres: ["Drama", "Psychological", "Sci-Fi", "Thriller"] },
  { title: "Cowboy Bebop", year: 1998, format: "TV", genres: ["Action", "Adventure", "Drama", "Sci-Fi"] },
  { title: "Death Note", year: 2006, format: "TV", genres: ["Mystery", "Psychological", "Supernatural", "Thriller"] },
  { title: "Odd Taxi", year: 2021, format: "TV", genres: ["Drama", "Mystery", "Psychological"] },
  { title: "Chainsaw Man", year: 2022, format: "TV", genres: ["Action", "Drama", "Horror", "Supernatural"] },
];

export function offlineCandidates(genres = [], title = null, limit = 8) {
  const t = (title || "").toLowerCase();
  const base = t ? OFFLINE_ANIME.find((a) => a.title.toLowerCase().includes(t)) : null;
  const want = new Set([...genres, ...(base ? base.genres : [])]);
  return OFFLINE_ANIME.filter((a) => a !== base)
    .map((a, i) => ({ a, i, s: want.size ? a.genres.filter((g) => want.has(g)).length : 1 }))
    .filter((x) => x.s > 0)
    .sort((x, y) => y.s - x.s || x.i - y.i)
    .slice(0, limit)
    .map(({ a }) => ({ ...a, score: null, url: null, blurb: "" }));
}

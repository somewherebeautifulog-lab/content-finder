/** The niches and where each one is read on every platform. */
export interface Niche {
  slug: string;
  name: string;
  emoji: string;
  /** Facebook searches used to find Pages in the niche (Pages are then read every day). */
  fbFind: string[];
  igTags: string[];
  subreddits: string[];
  /** X search (advanced syntax). */
  x: string;
  pins: string[];
}

const X_TAIL = "lang:en -filter:replies";

export const NICHES: Niche[] = [
  {
    slug: "nostalgia", name: "Nostalgia", emoji: "📻",
    fbFind: ["remember when", "grew up in the 70s", "who remembers this"],
    igTags: ["nostalgia", "80skids", "90snostalgia"],
    subreddits: ["nostalgia", "OldSchoolCool", "90s"],
    x: `(nostalgia OR "remember when" OR "grew up") min_faves:500 ${X_TAIL}`,
    pins: ["80s nostalgia", "retro memories", "vintage kitchen"],
  },
  {
    slug: "heartwarming", name: "Heartwarming", emoji: "💛",
    fbFind: ["heartwarming story", "act of kindness", "rescued and"],
    igTags: ["wholesome", "kindness", "goodnews"],
    subreddits: ["MadeMeSmile", "HumansBeingBros", "wholesome"],
    x: `(heartwarming OR wholesome OR kindness) min_faves:500 ${X_TAIL}`,
    pins: ["wholesome quotes", "kindness quotes", "heartwarming stories"],
  },
  {
    slug: "pets", name: "Pets", emoji: "🐾",
    fbFind: ["dog lovers", "cat lovers", "rescue dog"],
    igTags: ["dogsofinstagram", "catsofinstagram", "puppylove"],
    subreddits: ["aww", "cats", "dogs"],
    x: `(dog OR cat OR puppy OR kitten) min_faves:2000 filter:media ${X_TAIL}`,
    pins: ["funny dogs", "cat care tips", "puppy training tips"],
  },
  {
    slug: "parenting", name: "Parenting & Grandparents", emoji: "👨‍👩‍👧",
    fbFind: ["parenting tips", "mom life", "grandma"],
    igTags: ["momlife", "parentingtips", "grandparents"],
    subreddits: ["Parenting", "Mommit", "daddit"],
    x: `(parenting OR toddler OR "my kids") min_faves:1000 ${X_TAIL}`,
    pins: ["parenting tips", "toddler activities", "grandparents quotes"],
  },
  {
    slug: "home", name: "Home, DIY & Cleaning", emoji: "🧽",
    fbFind: ["cleaning hack", "life hack", "home tips"],
    igTags: ["cleaninghacks", "homehacks", "diyhome"],
    subreddits: ["CleaningTips", "lifehacks", "DIY"],
    x: `("cleaning hack" OR lifehack OR "life hack") min_faves:300 ${X_TAIL}`,
    pins: ["cleaning hacks", "home organization ideas", "diy home projects"],
  },
  {
    slug: "recipes", name: "Recipes & Food", emoji: "🍲",
    fbFind: ["easy recipe", "dinner recipe", "grandma's recipe"],
    igTags: ["easyrecipes", "dinnerideas", "comfortfood"],
    subreddits: ["recipes", "Cooking", "food"],
    x: `(recipe OR dinner OR baking) min_faves:1000 filter:media ${X_TAIL}`,
    pins: ["easy dinner recipes", "crockpot recipes", "dessert recipes"],
  },
  {
    slug: "health", name: "Health & Wellness", emoji: "🌿",
    fbFind: ["health tips", "signs your body", "doctors say"],
    igTags: ["healthtips", "wellness", "healthyhabits"],
    subreddits: ["HealthyFood", "sleep", "nutrition"],
    x: `("health tips" OR wellness OR "healthy habits") min_faves:300 ${X_TAIL}`,
    pins: ["health tips", "healthy habits", "natural remedies"],
  },
  {
    slug: "humour", name: "Humour", emoji: "😂",
    fbFind: ["funny memes", "so relatable", "hilarious"],
    igTags: ["funnymemes", "relatablememes", "humor"],
    subreddits: ["funny", "memes", "me_irl"],
    x: `(funny OR lol OR relatable) min_faves:5000 ${X_TAIL}`,
    pins: ["funny quotes", "relatable memes", "funny humor"],
  },
  {
    slug: "life", name: "Relationships & Life Lessons", emoji: "💬",
    fbFind: ["life lessons", "relationship advice", "wise words"],
    igTags: ["lifelessons", "relationshipquotes", "wisdom"],
    subreddits: ["GetMotivated", "LifeProTips", "relationship_advice"],
    x: `("life lesson" OR relationships OR "life advice") min_faves:1000 ${X_TAIL}`,
    pins: ["life lessons quotes", "relationship quotes", "wisdom quotes"],
  },
  {
    slug: "facts", name: "Viral Facts & History", emoji: "🧠",
    fbFind: ["did you know", "history facts", "fun fact"],
    igTags: ["didyouknow", "history", "funfacts"],
    subreddits: ["todayilearned", "interestingasfuck", "history"],
    x: `("did you know" OR "fun fact" OR "on this day") min_faves:1000 ${X_TAIL}`,
    pins: ["fun facts", "history facts", "did you know facts"],
  },
  {
    slug: "gardening", name: "Gardening", emoji: "🌱",
    fbFind: ["gardening tips", "garden hack", "grow your own"],
    igTags: ["gardening", "gardeningtips", "homestead"],
    subreddits: ["gardening", "vegetablegardening", "homestead"],
    x: `(gardening OR garden OR homestead) min_faves:500 ${X_TAIL}`,
    pins: ["gardening tips", "vegetable garden ideas", "backyard garden"],
  },
  {
    slug: "nature", name: "Nature & Animals", emoji: "🦊",
    fbFind: ["wildlife", "amazing animals", "nature lovers"],
    igTags: ["wildlife", "naturephotography", "animals"],
    subreddits: ["Awwducational", "AnimalsBeingBros", "wildlifephotography"],
    x: `(wildlife OR nature OR animals) min_faves:2000 filter:media ${X_TAIL}`,
    pins: ["wildlife photography", "amazing animals", "nature photography"],
  },
  {
    slug: "entertainment", name: "Entertainment", emoji: "🎬",
    fbFind: ["celebrity news", "new movie", "tv show"],
    igTags: ["celebrity", "movies", "tvshows"],
    subreddits: ["entertainment", "movies", "television"],
    x: `(movie OR celebrity OR trailer OR "tv show") min_faves:5000 ${X_TAIL}`,
    pins: ["celebrity style", "movie quotes", "tv show memes"],
  },
  {
    slug: "sports", name: "Sports", emoji: "🏈",
    fbFind: ["nfl", "nba highlights", "sports news"],
    igTags: ["sports", "nfl", "nba"],
    subreddits: ["sports", "nfl", "nba"],
    x: `(NFL OR NBA OR MLB OR soccer) min_faves:5000 ${X_TAIL}`,
    pins: ["sports quotes", "football memes", "basketball"],
  },
  {
    slug: "news", name: "News", emoji: "📰",
    fbFind: ["breaking news", "news today", "just in"],
    igTags: ["news", "breakingnews", "goodnews"],
    subreddits: ["news", "UpliftingNews", "nottheonion"],
    x: `(breaking OR "just in") min_faves:5000 ${X_TAIL}`,
    pins: ["good news", "positive news", "world news"],
  },
];

export const nicheBySlug = (slug: string) => NICHES.find((n) => n.slug === slug);

export const PLATFORMS = ["facebook", "instagram", "reddit", "x", "pinterest"] as const;
export type Platform = (typeof PLATFORMS)[number];
export const PLATFORM_NAMES: Record<Platform, string> = { facebook: "Facebook", instagram: "Instagram", reddit: "Reddit", x: "X", pinterest: "Pinterest" };

/** Platforms whose rankings surface older posts: their age on the site counts from when we found them. */
export const AGE_BY_FOUND: ReadonlySet<string> = new Set(["instagram", "pinterest"]);

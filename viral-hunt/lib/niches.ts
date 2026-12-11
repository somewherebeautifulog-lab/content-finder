/** The niches and where each one is read on every platform. */
export interface Niche {
  slug: string;
  name: string;
  emoji: string;
  /** Facebook Pages always followed for this niche (links or handles). */
  fbPages?: string[];
  /** Facebook Page-name searches used to find Pages in the niche (Pages are then read every day). */
  fbFind: string[];
  igTags: string[];
  subreddits: string[];
  /** X search (advanced syntax). */
  x: string;
  pins: string[];
  /** Words a post in this niche usually has. Used to pick Facebook Pages and to drop Pages that drift off topic. */
  topic: RegExp;
}

const X_TAIL = "lang:en -filter:replies";

export const NICHES: Niche[] = [
  {
    slug: "nostalgia", name: "Nostalgia", emoji: "📻",
    fbFind: ["nostalgia", "remember when", "good old days", "vintage america", "retro"],
    fbPages: ["103982411015535", "1743214965908686", "47619793252", "114106038327844", "106419989025675", "498932949981400", "22003234344", "AmoMamaNostalgia", "DoYouRememberWhen1"],
    igTags: ["nostalgia", "80skids", "90snostalgia"],
    subreddits: ["nostalgia", "OldSchoolCool", "90s"],
    x: `(nostalgia OR "remember when" OR "grew up") min_faves:500 ${X_TAIL}`,
    pins: ["80s nostalgia", "retro memories", "vintage kitchen"],
    topic: /\b(remember|grew up|back in the day|childhood|(19)?[5-9]0s|old[- ]school|vintage|retro|nostalgi|those days|years ago|throwback|classic|used to)/i,
  },
  {
    slug: "heartwarming", name: "Heartwarming", emoji: "💛",
    fbFind: ["heartwarming", "wholesome", "kindness", "faith in humanity", "feel good stories"],
    fbPages: ["691679627521105", "364861850347799", "225536927953817", "101741528875737", "148258728377788", "1818749535063540", "20895479504", "304753946634752", "305142806569363"],
    igTags: ["wholesome", "kindness", "goodnews"],
    subreddits: ["MadeMeSmile", "HumansBeingBros", "wholesome"],
    x: `(heartwarming OR wholesome OR kindness) min_faves:500 ${X_TAIL}`,
    pins: ["wholesome quotes", "kindness quotes", "heartwarming stories"],
    topic: /\b(kind|kindness|heart|wholesome|rescued|hero|tears|grateful|thank|stranger|surprise|reunion|humanity|touching|smile|caring|hug)/i,
  },
  {
    slug: "pets", name: "Pets", emoji: "🐾",
    fbFind: ["dog lovers", "cat lovers", "puppies", "funny cats", "dogs"],
    fbPages: ["41288731654", "398337363543944", "684799998223029", "103731108819857", "1576966392631989", "366827403332071", "198036347625227", "25372476424", "1842334169315032"],
    igTags: ["dogsofinstagram", "catsofinstagram", "puppylove"],
    subreddits: ["aww", "cats", "dogs"],
    x: `(dog OR cat OR puppy OR kitten) min_faves:2000 filter:media ${X_TAIL}`,
    pins: ["funny dogs", "cat care tips", "puppy training tips"],
    topic: /\b(dogs?|pupp|pup|cats?|kitten|kitty|pets?|paws?|rescue|adopt|vet|breed|meow|woof|fur ?baby)/i,
  },
  {
    slug: "parenting", name: "Parenting & Grandparents", emoji: "👨‍👩‍👧",
    fbFind: ["parenting", "mom life", "grandparents", "dad life", "moms"],
    fbPages: ["108054067334746", "20895479504", "109192898439744", "ScaryMommy", "herviewfromhome", "whatsupmoms", "parentsmagazine"],
    igTags: ["momlife", "parentingtips", "grandparents"],
    subreddits: ["Parenting", "Mommit", "daddit"],
    x: `(parenting OR toddler OR "my kids") min_faves:1000 ${X_TAIL}`,
    pins: ["parenting tips", "toddler activities", "grandparents quotes"],
    topic: /\b(mom|mum|dad|parent|kids?|child|toddler|bab(y|ies)|son|daughter|grandm|grandp|grandchild|grandkids|famil|mother|father)/i,
  },
  {
    slug: "home", name: "Home, DIY & Cleaning", emoji: "🧽",
    fbFind: ["cleaning hacks", "home hacks", "life hacks", "diy", "home decor"],
    fbPages: ["29574925479", "43794751042", "40241492597", "673283106147611", "108426075871875", "1204104806111702", "1293249994073498", "513269618684019", "Hometalk"],
    igTags: ["cleaninghacks", "homehacks", "diyhome"],
    subreddits: ["CleaningTips", "lifehacks", "DIY"],
    x: `("cleaning hack" OR lifehack OR "life hack") min_faves:300 ${X_TAIL}`,
    pins: ["cleaning hacks", "home organization ideas", "diy home projects"],
    topic: /\b(clean|hack|tips?|diy|home|house|kitchen|laundry|organi[sz]|stain|decor|bathroom|vinegar|baking soda|declutter)/i,
  },
  {
    slug: "recipes", name: "Recipes & Food", emoji: "🍲",
    fbFind: ["recipes", "easy recipes", "cooking", "tasty", "dinner ideas"],
    fbPages: ["1614251518827491", "192736251204447", "136841459683926", "31296838546", "delish", "allrecipes", "tasteofhome"],
    igTags: ["easyrecipes", "dinnerideas", "comfortfood"],
    subreddits: ["recipes", "Cooking", "food"],
    x: `(recipe OR dinner OR baking) min_faves:1000 filter:media ${X_TAIL}`,
    pins: ["easy dinner recipes", "crockpot recipes", "dessert recipes"],
    topic: /\b(recipe|cook|bak(e|ing)|dinner|lunch|breakfast|dessert|cake|soup|chicken|beef|pasta|ingredient|oven|delicious|tasty|meal|casserole)/i,
  },
  {
    slug: "health", name: "Health & Wellness", emoji: "🌿",
    fbFind: ["health tips", "healthy living", "natural remedies", "wellness", "healthy"],
    fbPages: ["139862856849706", "259961624025066", "1593454974299234", "343726212168706", "137515039656851", "215274871844733", "193150753878650", "healthline"],
    igTags: ["healthtips", "wellness", "healthyhabits"],
    subreddits: ["HealthyFood", "sleep", "nutrition"],
    x: `("health tips" OR wellness OR "healthy habits") min_faves:300 ${X_TAIL}`,
    pins: ["health tips", "healthy habits", "natural remedies"],
    topic: /\b(health|body|doctor|symptom|signs?|vitamin|sleep|blood|pain|disease|diet|weight|immun|gut|brain|remed|wellness|inflammation)/i,
  },
  {
    slug: "humour", name: "Humour", emoji: "😂",
    fbFind: ["funny", "memes", "humor", "jokes", "funny videos"],
    fbPages: ["1718650065041649", "2017219681868111", "545091582246341", "146505212039213", "199098633470668", "271915499553486", "1567881393436381", "126260014251", "9gag"],
    igTags: ["funnymemes", "relatablememes", "humor"],
    subreddits: ["funny", "memes", "me_irl"],
    x: `(funny OR lol OR relatable) min_faves:5000 ${X_TAIL}`,
    pins: ["funny quotes", "relatable memes", "funny humor"],
    topic: /(\b(funny|lol|joke|laugh|hilarious|meme|relatable|humou?r|comedy|when you|me:)|😂|🤣)/i,
  },
  {
    slug: "life", name: "Relationships & Life Lessons", emoji: "💬",
    fbFind: ["life lessons", "quotes", "relationships", "motivation", "wisdom"],
    fbPages: ["354522044588660", "897393153671209", "71760664768", "152560524786653", "1571910566387210", "305142806569363", "234245567062482", "1012606228843914"],
    igTags: ["lifelessons", "relationshipquotes", "wisdom"],
    subreddits: ["GetMotivated", "LifeProTips", "relationship_advice"],
    x: `("life lesson" OR relationships OR "life advice") min_faves:1000 ${X_TAIL}`,
    pins: ["life lessons quotes", "relationship quotes", "wisdom quotes"],
    topic: /\b(life|lesson|wisdom|relationship|marriage|toxic|friend|people|respect|happiness|quote|advice|heal|trust|truth|someone)/i,
  },
  {
    slug: "facts", name: "Viral Facts & History", emoji: "🧠",
    fbFind: ["history", "facts", "did you know", "amazing facts", "history pictures"],
    fbPages: ["231435026494", "420171948023207", "1491940091109193", "109710707514198", "693504594115135", "235877164588", "146490875460901", "584396098424365", "126260014251"],
    igTags: ["didyouknow", "history", "funfacts"],
    subreddits: ["todayilearned", "interestingasfuck", "history"],
    x: `("did you know" OR "fun fact" OR "on this day") min_faves:1000 ${X_TAIL}`,
    pins: ["fun facts", "history facts", "did you know facts"],
    topic: /\b(did you know|facts?|histor|century|ancient|discover|scientist|study|record|invent|museum|war|years ago|world)/i,
  },
  {
    slug: "gardening", name: "Gardening", emoji: "🌱",
    fbFind: ["gardening", "garden", "gardening tips", "homesteading", "houseplants"],
    fbPages: ["109302482070151", "552579784604497", "105657795334332", "138961839302030", "GardeningKnowHow", "epicgardening", "theoldfarmersalmanac"],
    igTags: ["gardening", "gardeningtips", "homestead"],
    subreddits: ["gardening", "vegetablegardening", "homestead"],
    x: `(gardening OR garden OR homestead) min_faves:500 ${X_TAIL}`,
    pins: ["gardening tips", "vegetable garden ideas", "backyard garden"],
    topic: /\b(garden|plant|grow|seed|soil|tomato|flower|bloom|compost|harvest|weed|prune|vegetable|backyard)/i,
  },
  {
    slug: "nature", name: "Nature & Animals", emoji: "🦊",
    fbFind: ["wildlife", "animals", "nature", "wild animals", "earth"],
    fbPages: ["100874768569926", "122094543932011477", "998081970046090", "213239222786059", "103453032682370", "65676345841", "526306883902409", "natgeowild", "bbcearth"],
    igTags: ["wildlife", "naturephotography", "animals"],
    subreddits: ["Awwducational", "AnimalsBeingBros", "wildlifephotography"],
    x: `(wildlife OR nature OR animals) min_faves:2000 filter:media ${X_TAIL}`,
    pins: ["wildlife photography", "amazing animals", "nature photography"],
    topic: /\b(wildlife|animals?|nature|birds?|ocean|forest|wild|species|bears?|whales?|eagle|lion|elephant|wol(f|ves)|deer|national park|sea)/i,
  },
  {
    slug: "entertainment", name: "Entertainment", emoji: "🎬",
    fbFind: ["celebrity news", "movies", "entertainment news", "tv shows", "hollywood"],
    fbPages: ["95926963131", "386146869432", "89033370735", "105558754896", "59685491632", "8719774366", "61348233862", "119670598057754", "121798958156"],
    igTags: ["celebrity", "movies", "tvshows"],
    subreddits: ["entertainment", "movies", "television"],
    x: `(movie OR celebrity OR trailer OR "tv show") min_faves:5000 ${X_TAIL}`,
    pins: ["celebrity style", "movie quotes", "tv show memes"],
    topic: /\b(movie|film|actor|actress|celebrit|star|tv|show|series|netflix|music|singer|song|album|hollywood|concert|trailer|episode|oscar|grammy)/i,
  },
  {
    slug: "sports", name: "Sports", emoji: "🏈",
    fbFind: ["nfl", "nba", "sports", "football", "sports highlights"],
    fbPages: ["566760030037879", "20245299744", "348156187501", "37510781596", "148133088575385", "274917909278341", "387986324607909", "ESPN", "bleacherreport"],
    igTags: ["sports", "nfl", "nba"],
    subreddits: ["sports", "nfl", "nba"],
    x: `(NFL OR NBA OR MLB OR soccer) min_faves:5000 ${X_TAIL}`,
    pins: ["sports quotes", "football memes", "basketball"],
    topic: /\b(nfl|nba|mlb|nhl|football|basketball|baseball|soccer|hockey|game|team|coach|player|season|playoff|championship|touchdown|league|ufc|golf|tennis)/i,
  },
  {
    slug: "news", name: "News", emoji: "📰",
    fbFind: ["news", "breaking news", "daily news", "usa news", "world news"],
    fbPages: ["13312631635", "97212224368", "6149699161", "117118184990145", "143666524748", "442430012490396", "18343191100", "129617873765147", "ABCNews"],
    igTags: ["news", "breakingnews", "goodnews"],
    subreddits: ["news", "UpliftingNews", "nottheonion"],
    x: `(breaking OR "just in") min_faves:5000 ${X_TAIL}`,
    pins: ["good news", "positive news", "world news"],
    topic: /\b(news|breaking|report|police|officials|today|update|announced|storm|weather|crash|fire|according to|just in)/i,
  },
];

export const nicheBySlug = (slug: string) => NICHES.find((n) => n.slug === slug);

export const PLATFORMS = ["facebook", "instagram", "reddit", "x", "pinterest"] as const;
export type Platform = (typeof PLATFORMS)[number];
export const PLATFORM_NAMES: Record<Platform, string> = { facebook: "Facebook", instagram: "Instagram", reddit: "Reddit", x: "X", pinterest: "Pinterest" };

/** Platforms whose rankings surface older posts: their age on the site counts from when we found them. */
export const AGE_BY_FOUND: ReadonlySet<string> = new Set(["instagram", "pinterest"]);

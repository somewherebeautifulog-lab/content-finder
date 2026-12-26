/** Pinterest keyword groups and parser (no server imports, safe for the browser). */

/**
 * Keyword groups built from the page's top 100 posts (Jul–Dec 2026, Meta export),
 * one group per angle that went viral. Lines starting with # name a group;
 * the numbers in brackets are the post's rank in that top 100.
 * "Dec #n" is the post's rank among the 152 posts of Dec 1–13 2026.
 * Dec 26 update: the 61 posts of Dec 1–25 with 100k+ views added new keywords and three groups (classic TV, grief, retirement).
 */
export const DEFAULT_PIN_TEXT = `# Childhood nostalgia (#1 streetlights, #7 Sundays, #40 1960s wedding, #80 neighbors)
home before the streetlights came on
growing up in the 70s memories
things only boomers remember
70s childhood memories
old fashioned sunday
how sundays used to be
1960s wedding memories
church basement wedding reception
neighbors used to help each other
back in my day quotes
born between 1965 and 1980 gen x childhood
latchkey kid house key on a shoelace
born between 1946 and 1964 boomer memories
prices in 1970 vs today
things we did before cell phones
lazy sunday afternoons in the 70s
vintage ladies white gloves for church
1950s glove etiquette

# Manners & etiquette (#2 manners, #15 good guests, #43 1800s rules, #52 house rules)
manners every kid should know by 13
old fashioned manners
vintage etiquette rules
manners from the 1800s
thanksgiving guest etiquette
how to be a good house guest
unwritten family house rules
boy scout manners 1912
holiday house guest etiquette strip the bed
good manners nobody teaches you
unspoken rules of good manners
1880s parenting advice
old etiquette books conversation

# Grandma rules & folk superstitions (#30 grandma rules, #29 red string, #73 herbs)
grandma superstitions
old wives tales
southern superstitions money
grandma sayings and wisdom
red string ankle meaning
folk traditions for luck
cleansing a room with dried herbs
horseshoe over the door good luck
good luck charms around the world
black cat folklore and cat color superstitions

# Nature folklore & backyard (#3 wooly bear, #4 orb weaver, #6 deer, #58 pigeons, #70 guinea fowl)
woolly bear caterpillar winter forecast
weather folklore signs of hard winter
orb weaver spider facts
spiders are good for your garden
deer crossing season safety
backyard wildlife facts
pigeon facts
guinea fowl tick control
ducks in the garden pest control
backyard chickens tips
opossum under the deck in winter
opossum facts ticks
training chickens to come when called

# What kids notice / parenting (#5, #17, #20, #26, #49, #68, #89)
what children notice about their parents
things kids remember about parents
old school parenting
life skills kids should learn by 13
after school restraint collapse
what to teach kids if lost in a store
grandparents and grandchildren bond
corny jokes for grandkids
difficult child having a hard morning
what to say back when kids are unkind
when your child stops telling you things
kids play with the box not the toy
car ride games for kids
three hand squeezes i love you family tradition

# Aging parents & mothers (#9, #10, #28, #39, #41, #48, #31 dads)
aging parents quotes
when parents become your children
caring for an elderly parent
call your mom while you can
questions to ask your parents before it is too late
things mothers say that mean i love you
strong mother quotes
mom waiting up for you
dad advice quotes
record family stories questions for parents
aging mother says she is fine

# Inner peace & letting go (#8, #11, #13, #33, #51, #69, #84, #85)
circle of control
stop carrying what is not yours
quiet detachment quotes
leaf branch root people
not everyone deserves a seat at your table
anger is grief
people pleasing childhood survival
life does not follow a timeline
which hard will you choose
what good people do quietly
quiet sins we carry
love should add to your life
when a woman has finally had enough
enjoying being alone as a woman
self care calendar one date a month
tired of people pleasing after 40

# Healthy aging habits (#14, #23, #36, #38, #54, #95)
small habits for a longer life
walking benefits for seniors
breathing techniques for anxiety
how to lower cortisol naturally
stages of sleep explained
body signals you ignore
habits of happy people
morning affirmations for women
why you wake up before your alarm
yoga vs pilates for women over 50

# Old-fashioned home & kitchen (#45, #46, #56, #60, #64, #82, #86, #87, #90, #97)
white vinegar cleaning hacks
old fashioned cleaning recipes
homemade chocolate milk mix
egg freshness float test
types of onions and how to use them
old fashioned leftover meal plan
ways to lower electric bill in winter
bathroom cleaning hacks
habits of organized homes
take your shoes off at the door
grandma's kitchen cleanup routine after sunday dinner
depression era frugal habits our mothers had
old fashioned frugal living tips
drying herbs in a farmhouse kitchen
simplify life decision fatigue

# Paperwork & preparedness (#25, #35, #94, #99)
important documents binder family
things to do before you turn 65
emergency go bag checklist
packing tips for seniors

# Cats & dogs (#22, #42, #55, #61, #67, #71, #76, #78)
cat facts you did not know
what cats teach us about life
indoor vs outdoor cats
houseplants toxic to cats
smells cats hate
signs your dog loves you
indoor games for dogs rainy day
cats vs dogs love
things cats notice about their owners
senior dog gray muzzle
are dogs jealous when you hug
why dogs watch you all the time
what dogs do at night while you sleep
why your cat gives you that look

# Seasons & holidays (#34, #63, #77, #79)
cozy winter evenings dark at 5
christmas when we were kids sears catalog
old fashioned christmas memories
unwritten family christmas rules
simple christmas without the pressure
saving and ironing christmas wrapping paper
thanksgiving boomers vs millennials
holiday stress boundaries
halloween jokes for kids
christmas songs from the 1940s history

# Older women living alone (Dec #1, #13, #40)
living alone after 80
elderly mother living alone loneliness
widow living alone quotes
call an older neighbor this week
what people in their 80s wish they did differently

# Farm kids & grandpa's ways (Dec #3, #15, #21, #36)
growing up on a farm memories
farm kid chores at 12
grandpa's rules on the farm
grandpa's old fashioned fixes
grandma's homemaking skills bread and canning
things farm parents said it will only take a few minutes

# Marriage that lasts (Dec #18, #23, #29, #44)
couples daily check in questions
boomer parents love language
how cooked is your husband chart
conversations to have before marriage
marriage friendship long lasting love
the hard years of marriage nobody talks about
families falling out over small things

# Local customs for American travelers (Dec #10, #12, #19, #22, #56)
germany customs for american tourists
ireland pub etiquette for visitors
england travel etiquette tips
mexico travel customs to know
spain dinner time customs
scotland customs for american visitors
tracing scottish ancestry trip
greece travel customs and etiquette
brazil customs for american travelers
italy travel etiquette for americans

# Classic TV & movie nostalgia (Dec 23: Clint Eastwood 716k views)
clint eastwood westerns nostalgia
old westerns we watched with dad
drive in movie memories
classic tv shows of the 60s and 70s

# Grief & losing parents (Dec 20: grandmother who feels like an orphan 471k, Dec 14 losing dad)
losing your mother as an adult
feeling like an orphan after losing parents
grief hits in the grocery store
losing your father quotes

# Retirement & life after 60 (Dec 16: alarm clock stops ringing 555k, Dec 19 closet)
adjusting to retirement emotions
first year of retirement what nobody tells you
letting go of clothes that no longer fit
funny signs your mother does not work here

# Narcissists & manipulative people
narcissist traits
signs of a narcissist
covert narcissist signs
narcissistic mother
narcissistic husband
narcissist vs difficult person
gaslighting phrases
signs of manipulation
how to deal with a narcissist
grey rock method
healing after narcissistic abuse
setting boundaries with toxic people

# Crochet humor (funny quotes, memes, T-shirt designs)
funny crochet quotes
crochet humor
crochet memes funny
funny crochet shirt
crochet t shirt design
yarn addict quotes funny
funny yarn quotes
crochet sayings funny
crocheting puns
yarn stash humor
crochet addiction funny
funny knitting and crochet quotes
crochet mug quotes
crocheter gift funny
i'd rather be crocheting
crochet sarcasm
`;

/** Fingerprints of earlier default lists: a saved box still equal to one gets the current default. */
const OLD_DEFAULTS = [924638193, 282348170, 140040681, -1062275818, -1298931747];

/** Same text, ignoring blank lines and spaces at line ends. */
function fingerprint(text: string): number {
  let h = 0;
  const t = text.split("\n").map((l) => l.trim()).filter(Boolean).join("\n");
  for (const c of t) h = (h * 31 + c.charCodeAt(0)) | 0;
  return h;
}

/** The saved keyword box, upgraded to the current default if it was never edited. */
export function currentText(saved: string | undefined): string {
  return saved === undefined || OLD_DEFAULTS.includes(fingerprint(saved)) ? DEFAULT_PIN_TEXT : saved;
}

/** Keywords with the group they sit under. Commas also split keywords. */
export function parseText(text: string): { query: string; group: string }[] {
  const out: { query: string; group: string }[] = [];
  const seen = new Set<string>();
  let group = "";
  for (const line of text.split("\n")) {
    const t = line.trim();
    if (!t) continue;
    if (t.startsWith("#")) {
      group = t.replace(/^#+\s*/, "").replace(/\s*\(.*$/, "");
      continue;
    }
    for (const part of t.split(",")) {
      const q = part.trim().toLowerCase();
      if (q && !seen.has(q)) {
        seen.add(q);
        out.push({ query: q, group });
      }
    }
  }
  return out;
}

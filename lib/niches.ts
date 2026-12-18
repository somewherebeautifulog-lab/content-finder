/** Viral radar niches (no server code: the radar screen imports this too). */
export const MY_NICHE = "My page";

/**
 * Pages by niche, picked from Content Radar exports (Dec 18, 2026): active (posted in the last 4 days,
 * several viral posts that week) and shared (a median of 8+ shares a post). Best first.
 */
export const NICHE_PAGES: Record<string, [string, string][]> = {
  Animals: [
    ["61800120478", "Cincinnati Zoo & Botanical Garden"],
    ["124481484076934", "Rainbow Bridge Society"],
    ["268612969914432", "NYC Second Chance Rescue"],
    ["113409575130267", "I Love Bees"],
    ["32799215298", "Animals Australia"],
    ["6041057841", "Humane World for Animals"],
    ["245094455536925", "FOUR PAWS"],
    ["222023457598", "Animal Welfare League"],
  ],
  Cats: [
    ["1468680716751553", "Cat Lovers Community"],
    ["96463809522", "Simon's Cat"],
    ["108470941864005", "Love Your Cat"],
    ["439386492768813", "iHeartCats.com"],
    ["384381901588038", "Pusheen"],
    ["108125965572493", "Cats Planet"],
    ["473583615830592", "My Cat My Therapy"],
    ["1663542003899749", "Kitten Lady"],
    ["994713583879307", "The Best Cat Page"],
    ["1850851181808210", "Captain Meow"],
  ],
  "Health & Wellness": [
    ["131929868907", "Collective Evolution"],
    ["766070080145328", "Healing Energy Tools"],
    ["135796882846", "Dr. Eric Berg"],
    ["343726212168706", "Healthy Harbor"],
    ["1593454974299234", "Best Folk Medicine"],
    ["105052064810527", "Natural Healing World"],
    ["102515706511", "David Wolfe"],
    ["251131238330504", "Healthy Living with Anya Vien"],
    ["874046969395901", "Kari Bundy - Health Activist"],
    ["259961624025066", "Partha Nandi, MD"],
    ["139862856849706", "Your Health's Care"],
    ["223193681081549", "Doctor ASKY"],
  ],
  Nostalgia: [
    ["956964831022767", "80's Memory Lane"],
    ["103982411015535", "1980s Memory Lane"],
    ["112733527026880", "Rerun The 80s"],
    ["105347977681528", "The Ultimate 90s Page"],
    ["410975138994405", "Do you remember the 60s,70s & 80s"],
    ["105853844447190", "Only 90's Kids Know"],
    ["100935955863231", "RetroBlonde075"],
    ["722544034512126", "Growing Up In The 70s and 80s"],
    ["621827014340809", "80s Music Fan"],
  ],
  Parenting: [
    ["111197681922555", "Motherhood Blossoms"],
    ["102372299557379", "Inside Parenting"],
    ["109192898439744", "Momtravelsandhacks"],
    ["1702409253387203", "Pregnancy Guide"],
    ["337458096994603", "Mommy's World"],
    ["108054067334746", "Pregnancy & Parenting"],
    ["1582731938717193", "Toddler Memes"],
    ["609547192432468", "Whitney Fleming Writes"],
    ["113737648434494", "Mom Friends Network"],
    ["533304343356382", "The Real Deal of Parenting"],
  ],
};

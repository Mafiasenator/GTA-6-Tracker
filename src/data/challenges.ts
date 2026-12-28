/*
 * src/data/challenges.ts — All 80 in-game Challenges (8 categories × 10).
 * Names/requirements are factual game data; summaries are original one-liners
 * written for this tracker (no guide prose or images copied).
 * Any 50 unlocks the "One Last Thing" trophy; any 70 counts for 100%.
 */
export type ChallengeCategory =
  | 'Combat' | 'Criminal' | 'Exploration' | 'Fitness'
  | 'Shopping' | 'Sports' | 'Survival' | 'Vehicle';

export interface ChallengeEntry {
  id: string;
  category: ChallengeCategory;
  name: string;
  requirement: string;
}

export const CHALLENGE_CATEGORIES: ChallengeCategory[] = [
  'Combat', 'Criminal', 'Exploration', 'Fitness', 'Shopping', 'Sports', 'Survival', 'Vehicle',
];

export const CHALLENGE_TROPHY_TARGET = 50;
export const CHALLENGE_100_TARGET = 70;

const c = (category: ChallengeCategory, name: string, requirement: string): ChallengeEntry => ({
  id: `challenge-${category.toLowerCase()}-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`,
  category,
  name,
  requirement,
});

export const CHALLENGES: ChallengeEntry[] = [
  // Combat
  c('Combat', 'Speed Kills', 'Kill 3 enemies within 30 seconds.'),
  c('Combat', 'Melee Combat', 'Defeat 5 enemies in a row with melee weapons, without dying.'),
  c('Combat', 'Explosive Combat', 'Kill or injure 3 enemies with one explosive.'),
  c('Combat', 'Headshots', 'Land 4 headshot kills in a single Combat Focus use.'),
  c('Combat', 'Drive-Bys', 'Drive-by kill 5 enemies in under a minute without leaving the vehicle.'),
  c('Combat', 'Stealth Sniping', 'Kill 7 unalerted enemies with a scoped sniper, without dying or being arrested.'),
  c('Combat', 'Incendiary', 'Kill or injure 5 enemies with fire damage within 15 seconds.'),
  c('Combat', 'Revolver Headshots', 'Get 6 revolver headshot kills without reloading or switching weapons.'),
  c('Combat', 'Long-Range Sniping', 'Kill 3 enemies in under 10 seconds with a scoped sniper from 91.5 m+.'),
  c('Combat', 'High Explosive', 'Kill or injure 8 enemies with explosives in under 20 seconds, taking no damage.'),
  // Criminal
  c('Criminal', 'Mugging', 'Rob 5 pedestrians.'),
  c('Criminal', 'Stick Ups', 'Rob 3 stores in one day, without dying or being arrested.'),
  c('Criminal', 'Carjacking', 'Carjack 3 vehicles and deliver them to a Pay ’n’ Spray in one day.'),
  c('Criminal', 'Mugging Spree', 'Steal $500 cash from pedestrians in one day, without dying or being arrested.'),
  c('Criminal', 'Cop Car Theft', 'Keep a wanted level for 5 minutes in a stolen law-enforcement vehicle.'),
  c('Criminal', 'Cop Weapon Theft', 'Take a weapon from the trunk of 5 different law-enforcement vehicles.'),
  c('Criminal', 'Stick Up Spree', 'Rob 2 stores in each of the 5 counties within 20 minutes.'),
  c('Criminal', 'Cop Tow', 'Tow an occupied law-enforcement vehicle for 1 mile without stopping.'),
  c('Criminal', 'Carjacking Spree', 'Respray/register stolen vehicles from 10 different makers within 30 minutes.'),
  c('Criminal', 'Carjacking Pro', 'Earn $100,000 selling stolen vehicles in one day.'),
  // Exploration
  c('Exploration', 'WAiNK Locations', 'Scan any 4 landmarks, curiosities or sculptures with WAiNK.'),
  c('Exploration', 'Skyscrapers', 'Reach the top of the 5 tallest skyscrapers in Vice-Dale County.'),
  c('Exploration', 'Collectible Cards', 'Find 3 collectible cards in each of the 5 counties.'),
  c('Exploration', 'Encyclopedia', 'Discover 100 animals, vehicles and weapons combined.'),
  c('Exploration', 'Underwater Discoveries', 'Explore any 25 unusual sights on the ocean floor.'),
  c('Exploration', 'Rail Tour', 'Ride a train 1 mile in each of the 5 counties in one day, no skipping.'),
  c('Exploration', 'Underwater Treasures', 'Find 85 underwater treasures.'),
  c('Exploration', 'Black Hole Wrecks', 'Find all 11 black hole wrecks.'),
  c('Exploration', 'Road Trip', 'Drive through every city and town in one day, leaving the vehicle only to refuel.'),
  c('Exploration', 'Helipad Flyovers', 'Fly within 30.5 m of all 41 Vice City/Vice Beach helipads in under 10 minutes.'),
  // Fitness
  c('Fitness', 'Gym Member', 'Join any gym.'),
  c('Fitness', 'Foot Travel', 'Travel 8 km on foot in one day.'),
  c('Fitness', 'Pro Cyclist', 'Cycle 24 km in one day.'),
  c('Fitness', 'Pro Swimmer', 'Swim 4.9 km in one day.'),
  c('Fitness', 'Balanced Workout', 'Finish a workout on every type of gym equipment in one day.'),
  c('Fitness', 'Strength Regime', 'Hold Strength Level 4 with both Jason and Lucia for 5 straight days.'),
  c('Fitness', 'Cardio Regime', 'Hold Cardio Level 4 with both Jason and Lucia for 5 straight days.'),
  c('Fitness', 'Waning Sands Run', 'Run from The Tip pier gate to Waning Sands in under 13 minutes, no damage.'),
  c('Fitness', 'Tequesta Swim', 'Swim from Tequesta Retreat to Starfish Island in under 15 minutes.'),
  c('Fitness', 'Southwind Cycle', 'Cycle Grayson’s Williams Guest House to Southwind’s Chicky’s Tiki Bar in under 22 minutes without falling off.'),
  // Shopping
  c('Shopping', 'Vehicle Modder', 'Make 5 modifications at a mod shop.'),
  c('Shopping', 'Grocery Shopper', 'Spend over $250 at convenience/liquor stores in one day.'),
  c('Shopping', 'Well Armed', 'Buy 3 sidearms and 3 longarms from Ammu-Nation.'),
  c('Shopping', 'Well Groomed', 'Spend over $1,000 at barbershops, hairdressers or salons.'),
  c('Shopping', 'Stylishly Armed', 'Buy cosmetic upgrades for 5 sidearms and 5 longarms.'),
  c('Shopping', 'Well Dressed', 'Spend over $5,000 on clothing.'),
  c('Shopping', 'Custom Ride', 'Spend over $20,000 in a single mod-shop visit.'),
  c('Shopping', 'Heavily Armed', 'Spend over $50,000 at Ammu-Nation in total.'),
  c('Shopping', 'Serious Modder', 'Spend over $125,000 at mod shops in total.'),
  c('Shopping', 'Nest Egg', 'Hold $1,500,000 in your BuckMe checking account at once.'),
  // Sports
  c('Sports', 'Basketball Rookie', 'Score at 3 different hoops in one day.'),
  c('Sports', 'Golf Rookie', 'Play 18 holes at King Gator or Frontier Adventure Golf in under 30 minutes, 3 under par or better.'),
  c('Sports', 'Basketball Streak', 'Make 10 basketball shots in a row in under 2 minutes.'),
  c('Sports', 'Pool Streak', 'Win pool at 3 different locations in one day without losing or quitting.'),
  c('Sports', 'Basketball Tour', 'Score a basket in every county.'),
  c('Sports', 'Golf Pro', 'Play 18 holes at both King Gator and Frontier Adventure Golf in one day, par or better.'),
  c('Sports', 'Triple Bank', 'Bank the cue ball off 3 rails, then pot a ball.'),
  c('Sports', 'Basketball Pro', 'Score at all 100 hoops in Leonida.'),
  c('Sports', '8-Ball Break', 'Win a pool game by sinking the 8-ball on the break.'),
  c('Sports', 'Double Hole In One', 'Get back-to-back holes-in-one in one minigolf game.'),
  // Survival
  c('Survival', 'Alligator Kills', 'Kill 3 wild alligators.'),
  c('Survival', 'Big Fish', 'Catch a fish weighing 20 lb or more.'),
  c('Survival', 'Marksman', 'Earn a medal at both shooting ranges in one day.'),
  c('Survival', 'Catch of the Day', 'Catch 3 fish with each lure type in one day.'),
  c('Survival', 'Zoologist', 'Study 20 different animal species.'),
  c('Survival', 'Angler', 'Catch 4 different fish species in under 6 minutes.'),
  c('Survival', 'Pro Marksman', 'Gold-medal 3 Master shooting-range events in a row without failing or quitting.'),
  c('Survival', 'Hunting Spree', 'Kill a boar, a rattlesnake and a panther within 15 minutes, taking no damage.'),
  c('Survival', 'Pro Angler', 'Catch every species of fish.'),
  c('Survival', 'Legendary Hunter', 'Kill all 8 unique animals.'),
  // Vehicle
  c('Vehicle', 'Vehicle Discovery', 'Examine or discover 6 different vehicles.'),
  c('Vehicle', 'Wheelie', 'Hold a wheelie for 0.4 km.'),
  c('Vehicle', 'Winning Streak', 'Win a race each in a muscle car, a sports car and a supercar.'),
  c('Vehicle', 'Throttled', 'Stay over 161 kph for 3.2 km in a motor vehicle.'),
  c('Vehicle', 'Drawbridge Jump', 'Jump 31 m+ over a drawbridge 3 times without leaving the vehicle.'),
  c('Vehicle', 'Top Speed', 'Hit 282 kph in a car, truck or motorcycle.'),
  c('Vehicle', 'Train Landing', 'Land a plane on a moving train without destroying it.'),
  c('Vehicle', 'Oceanarium Jump', 'Parachute from 0.8 km+ into an Oceanarium orca/dolphin tank and survive.'),
  c('Vehicle', 'Rally Winner', 'Win back-to-back races at Thrillbilly Mud Club, Gellhorn Raceway and Boone Speedway in one day.'),
  c('Vehicle', 'Train Jump', 'Jump a motorcycle 23 m+ onto a moving train twice within 20 minutes.'),
];

export const CHALLENGE_MAP: Record<string, ChallengeEntry> = Object.fromEntries(
  CHALLENGES.map((ch) => [ch.id, ch]),
);

export interface ChallengeProgress {
  done: number;
  total: number;
  trophyDone: boolean;
  hundredDone: boolean;
  toTrophy: number;
  toHundred: number;
  perCategory: Record<ChallengeCategory, { done: number; total: number }>;
}

/** Effective count honours a manually raised counter as well as individual ticks. */
export function challengeProgress(subChecked: string[] = [], manualCurrent = 0): ChallengeProgress {
  const valid = new Set(subChecked.filter((id) => id in CHALLENGE_MAP));
  const done = Math.min(CHALLENGES.length, Math.max(valid.size, Math.max(0, Math.floor(manualCurrent) || 0)));
  const perCategory = Object.fromEntries(
    CHALLENGE_CATEGORIES.map((cat) => {
      const inCat = CHALLENGES.filter((ch) => ch.category === cat);
      return [cat, { done: inCat.filter((ch) => valid.has(ch.id)).length, total: inCat.length }];
    }),
  ) as ChallengeProgress['perCategory'];
  return {
    done,
    total: CHALLENGES.length,
    trophyDone: done >= CHALLENGE_TROPHY_TARGET,
    hundredDone: done >= CHALLENGE_100_TARGET,
    toTrophy: Math.max(0, CHALLENGE_TROPHY_TARGET - done),
    toHundred: Math.max(0, CHALLENGE_100_TARGET - done),
    perCategory,
  };
}

export function filterChallenges(
  query: string,
  category: ChallengeCategory | 'All',
  subChecked: string[] = [],
  hideDone = false,
): ChallengeEntry[] {
  const q = query.trim().toLowerCase();
  const checked = new Set(subChecked);
  return CHALLENGES.filter((ch) => {
    if (category !== 'All' && ch.category !== category) return false;
    if (hideDone && checked.has(ch.id)) return false;
    if (q && !`${ch.name} ${ch.category} ${ch.requirement}`.toLowerCase().includes(q)) return false;
    return true;
  });
}

export function nextUntickedChallenges(subChecked: string[] = [], count = 3): ChallengeEntry[] {
  const checked = new Set(subChecked);
  return CHALLENGES.filter((ch) => !checked.has(ch.id)).slice(0, Math.max(0, count));
}

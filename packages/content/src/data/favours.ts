import { SECRET_SOCIETIES } from "./secret-societies.js";
import { SERVICE_GROUPS } from "./service-groups.js";

/**
 * Favour menus (pp. 84–103): what a Troubleshooter might ask of their service group or secret
 * society, and roughly what it costs in Moxie (1–5). The book gives a few typical favours per
 * group; per D18 these menus are our own. The GM names the actual price, and may change or
 * refuse any favour (p84). AI draft: rewrite before public release.
 */
export const FAVOURS_DRAFT = "ai" as const;

export interface FavourOption {
  readonly cost: 1 | 2 | 3 | 4 | 5;
  readonly text: string;
}

const m = (...rows: [FavourOption["cost"], string][]): readonly FavourOption[] => rows.map(([cost, text]) => ({ cost, text }));

/** Keyed by service group or secret society id. */
export const FAVOUR_MENUS: Readonly<Record<string, readonly FavourOption[]>> = {
  // --- service groups ---------------------------------------------------------------------------------
  armedForces: m(
    [1, "A box of spare ammunition or power packs, no questions asked."],
    [1, "Directions to the nearest armoury that is actually stocked."],
    [2, "A squad salutes you loudly in public, making you look important."],
    [2, "Borrow a set of military armour for one shift."],
    [3, "A training exercise that happens to block a corridor of your choosing."],
    [3, "A sergeant vouches for you in front of a suspicious officer."],
    [4, "A heavy weapon on loan, signed out to somebody else."],
    [5, "A warbot assigned to \"escort\" you for an hour. It answers to you. Mostly."],
  ),
  cpu: m(
    [1, "A form that is already filled in and stamped."],
    [1, "Find out who filed a complaint about you."],
    [2, "Lose one piece of paperwork for a day or two."],
    [2, "A clerk processes your request out of turn."],
    [3, "An audit of another clone's department, starting now."],
    [3, "A temporary permit for something that normally needs three."],
    [4, "A citizen's record quietly amended in your favour."],
    [5, "A management consultant reorganises your enemy's entire team."],
  ),
  hpdmc: m(
    [1, "A news story about you that is mostly flattering."],
    [1, "A better bunk for the night."],
    [2, "A loyalty poster with your face on it, posted somewhere useful."],
    [2, "Calm-down pills for a whole team, legally."],
    [3, "A vidshow crew turns up and films whatever you point at."],
    [3, "A residence reassignment for a clone you dislike."],
    [4, "A crowd of cheering citizens on demand."],
    [5, "Air time: your message, on every screen in the subsector."],
  ),
  intSec: m(
    [1, "A glance at a citizen's file (the short version)."],
    [1, "A camera in one room looks the other way for five minutes."],
    [2, "A patrol is told you are on official business."],
    [2, "A pair of restraints and a detention slip."],
    [3, "A suspect picked up for questioning."],
    [3, "Your name moved to the bottom of a watch list."],
    [4, "One piece of evidence goes missing from a locker."],
    [5, "A full team of agents raids the location of your choice."],
  ),
  plc: m(
    [1, "A standard item from stores, today instead of next weekcycle."],
    [1, "Snacks that are not past their date."],
    [2, "A requisition upgraded by one clearance."],
    [2, "A delivery of anything ordinary, delivered anywhere."],
    [3, "Rare stock held back for you."],
    [3, "Someone else's order goes astray and arrives with you."],
    [4, "A vendor closes their stall so you can search it."],
    [5, "A supply chain stops cold, for a sector, for a shift."],
  ),
  powerServices: m(
    [1, "Lights on (or off) in one room."],
    [1, "A charged battery pack."],
    [2, "Power cut to one door's lock."],
    [2, "A spare generator, if you can carry it."],
    [3, "A rolling blackout that passes through a chosen corridor."],
    [3, "A bot's charging dock switched off."],
    [4, "Power to a whole wing cut for ten minutes."],
    [5, "A reactor test scheduled right next to your rival's office."],
  ),
  rnd: m(
    [1, "A gadget that might do what it says."],
    [1, "A quick analysis of an unknown substance."],
    [2, "Test equipment on loan, with a waiver."],
    [2, "An expert opinion that sounds very convincing."],
    [3, "A prototype weapon nobody has quite finished."],
    [3, "A lab to hide in, between experiments."],
    [4, "An experimental treatment that fixes one wound (side effects likely)."],
    [5, "A full R&D team wants to test their newest device on your mission."],
  ),
  techServices: m(
    [1, "A door that sticks unstuck."],
    [1, "A bot's maintenance log."],
    [2, "A transtube car held at the platform for you."],
    [2, "A repair done now instead of eventually."],
    [3, "A bot reprogrammed with one new instruction."],
    [3, "Maintenance access to the ducts, with a map."],
    [4, "A whole autocar, with a driver who asks no questions."],
    [5, "Every lift in the subsector stops where you say."],
  ),
  // --- secret societies -------------------------------------------------------------------------------
  antimutant: m(
    [1, "A tip about who in the room might be a mutant."],
    [1, "A blood-test kit, of doubtful accuracy."],
    [2, "A nasty rumour about a suspected mutant, spread widely."],
    [2, "A mutant-detector gadget (it beeps at everyone)."],
    [3, "A member who'll swear they saw someone use a power."],
    [4, "A mutant's registration file, leaked to the right people."],
    [5, "A mob of concerned citizens with torches, figuratively."],
  ),
  communists: m(
    [1, "A copy of the forbidden texts, abridged."],
    [1, "A comrade who will share their rations."],
    [2, "A safe house for one night."],
    [2, "A work slowdown in one department."],
    [3, "A strike that empties a facility."],
    [4, "A rumour that someone else is the Commie."],
    [5, "A general walkout across the subsector."],
  ),
  corporeMetal: m(
    [1, "A bot that is friendlier to you than it should be."],
    [1, "Spare parts, salvaged from somewhere."],
    [2, "A bot's memory read out to you."],
    [2, "A bot persuaded to ignore one order."],
    [3, "A cyber-enhancement, of a sort, installed quickly."],
    [4, "A bot gone frankenstein, pointed at your problem."],
    [5, "Every bot in a room stops obeying citizens for a minute."],
  ),
  deathLeopard: m(
    [1, "Something to set on fire, and something to light it."],
    [1, "A party, starting now, nearby."],
    [2, "Graffiti on a wall of your choosing."],
    [2, "A noisy distraction somewhere else."],
    [3, "Explosives, homemade, mostly stable."],
    [4, "A riot (a small one)."],
    [5, "A spectacular stunt that everyone will talk about for weeks."],
  ),
  fcccp: m(
    [1, "A blessing that makes one citizen trust you."],
    [1, "A holy relic, likely a circuit board."],
    [2, "A priest who hears your confession and keeps it to themselves."],
    [2, "A congregation that will vouch for your loyalty."],
    [3, "A sermon against your rival."],
    [4, "A sanctuary where IntSec hesitates to go."],
    [5, "A pilgrimage of the faithful, wherever you need a crowd."],
  ),
  frankensteinDestroyers: m(
    [1, "A list of bots that have been acting strangely."],
    [1, "A tool for opening a bot's panel quickly."],
    [2, "A bot quietly switched off for an hour."],
    [2, "A bot's report of you, deleted."],
    [3, "An EMP grenade."],
    [4, "A bot destroyed in an \"accident\"."],
    [5, "A coordinated attack on every bot in a facility."],
  ),
  freeEnterprise: m(
    [1, "Something ordinary, without paperwork."],
    [1, "A useful contact, for a percentage."],
    [2, "An item one clearance above yours, for a price."],
    [2, "A fence for something you'd rather not hold."],
    [3, "Forged credits that will pass a quick check."],
    [4, "A fake identity good for a day."],
    [5, "Anything at all, if it exists somewhere in the sector."],
  ),
  haxxor: m(
    [1, "A message sent that looks like it came from someone else."],
    [1, "A camera feed, piped to your PDC."],
    [2, "Your Coretech location blurred for an hour."],
    [2, "A door's lock opened remotely."],
    [3, "A file changed in a database."],
    [4, "A Computer alert silenced, once."],
    [5, "A citizen's entire Coretech profile rewritten."],
  ),
  psion: m(
    [1, "A hint about what someone is really thinking (vague)."],
    [1, "A fellow mutant who covers for you."],
    [2, "Your mutant registration (if any) mysteriously misfiled."],
    [2, "A drug that sharpens your power for a scene."],
    [3, "A psion who uses their power on your behalf."],
    [4, "A mutant DNA test that comes back clean."],
    [5, "Several mutants and their powers, at your disposal for one task."],
  ),
  purge: m(
    [1, "A sabotage tip: where the weak point is."],
    [1, "A crude weapon nobody will trace."],
    [2, "A bomb threat called in somewhere."],
    [2, "Wiring diagrams for a target facility."],
    [3, "A real bomb (small, mostly)."],
    [4, "A cell of members who do something drastic."],
    [5, "A major act of sabotage that shuts down a facility."],
  ),
  romantics: m(
    [1, "An Old Reckoning artefact, possibly authentic."],
    [1, "Food from before the Whoops, possibly edible."],
    [2, "A piece of forbidden lore that answers one question."],
    [2, "A hidden room, full of junk and nostalgia."],
    [3, "A tour of a ruin nobody else knows about."],
    [4, "A working antique: a weapon, a book or a machine."],
    [5, "A map to the Outdoors, or what claims to be one."],
  ),
  sierraClub: m(
    [1, "Something green: a seed, a leaf or a pet bug."],
    [1, "Tips for surviving Outdoors."],
    [2, "A sneak path through the hydroponics farms."],
    [2, "A safe-to-eat plant (they say)."],
    [3, "A sympathetic airlock guard."],
    [4, "Outdoor gear and a guide to the nearest exit."],
    [5, "A route to the Outdoors and somebody waiting there."],
  ),
};

/** The menu for a character's group or society, given as stored (name), id or abbreviation. */
export function favourMenu(source: "serviceGroup" | "secretSociety", nameOrId: string | undefined): readonly FavourOption[] {
  if (nameOrId === undefined) return [];
  const list: readonly { id: string; name: string; abbreviation?: string }[] = source === "serviceGroup" ? SERVICE_GROUPS : SECRET_SOCIETIES;
  const found = list.find((x) => x.id === nameOrId || x.name === nameOrId || x.abbreviation === nameOrId);
  return found ? (FAVOUR_MENUS[found.id] ?? []) : [];
}

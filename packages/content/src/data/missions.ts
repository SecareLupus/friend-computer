import type { Grammar, MissionPack } from "@friend-computer/core";

/**
 * Our own Perfect Edition mission grammar (D10, D18). Written fresh for this project; the
 * whole pack is an AI draft (`draft: "ai"`) that needs a human rewrite before any public
 * release. Places use `{place_<roomTypeId>}` so missions point at rooms in the sector;
 * `{@overdog_name}` (a higher-clearance patron), `{@underdog_name}` (a lower-clearance
 * citizen) and `{@sector_name}` are inputs the engine draws.
 */

const rule = (...values: string[]) => values.map((value) => ({ value, weight: 1 }));

const grammar: Grammar = {
  mission_title: rule(
    "Operation {codename_a} {codename_b}",
    "Project {codename_b}",
    "Task {codename_a}-{number}",
    "Initiative {codename_b} {number}",
  ),
  codename_a: rule("Velvet", "Cheerful", "Prudent", "Radiant", "Steadfast", "Tidy", "Brisk", "Grateful", "Spotless", "Punctual", "Mandatory", "Wholesome"),
  codename_b: rule("Hammer", "Teapot", "Lantern", "Ladder", "Bucket", "Compass", "Sprocket", "Pillow", "Anvil", "Kettle", "Spatula", "Umbrella"),
  number: rule("7", "12", "19", "23", "41", "88", "101", "404"),

  alert: rule(
    "Every Troubleshooter's PDC chirps at once with a red-bordered summons and a countdown that is already behind schedule.",
    "A courier bot rolls into the team's dormitory at sleep-cycle midpoint and plays the summons at full volume until each Troubleshooter signs for it.",
    "The summons is printed on the back of everyone's breakfast ration wrapper. Most citizens have already eaten theirs.",
    "A vidscreen in {place} interrupts a game show to read each Troubleshooter's name aloud, then tells them to report to {place_briefingRoom}.",
    "The team is pulled out of a hygiene inspection by two Armed Forces guards who say only that they are expected, and late.",
    "A scrubot hands each Troubleshooter a damp note. The ink has run, but the words 'urgent' and 'briefing' survive.",
  ),
  issuer: rule(
    "{@overdog_name}, of {group_name}",
    "A committee of three from {group_name}, chaired by {@overdog_name}",
    "{group_name}, on behalf of a project nobody may name",
    "{@overdog_name}, who insists this is a personal favour to The Computer",
  ),
  group_name: rule("Armed Forces", "CPU", "HPD&MC", "Internal Security", "PLC", "Power Services", "R&D", "Technical Services"),

  briefing: rule(
    "The briefing officer reads from a script, stops to check the clearance of every word, and skips about half of it. What is left is short and confident.",
    "The briefing is a pre-recorded vid of {@overdog_name}. It plays, rewinds, and plays again, each time with a slightly different ending.",
    "The briefing officer is clearly expecting a different team and keeps referring to a mission plan that does not match the one on the screen.",
    "A briefing bot delivers the mission, then asks each Troubleshooter to rate its performance from one to five. Ratings below five are logged.",
    "The briefing takes place standing up, in a queue, while another team is debriefed loudly at the far end of the room.",
    "The briefing officer hands over a folder, leaves to fetch the rest of it, and does not come back.",
  ),
  mission: rule(
    "Escort {@underdog_name} from {place} to {place_intsecStation}. They must arrive unharmed, on time and willing.",
    "Recover a sealed crate that went missing between {place_supplyDepot} and {place_foodVats}. Do not open it. Do not let anyone see you not opening it.",
    "Find out why output at {place_foodVats} has dropped. Bring back a cause, a culprit, and a recommendation.",
    "Test the new R&D device in real conditions at {place_recreationCentre}, and bring back a full report and the device, in that order of importance.",
    "Locate {@underdog_name}, who has missed three mandatory meetings, and return them to {place_reeducationCentre} for a brief chat.",
    "Accompany an HPD&MC film crew through {place_mall} while they shoot a cheerful public information vid. Be cheerful on camera.",
    "Restore power to {place_cloningFacility} before the next decanting cycle. Technical Services are busy.",
    "Investigate reports of an unlicensed gathering at {place_hygieneBlock} and break it up, or, if it is licensed, attend it.",
    "Deliver a sealed message to {@overdog_name} at {place_medicalBay}. The message is about the Troubleshooters.",
    "Clear a blockage in the air ducts above {place_messHall}. The blockage has been heard to cough.",
    "Hold {place_transtubeStation} for one shift against an unspecified threat that intelligence describes as 'imminent and possibly small'.",
    "Audit the inventory of {place_equipmentIssue} and report every discrepancy. Some of the discrepancies are armed.",
  ),
  outfitting: rule(
    "Standard issue, signed for in triplicate. The clerk at {place_equipmentIssue} insists the forms are filled in with the team's own blood type.",
    "Equipment is waiting in lockers keyed to each Troubleshooter's clone number. One locker has the wrong clone number.",
    "PLC has run short of almost everything and issues substitutes: anything missing can be replaced by a voucher for it.",
    "Outfitting is self-service. The vending machines accept only exact plasticredit and occasionally dispense the wrong clearance.",
  ),
  rnd_item: rule(
    "A helmet that translates bot speech into human speech, mostly accurately, with opinions.",
    "A grenade that releases a cloud of calming fragrance. Effective radius: unknown. Effect on the thrower: also unknown.",
    "Boots that magnetise on command. The command is a loud cough.",
    "A pocket shield generator that blocks one shot. It decides which shot.",
    "A pair of glasses that highlight traitors in red. Every Troubleshooter's teammates appear slightly pink.",
    "A self-heating ration pack that reaches serving temperature in ten seconds and keeps going.",
    "A truth spray. Anyone sprayed must answer the next question honestly, then sneeze for an hour.",
  ),
  complication: rule(
    "{@underdog_name} is not where the briefing said, and the place they are has a deadzone the team will find tempting.",
    "Another Troubleshooter team has the same mission with different instructions.",
    "A scheduled loyalty parade fills the main concourse for the whole of the mission.",
    "The route runs through {place_constructionZone}, where the floor plans changed this morning.",
    "An IntSec agent is following the team and is very bad at hiding it, which makes it worse.",
    "The R&D device was issued with someone else's settings and responds to someone else's voice.",
    "{@overdog_name} calls mid-mission to change the objective, then calls again to deny calling.",
    "The air ducts are the fastest way through, and the only way into {place_societyMeetingRoom}.",
    "A power cut drops {place} into darkness at the worst moment; the emergency lights are rationed.",
    "A bot has been told the team are traitors and has been told to be polite about it.",
  ),
  twist: rule(
    "The person the team was sent to deal with is working for {@overdog_name}, who sent the team.",
    "The crate, the message or the device was the real objective all along; the stated mission was a test of whether they would notice.",
    "{@underdog_name} has a better clearance than they look, and friends.",
    "The mission was cancelled before it began; nobody told the team, but everyone else knows.",
    "Whatever goes wrong, a secret society takes credit for it publicly.",
  ),
  debriefing: rule(
    "Debriefing is in {place_briefingRoom}, by the same officer, who remembers what they were promised.",
    "Each Troubleshooter is debriefed alone and told the others have already given their accounts.",
    "The debriefing is broadcast live as a game show; the audience votes on who was most loyal.",
    "There is no debriefing officer, only a form with one question: 'Whose fault was it?'",
  ),

  // Secret objectives: society first, then service group, then anything.
  society_antimutant: rule(
    "Get a teammate's mutant power recorded on camera, so that it can be reported properly.",
    "Make sure no registered mutant comes out of this mission looking good.",
    "Collect a sample from any mutant you meet. Keep the sample.",
  ),
  society_communists: rule(
    "Give away something of the team's to a lower-clearance citizen, publicly.",
    "Get at least one bot to stop work for the rest of the shift.",
    "Persuade a teammate to share their equipment, and record them agreeing.",
  ),
  society_corporeMetal: rule(
    "Make sure a bot gets the credit for something a human did.",
    "Bring back a working bot brain, any model, intact.",
    "Stop any bot being scrapped or reprogrammed during the mission.",
  ),
  society_deathLeopard: rule(
    "Set off something loud in {place} and be seen enjoying it.",
    "Get the mission's R&D device to do something it was not designed to do, spectacularly.",
    "Start a party somewhere a party is not allowed.",
  ),
  society_fcccp: rule(
    "Leave a blessing (a short scrap of code) inside a terminal in {place}.",
    "Get someone to thank The Computer sincerely, out loud, in a deadzone.",
    "Recover a hymn printout believed lost in {place_recordsArchive}.",
  ),
  society_frankensteinDestroyers: rule(
    "Make sure at least one bot does not finish the mission in working order.",
    "Get a bot blamed for something, on the record.",
    "Sabotage the R&D device so it never gets past testing.",
  ),
  society_freeEnterprise: rule(
    "Come back with something worth more than you took out, and sell it before debriefing.",
    "Collect a debt from {@underdog_name}: twenty plasticredits or something worth twenty.",
    "Get a teammate to owe you a favour, in writing.",
  ),
  society_haxxor: rule(
    "Copy a file from any terminal you can reach. The file name is unimportant.",
    "Change one line in a record at {place_recordsArchive}. Make it a funny line.",
    "Get a bot to recognise you as its supervisor.",
  ),
  society_psion: rule(
    "Find another mutant on the mission and recruit them, or make sure they owe you.",
    "Use your mutant power in front of a witness who will not report it.",
    "Make sure no mutant is registered during the mission.",
  ),
  society_purge: rule(
    "Make sure the mission's main objective fails, and that someone loyal takes the blame.",
    "Leave something unpleasant behind in {place_intsecStation}.",
    "Get hold of a weapon above your clearance and keep it.",
  ),
  society_romantics: rule(
    "Bring back an Old Reckoning object of any kind. Tell nobody what it is for.",
    "Get a teammate to say something sincerely nice to someone. It counts if they mean it.",
    "Find a book. A real one.",
  ),
  society_sierraClub: rule(
    "Bring back something alive that is not a citizen.",
    "Find the outdoors airlock in this sector and learn the code.",
    "Make sure {place_hydroponics} is still growing at the end of the mission.",
  ),
  group_armedForces: rule("Make sure the team's weapons are fired, and report every shot.", "Get a teammate to salute {@overdog_name}."),
  group_cpu: rule("Make sure every form on this mission is filed, signed and late.", "Get a citizen's clearance recorded wrongly, in your favour."),
  group_hpdmc: rule("Make the mission look good on camera, whatever happens.", "Get a slogan of your own into a public announcement."),
  group_intSec: rule("Report one teammate for treason, with evidence.", "Learn which secret society {@underdog_name} belongs to."),
  group_plc: rule("Bring every piece of issued equipment back, or a voucher for it.", "Sell the team something they already own."),
  group_powerServices: rule("Find out who has been drawing extra power in {place}.", "Make sure the lights stay on in {place_cloningFacility}."),
  group_rnd: rule("Bring back the R&D device and a full account of what it did to whom.", "Test the device on a teammate, with their consent if possible."),
  group_techServices: rule("Fix something on the way, whether or not it was broken.", "Get a bot's maintenance record signed off, by anyone."),
  // Public objectives: the team's, from the briefing officer and from The Computer.
  team_objective: rule(
    "Bring back a written statement from {@underdog_name}, signed and witnessed.",
    "Complete the mission without filing a single damage report.",
    "Return every piece of issued equipment, in working order, by the end of the shift.",
    "Recruit one volunteer from {place_volunteerCentre} to help, and keep them alive.",
    "Keep the R&D test item switched on for the whole mission.",
    "Make sure {@overdog_name} is publicly thanked during the mission.",
    "Do not enter {place_messHall}. There is a reason.",
    "Report to {place_intsecStation} at the halfway point to confirm the team's loyalty.",
  ),
  computer_directive: rule(
    "The Computer requires a cheerful status report every hour, from a different Troubleshooter each time.",
    "The Computer reminds the team that happiness is mandatory throughout the mission.",
    "The Computer would like the team to identify one traitor before returning. Any traitor will do.",
    "The Computer asks the team to test the new vending machines in {place_mall} and rate them.",
    "The Computer requests that nobody uses the air ducts. It has its reasons.",
    "The Computer requires that the team stay in sight of a camera at all times, except when it would be inconvenient for the camera.",
  ),
  // Public objectives for one Troubleshooter: their Mandatory Bonus Duty, and the briefing officer's personal orders.
  duty_teamLeader: rule("Get the team to agree on a plan, in writing, before anyone acts.", "Make sure every decision has a name next to it. Not yours."),
  duty_equipmentOfficer: rule("Account for every item issued; anything lost comes out of your XP.", "Get the R&D test item back to {place_equipmentIssue} intact."),
  duty_happinessOfficer: rule("Keep the team's morale visibly high. Log any frowns.", "Lead the team in a song at the start of every new task."),
  duty_hygieneOfficer: rule("Make sure the team passes a hygiene inspection at {place_hygieneBlock} before debriefing.", "Log every spill, stain and smell the team causes."),
  duty_loyaltyOfficer: rule("File a loyalty report on each teammate at the end of the mission.", "Record any treasonous remark, by anyone, word for word."),
  duty_mediaOfficer: rule("Get footage of the team succeeding at something, anything.", "Make sure the HPD&MC crew at {place_vidshowStudio} gets a statement."),
  personal_orders: rule(
    "Carry the briefing folder and keep it dry.",
    "Escort {@underdog_name} personally if the team finds them.",
    "Keep the official mission log: times, places, names.",
    "Be the team's point of contact with {@overdog_name}; take every call.",
    "Make sure nobody on the team goes near {place_powerSubstation}.",
    "Collect a receipt for everything the team uses, eats or breaks.",
  ),
  // Secret objectives keyed to what a Troubleshooter shouldn't have or know.
  power_objective: rule(
    "Use your {my_power} at least once where it matters, without anyone seeing the cause.",
    "Someone on this mission suspects your {my_power}. Find out who and change their mind.",
    "Find out whether {@underdog_name} is a mutant too; you have a feeling.",
  ),
  gear_objective: rule(
    "Get rid of your {my_gear} before anyone searches the team. Do not simply drop it.",
    "Use your {my_gear} during the mission and make sure someone else gets the blame.",
    "Sell your {my_gear} to someone during the mission, at a profit.",
  ),
  // Bait notes, sent privately at the briefing; following one leads to a secret objective.
  hook_society: rule(
    "A folded note in your ration tray: your contact will meet you in the air ducts above {place_foodVats}. Come alone. Bring nothing that beeps.",
    "Someone has scratched your society's sign on the wall of {place_hygieneBlock}, next to a time: halfway through the shift.",
    "A stranger bumps into you and whispers: 'Third booth at {place_confessionBooths}. Confess to nothing.'",
    "Your PDC shows a message that deletes itself as you read it: 'Vending machine, {place_mall}. Press the button that isn't there.'",
  ),
  hook_group: rule(
    "Your service group has left a sealed envelope for you at {place_supplyDepot}. Sign for it yourself.",
    "A colleague from your service group catches your eye at the briefing and taps their PDC twice. Check your messages when nobody is looking.",
    "There is a terminal in {place_recordsArchive} that will recognise your clone number. Your group needs you to log in.",
  ),
  hook_power: rule(
    "Near {place}, your power stirs on its own. Something there wants your attention.",
    "You dream, briefly and standing up, of {place_cloningFacility}. The dream had instructions you can't quite remember.",
    "Another mutant has noticed you. A note in your boot says so, and asks to meet in {place_hydroponics}.",
  ),
  hook_gear: rule(
    "Whoever sold you your {my_gear} wants a word. They'll be at {place_autocarGarage}.",
    "Your {my_gear} has started making a small noise. A note taped to it gives a place to take it: {place_botMaintenance}.",
    "Someone has been asking around about a {my_gear}. They left a message for its owner at {place_messHall}.",
  ),
  hook_personal: rule(
    "An old friend from your dormitory has left word: they need to see you before the mission ends.",
    "Your PDC buzzes with a reminder you don't remember setting. It points at {place}.",
    "A lost-property tag with your name on it is waiting at {place_supplyDepot}.",
  ),
  objective_any: rule(
    "Be the one who gets credit for whatever goes right.",
    "Make sure {@underdog_name} remembers you, kindly or otherwise.",
    "Come back with one more clone than a teammate.",
  ),
};

export const PERFECT_EDITION_MISSIONS: MissionPack = {
  id: "fc-perfect",
  name: "Friend Computer missions (Perfect Edition)",
  source: "Written for friend-computer. AI draft: rewrite before public release.",
  draft: "ai",
  grammar,
  sections: [
    { title: "Mission name", expr: "{mission_title}", audience: "players" },
    { title: "Mission Alert", expr: "{alert}", audience: "players" },
    { title: "Issued by", expr: "{issuer}", audience: "players" },
    { title: "Briefing", expr: "{briefing}", audience: "players" },
    { title: "Mission", expr: "{mission}", audience: "players" },
    { title: "Outfitting", expr: "{outfitting}", audience: "players" },
    { title: "R&D test item", expr: "{rnd_item}", audience: "players" },
    { title: "Complication", expr: "{$complication}", audience: "gm" },
    { title: "Complication", expr: "{$complication}", audience: "gm" },
    { title: "Twist", expr: "{twist}", audience: "gm" },
    { title: "Debriefing", expr: "{debriefing}", audience: "gm" },
  ],
  objectives: [
    { title: "Team objective", visibility: "public", scope: "team", rules: ["team_objective"] },
    { title: "The Computer's directive", visibility: "public", scope: "team", rules: ["computer_directive"], delivery: "later" },
    { title: "Mandatory Bonus Duty", visibility: "public", scope: "each", rules: ["duty_<duty>"], requires: ["duty"] },
    { title: "Orders", visibility: "public", scope: "each", rules: ["personal_orders"] },
    // Secret objectives are found during play, by following bait (D10).
    { title: "Secret society", visibility: "secret", scope: "each", rules: ["society_<society>"], requires: ["society"], delivery: "later", hook: "hook_society" },
    { title: "Service group orders", visibility: "secret", scope: "each", rules: ["group_<group>"], requires: ["group"], delivery: "later", hook: "hook_group" },
    { title: "Mutant power", visibility: "secret", scope: "each", rules: ["power_objective"], requires: ["power"], delivery: "later", hook: "hook_power" },
    { title: "Treasonous gear", visibility: "secret", scope: "each", rules: ["gear_objective"], requires: ["gear"], delivery: "later", hook: "hook_gear" },
    { title: "Personal", visibility: "secret", scope: "each", rules: ["objective_any"], delivery: "later", hook: "hook_personal" },
  ],
};

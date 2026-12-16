import type { EventPack, EventSpec, GrammarChoice, HallwayKind } from "@friend-computer/core";

/**
 * Random events (M2.5, D23). The book has no event table (p108: keep things moving; p114:
 * punish boredom), so every event here is ours (D18). AI draft: rewrite before public
 * release. Inputs: {here} (where it happens), {citizen} (a random clone name), {my_name}
 * (the Troubleshooter it is about), {objective} (delivery events only), {place_<room>}.
 */
export const EVENTS_DRAFT = "ai" as const;

const rule = (...values: string[]): GrammarChoice[] => values.map((value) => ({ value, weight: 1, ai: true }));

const ALL_HALLS: HallwayKind[] = ["narrow", "standard", "busy", "concourse"];
const WIDE: HallwayKind[] = ["busy", "concourse"];
const TIGHT: HallwayKind[] = ["narrow", "standard"];

type Spec = Omit<EventSpec, "id">;
const hall = (halls: HallwayKind[], s: Omit<Spec, "halls">): Spec => ({ ...s, halls });
const room = (rooms: string[], s: Omit<Spec, "rooms">): Spec => ({ ...s, rooms });

const specs: Record<string, Spec> = {
  // --- hallways --------------------------------------------------------------------------------------
  hallParade: hall(WIDE, {
    title: "Loyalty parade",
    kind: "obstacle",
    gm: "A loyalty parade fills {here}: a marching band, {bot_kind}s with banners, and an Orange marshal checking that everyone salutes. Crossing it is treason by obstruction; waiting takes ten minutes. Anyone who fails to salute convincingly is pulled out to march.",
    players: "Drums ahead. A loyalty parade is coming down {here}, and the marshal is watching who salutes.",
  }),
  hallQueue: hall(ALL_HALLS, {
    title: "The queue",
    kind: "obstacle",
    gm: "A queue of Infrareds stretches the length of {here}. Nobody knows what it is for, but leaving it is suspicious, and cutting through it starts an argument. At the front, eventually: a single vending machine dispensing {junk}.",
    players: "A queue runs the whole length of {here}. Everyone in it looks at you as if you might be cutting in.",
  }),
  hallScrubot: hall(ALL_HALLS, {
    title: "Overzealous scrubot",
    kind: "obstacle",
    gm: "A scrubot is cleaning {here} and has decided the Troubleshooters are dirt. It sprays, scrubs and follows. Destroying it is damage to Computer property; reporting it takes a form.",
    players: "A scrubot whirs towards you, nozzles up, scanning you as a stain.",
    npc: "scrubotRoaming",
  }),
  hallBlackout: hall(ALL_HALLS, {
    title: "Scheduled blackout",
    kind: "ambient",
    gm: "The lights in {here} cut out for a scheduled blackout nobody was told about. In the dark: footsteps, someone whispering a password, and the sound of something being dropped. When the lights return, one Troubleshooter is holding an item that isn't theirs.",
    players: "The lights in {here} go out. Completely.",
  }),
  hallPatrol: hall(ALL_HALLS, {
    title: "Random inspection",
    kind: "threat",
    gm: "An IntSec patrol stops the team in {here} for a random inspection: permits, gear, and one pointed question each. Anything treasonous on view is confiscated, or bribed past. The patrol leader is bored and wants a reason.",
    players: "'Stop right there, citizens. Random inspection.' Two IntSec agents block {here}.",
    npc: "patrol",
  }),
  hallSlogan: hall(ALL_HALLS, {
    title: "Graffiti",
    kind: "ambient",
    gm: "Fresh graffiti in {here}: {graffiti}. The paint is still wet. A camera points right at it, and right at whoever is standing next to it.",
    players: "Someone has painted on the wall of {here}: {graffiti}",
  }),
  hallCourier: hall(ALL_HALLS, {
    title: "Courier collision",
    kind: "opportunity",
    gm: "A courier ({citizen}) runs into the team in {here} and drops a stack of sealed packages. Picking them up, a Troubleshooter can pocket one unnoticed. Inside: {junk}, or something much worse, as the GM likes.",
    players: "A courier slams into you in {here}. Packages everywhere.",
    npc: "courier",
  }),
  hallLeak: hall(TIGHT, {
    title: "Pipe burst",
    kind: "obstacle",
    gm: "A pipe bursts in {here}, spraying something warm and green. The way through is waist-deep in about a minute. A maintenance form taped to the pipe says it was fixed yesterday, signed by {citizen}.",
    players: "A pipe in {here} bursts with a bang, and something warm and green starts filling the corridor.",
  }),
  hallAutocar: hall(WIDE, {
    title: "Runaway autocar",
    kind: "threat",
    gm: "An autocar with no driver comes down {here} far too fast, horn blaring. Everyone dives. It will turn and come back. Its passenger, slumped in the back, is a Yellow who will be very grateful, or very angry, depending on how this goes.",
    players: "A horn blares. An autocar is coming down {here}, fast, and nobody is driving it.",
  }),
  hallSurvey: hall(ALL_HALLS, {
    title: "Happiness survey",
    kind: "computer",
    gm: "A survey bot stops each Troubleshooter in {here}: 'On a scale of 1 to 10, how happy are you?' Anything below 8 is logged for counselling; 10 is logged as sarcasm. Trick answers get a follow-up question about who taught them that.",
    players: "A survey bot rolls up. 'Citizen! On a scale of one to ten, how happy are you?'",
  }),
  hallFight: hall(WIDE, {
    title: "Brawl",
    kind: "threat",
    gm: "Two groups of Infrareds are brawling in {here} over a dropped ration pack. Bystanders are getting dragged in. Whoever restores order gets the credit; whoever is standing nearest when IntSec arrives gets the blame.",
    players: "Shouting ahead: a brawl has broken out in {here}.",
  }),
  hallLost: hall(ALL_HALLS, {
    title: "Lost citizen",
    kind: "opportunity",
    gm: "{citizen} is lost in {here}, looking for {place_supplyDepot}. They will pay a favour for directions, and they know something useful about where the team is going, if anyone thinks to ask.",
    players: "A citizen clutching a crumpled map stops you. 'Excuse me. Is this the way to {place_supplyDepot}?'",
  }),
  hallCamera: hall(TIGHT, {
    title: "Broken camera",
    kind: "opportunity",
    gm: "The security camera in {here} is broken, and has been for a while, judging by the small shrine of contraband someone has left beneath it. Anything said or done here goes unrecorded. Probably.",
    players: "The camera above {here} is hanging off its bracket, lens cracked.",
  }),
  hallNarrowSqueeze: hall(["narrow"], {
    title: "Two-way traffic",
    kind: "obstacle",
    gm: "Someone is coming the other way down {here}: a Yellow with a trolley who will not back up for Reds. Someone has to give way, or climb over, or find out who outranks whom on paper.",
    players: "A Yellow pushing a trolley is coming the other way down {here}. There is room for one of you.",
  }),
  hallConcourseMarket: hall(["concourse"], {
    title: "Pop-up stall",
    kind: "opportunity",
    gm: "A pop-up stall on {here} sells 'surplus equipment, no questions'. Prices are low and the stock is dubious: {junk}, a laser barrel, a permit with the name filled in already. The seller is not registered and knows it.",
    players: "Someone has set up a stall in the middle of {here}. 'Surplus equipment! Today only!'",
  }),
  hallAnnouncement: hall(ALL_HALLS, {
    title: "Emergency drill",
    kind: "computer",
    gm: "Sirens: a mandatory emergency drill. Everyone in {here} must lie face down for three minutes. Standing up early is a drill failure; staying down means losing whoever the team was following, and something is stolen from a pocket.",
    players: "Sirens. 'EMERGENCY DRILL. ALL CITIZENS LIE FACE DOWN. THIS IS A DRILL. PROBABLY.'",
  }),
  hallBot: hall(WIDE, {
    title: "Bot convoy",
    kind: "obstacle",
    gm: "A convoy of cargo bots trundles down {here}, nose to tail, and will not stop for anyone below Yellow. One crate is marked for {place_researchLab} and is ticking.",
    players: "A line of cargo bots rumbles down {here}. One of the crates is ticking.",
  }),

  // --- ducts ----------------------------------------------------------------------------------------
  ductRats: {
    title: "Something in the duct",
    kind: "threat",
    ducts: true,
    gm: "Something lives in this stretch of duct: big, fast and protective of its nest, which contains a surprising amount of stolen equipment.",
    players: "Scratching, ahead in the dark of the duct. Then silence.",
    weight: 1,
  },
  ductDrop: {
    title: "Weak panel",
    kind: "obstacle",
    ducts: true,
    gm: "A duct panel gives way, dropping one Troubleshooter into the room below, mid-meeting. Everyone there was very much hoping not to be interrupted.",
    players: "The panel under you groans.",
  },
  ductOverheard: {
    title: "Overheard",
    kind: "opportunity",
    ducts: true,
    gm: "Through a vent grille, the team overhears two officials discussing the team's mission, and getting a key detail wrong in a way that will matter later.",
    players: "Voices through a grille below. One of them just said your team's name.",
  },
  ductFan: {
    title: "Fan cycle",
    kind: "threat",
    ducts: true,
    gm: "The ventilation fans start their cycle. The team has about a minute to get out of this section before the air moves very fast and very hot.",
    players: "A deep hum starts somewhere behind you. The air begins to move.",
  },

  // --- rooms ----------------------------------------------------------------------------------------
  vatsSpill: room(["foodVats"], {
    title: "Vat overflow",
    kind: "threat",
    gm: "A vat in {here} overflows. The algae is rising across the floor, and the supervisor wants volunteers to wade in and close the valve. Whoever does is a hero; whoever doesn't is on the report.",
    players: "An alarm in {here}: one of the vats is overflowing, and the supervisor is looking for volunteers.",
    npc: "vatSupervisor",
  }),
  vatsTaste: room(["foodVats", "messHall"], {
    title: "Taste test",
    kind: "computer",
    gm: "A new flavour is being tested in {here}, and the Troubleshooters are this shift's mandatory tasters. The flavour is 'Loyalty'. Side effects are up to the GM; refusing is ungrateful.",
    players: "A cheerful technician blocks the way with a tray. 'Mandatory taste test! Today's flavour is Loyalty.'",
  }),
  cloneMixup: room(["cloningFacility"], {
    title: "Clone mix-up",
    kind: "ambient",
    gm: "A clone tank in {here} has just decanted someone with one Troubleshooter's face and a different number, and a technician wants to know which of the two is the real one. Paperwork is required.",
    players: "A technician in {here} looks from {my_name} to a dripping clone and back. 'Which one of you is supposed to exist?'",
    npc: "cloneTech",
  }),
  dormInspection: room(["infraredHousing", "redDormitory", "orangeQuarters"], {
    title: "Bunk inspection",
    kind: "threat",
    gm: "A surprise bunk inspection in {here}. The warden is turning out lockers, and one locker the team is standing next to holds something that will get its owner, or whoever is blamed, in serious trouble.",
    players: "'Inspection! Everyone stand by your bunk!' The warden of {here} is in a mood.",
    npc: "dormWarden",
  }),
  powerSurge: room(["powerSubstation"], {
    title: "Surge",
    kind: "threat",
    gm: "A surge runs through {here}. Sparks, smoke, and a breaker that needs resetting by hand while the engineer reads the manual aloud, slowly. The lights in {place} go out meanwhile.",
    players: "Every light in {here} flares white. Something pops.",
    npc: "powerEngineer",
  }),
  airFilter: room(["lifeSupport"], {
    title: "Filter change",
    kind: "obstacle",
    gm: "The filters in {here} are being changed. The air is thick, the technician is short-handed, and anyone standing still is handed a filter to hold. It is heavier than it looks, and someone has hidden something inside it.",
    players: "A technician in {here} pushes a huge dusty filter into your arms. 'Hold this. Don't breathe in.'",
    npc: "hvacTech",
  }),
  wasteFind: room(["wasteProcessing"], {
    title: "Something in the waste",
    kind: "opportunity",
    gm: "In {here}, on the conveyor to the recyclers, is something nobody should have thrown away: a working weapon, a confidential report, or a fresh, intact Commie pamphlet. It is moving towards the crusher.",
    players: "Something on the conveyor in {here} catches the light as it rolls towards the crusher.",
  }),
  tubeDelay: room(["transtubeStation", "liftLobby"], {
    title: "Service suspended",
    kind: "obstacle",
    gm: "Service from {here} is suspended for an indefinite period, due to a citizen on the line. A small crowd is waiting; the attendant can fast-track the team for a favour, or the team can walk the tunnel.",
    players: "'SERVICE SUSPENDED. WE APOLOGISE FOR YOUR INCONVENIENCE. INCONVENIENCE IS TEMPORARY.'",
    npc: "transtubeAttendant",
  }),
  tubeWrongTrain: room(["transtubeStation"], {
    title: "Wrong train",
    kind: "obstacle",
    gm: "The tube that pulls into {here} is clearly marked for the team's destination and clearly going somewhere else. Getting off at the wrong stop costs time; staying on means arriving at {place_volunteerCentre}.",
    players: "A tube hisses into {here}. The sign says it's yours. The sign is lying, probably.",
  }),
  intsecLineup: room(["intsecStation", "detentionCells"], {
    title: "Line-up",
    kind: "threat",
    gm: "IntSec in {here} is short of people for a line-up and borrows the Troubleshooters. The witness, a nervous Red, picks one of them out. The desk sergeant thinks this is very funny, for now.",
    players: "A goon waves you into a line along the wall of {here}. 'Stand there. Face front. Don't look guilty.'",
    npc: "desksergeant",
  }),
  confession: room(["confessionBooths"], {
    title: "Queue for confession",
    kind: "computer",
    gm: "In {here}, every citizen must confess something before leaving; the booth bot keeps count. The booth wall is thin. What the Troubleshooter in the next booth confesses can be heard.",
    players: "The confession booth bot in {here} chirps: 'Welcome! Confession is mandatory and completely private!'",
    npc: "confessor",
  }),
  depotPaperwork: room(["supplyDepot", "equipmentIssue"], {
    title: "Wrong form",
    kind: "obstacle",
    gm: "The clerk in {here} needs the form in triplicate, signed by someone who is not present, for an item the team has already been issued. A bribe helps; an argument takes an hour.",
    players: "'That's the wrong form,' says the clerk in {here}, without looking up.",
    npc: "clerk",
  }),
  depotRecall: room(["supplyDepot", "equipmentIssue"], {
    title: "Product recall",
    kind: "computer",
    gm: "A recall notice goes up in {here}: one of the items a Troubleshooter is carrying is recalled for 'unscheduled explosions'. They must return it now, or have a very good reason not to.",
    players: "A recall notice flashes up in {here}. You recognise the serial number. It's in your pocket.",
  }),
  medCheck: room(["medicalBay"], {
    title: "Routine examination",
    kind: "threat",
    gm: "The docbot in {here} insists on a routine examination of the nearest Troubleshooter. It will find something: a mutation, a contraband pill, or nothing at all, which it finds suspicious.",
    players: "'PATIENT DETECTED,' says the docbot in {here}, extending several instruments towards {my_name}.",
    npc: "docbot",
  }),
  volunteer: room(["volunteerCentre"], {
    title: "Volunteered",
    kind: "computer",
    gm: "A recruiter in {here} has a quota and the Troubleshooters are standing nearby. One of them is volunteered for something unpleasant later in the shift unless they volunteer someone else first.",
    players: "A recruiter in {here} brightens. 'Volunteers! How wonderful!'",
    npc: "recruiter",
  }),
  checkpointScan: room(["sectorBulkhead"], {
    title: "Checkpoint scan",
    kind: "threat",
    gm: "The checkpoint at {here} has a new scanner that flags one Troubleshooter's gear as unregistered. The guard has the authority to confiscate it, and the discretion to look the other way for a price.",
    players: "The scanner at {here} buzzes as {my_name} steps through.",
    npc: "checkpointGuard",
  }),
  messRiot: room(["messHall"], {
    title: "Food fight",
    kind: "threat",
    gm: "A food fight breaks out in {here}. It is technically a waste of Computer resources, so everyone involved is a traitor, including whoever gets hit. A Green is filming it.",
    players: "Something warm and beige flies across {here}. Then everything does.",
  }),
  recCompulsory: room(["recreationCentre", "funballArena"], {
    title: "Compulsory fun",
    kind: "computer",
    gm: "The fun director in {here} is short of participants. The Troubleshooters are enrolled in this hour's activity, which is competitive and not entirely safe. Winning earns a commendation; losing earns a report.",
    players: "'You there! Fun is mandatory!' The fun director of {here} waves a whistle at you.",
    npc: "funDirector",
  }),
  mallSale: room(["mall"], {
    title: "Flash sale",
    kind: "opportunity",
    gm: "A flash sale in {here}: every shop at half price for five minutes. The crowd is vicious. One item on offer is exactly what the team needs for the mission.",
    players: "A siren and a cheer: FLASH SALE in {here}. The crowd surges.",
    npc: "shopkeeper",
  }),
  barracksDrill: room(["barracks", "briefingRoom"], {
    title: "Drill sergeant",
    kind: "obstacle",
    gm: "A drill sergeant in {here} takes the Troubleshooters for recruits and puts them through drill. Breaking off is insubordination; going along wastes ten minutes and costs someone a Moxie.",
    players: "'ATTEN-TION! Who told you lot to stand around?'",
    npc: "trooper",
  }),
  botRampage: room(["botMaintenance", "botFactory"], {
    title: "Bot gets loose",
    kind: "threat",
    gm: "A half-repaired bot in {here} boots up mid-maintenance with the wrong program loaded. It is very strong, very confused, and convinced the Troubleshooters are its owners.",
    players: "Something on the workbench in {here} sits up.",
    npc: "brokenBot",
  }),
  labTest: room(["researchLab"], {
    title: "Volunteer tester",
    kind: "opportunity",
    gm: "A scientist in {here} needs a field tester for a prototype, now. Whoever accepts gets an experimental item of the GM's choosing; it is very powerful and almost certainly not safe.",
    players: "'You look sturdy,' says a scientist in {here}. 'Ever wanted to test something?'",
    npc: "scientist",
  }),
  vidshow: room(["vidshowStudio"], {
    title: "On air",
    kind: "computer",
    gm: "A vid crew in {here} is filming live and puts a Troubleshooter on air. Anything said now is broadcast across the sector, and the presenter keeps asking leading questions about the mission.",
    players: "A camera swings towards {my_name}. A red light comes on. 'And we're live!'",
    npc: "presenter",
  }),
  hygieneCheck: room(["hygieneBlock"], {
    title: "Hygiene audit",
    kind: "obstacle",
    gm: "A hygiene monitor in {here} is auditing everyone's hands. Failing means a decontamination shower, in public, now. The monitor accepts bribes in soap.",
    players: "'Hands out, citizens,' says the hygiene monitor in {here}, snapping on gloves.",
    npc: "hygieneMonitor",
  }),
  garageKeys: room(["autocarGarage"], {
    title: "Keys left in",
    kind: "opportunity",
    gm: "An autocar in {here} is unattended with its access code still on screen. It is Yellow clearance. Driving it would save a lot of walking, and be a lot of treason.",
    players: "An autocar in {here} sits with its door open and its screen glowing. Nobody is around.",
  }),
  computerSpeaks: {
    title: "The Computer has a question",
    kind: "computer",
    gm: "The Computer addresses {my_name} by name through the nearest speaker, with a question about a teammate's loyalty. Everyone can hear the question; only {my_name} can answer it.",
    players: "A speaker crackles. 'Troubleshooter {my_name}. A quick question about one of your teammates.'",
  },
  computerCommendation: {
    title: "Commendation",
    kind: "computer",
    gm: "The Computer publicly commends one Troubleshooter for something another Troubleshooter actually did. The real doer may object, which is ungrateful.",
    players: "'CONGRATULATIONS, TROUBLESHOOTER {my_name}, FOR YOUR OUTSTANDING SERVICE.' Nobody is sure what for.",
  },
  computerRuleChange: {
    title: "New regulation",
    kind: "computer",
    gm: "A new regulation takes effect immediately: {regulation} The team is in breach right now.",
    players: "'ATTENTION CITIZENS. A NEW REGULATION TAKES EFFECT IMMEDIATELY.' {regulation}",
  },
  computerPrivate: {
    title: "Private message",
    kind: "computer",
    gm: "The Computer sends one Troubleshooter a private instruction: report on whoever is standing to their left by the end of the shift. Whether they comply is up to them.",
    players: "Your PDC buzzes: 'Troubleshooter {my_name}, please report on the teammate to your left by end of shift. This message is private.'",
    private: true,
  },
  obstacleDoor: {
    title: "Door says no",
    kind: "obstacle",
    gm: "The next door near {here} refuses the team: wrong clearance, says its panel, though it opened for a Red a moment ago. It can be argued with, hacked, bribed with a compliment, or bypassed by a duct.",
    players: "The door ahead blinks red. 'ACCESS DENIED. HAVE A PRODUCTIVE DAY.'",
  },
  obstaclePermit: {
    title: "Permit check",
    kind: "obstacle",
    gm: "A temporary permit desk has been set up across the way near {here}. Everyone passing needs a Form 27-B stamped, and the clerk has run out of ink. Bribery, forgery or a long detour.",
    players: "A desk blocks the way. A sign: 'PERMITS CHECKED HERE. PLEASE HAVE YOUR PERMIT READY.'",
    npc: "clerk",
  },
  obstacleCordon: {
    title: "Cordoned off",
    kind: "obstacle",
    gm: "The way ahead near {here} is cordoned off with tape: 'INCIDENT IN PROGRESS'. Nobody can say what the incident is. Behind the tape, something is smouldering, and a Troubleshooter's name is on the clipboard of the officer in charge.",
    players: "Tape across the way: INCIDENT IN PROGRESS. DO NOT CROSS.",
  },
  ambientCitizen: {
    title: "Talkative citizen",
    kind: "ambient",
    gm: "{citizen} falls into step with the team and will not stop talking: about their shift, their roommate, their theory about the mission. One thing they say is true and important.",
    players: "A citizen falls into step beside you. 'Troubleshooters! What are you up to? Is it secret? I love secrets.'",
    npc: "busybody",
  },
  ambientRumour: {
    title: "Rumour",
    kind: "ambient",
    gm: "The team overhears a rumour: {rumour} It may even be true.",
    players: "Overheard, from two citizens who stop talking as you pass: '{rumour}'",
  },
  ambientInspector: {
    title: "Inspector",
    kind: "threat",
    gm: "An Orange inspector from CPU attaches themselves to the team to 'observe procedure', with a clipboard and a pen that clicks every time someone does something wrong.",
    players: "An inspector with a clipboard falls in behind you. Click.",
    npc: "inspector",
  },
  ambientFound: {
    title: "Something dropped",
    kind: "opportunity",
    gm: "Someone has dropped {junk} right where the team is walking. It is registered to {citizen}, who will want it back, and who will want to know who had it.",
    players: "There's something on the floor here. Nobody seems to have noticed it but you.",
  },

  // --- deliveries: vehicles for a pending objective ---------------------------------------------------
  deliverVending: {
    title: "Vending machine",
    kind: "opportunity",
    delivery: true,
    private: true,
    gm: "A vending machine near {here} dispenses, unasked, a sealed note for {my_name}. The note reads: {objective}",
    players: "A vending machine clunks as {my_name} passes. In the tray: a sealed note with your name on it.",
  },
  deliverStranger: {
    title: "Mistaken identity",
    kind: "ambient",
    delivery: true,
    private: true,
    gm: "{citizen} grabs {my_name} in {here}, mistaking them for someone else, and whispers new orders before vanishing: {objective}",
    players: "Someone grabs your sleeve in {here}, whispers fast in your ear, and is gone.",
  },
  deliverPdc: {
    title: "PDC glitch",
    kind: "computer",
    delivery: true,
    private: true,
    gm: "{my_name}'s PDC glitches and displays a message that was not meant for them, or was. It reads: {objective}",
    players: "Your PDC flickers and shows a message you were definitely not supposed to see. Or were you?",
  },
  deliverHandler: {
    title: "The handler",
    kind: "opportunity",
    delivery: true,
    private: true,
    gm: "{my_name}'s contact is waiting in {here}, pretending to fix a panel. They have one minute and one message: {objective}",
    players: "A maintenance worker in {here} catches {my_name}'s eye and nods at the panel they are 'fixing'.",
    npc: "handler",
  },
  deliverLocker: {
    title: "Unlocked locker",
    kind: "opportunity",
    delivery: true,
    private: true,
    gm: "A locker near {here} pops open as {my_name} walks by. Taped inside the door: {objective}",
    players: "A locker door swings open beside {my_name}. Something is taped inside.",
  },
  deliverBroadcast: {
    title: "Coded broadcast",
    kind: "computer",
    delivery: true,
    private: true,
    gm: "A public announcement in {here} contains a coded phrase only {my_name} recognises. Decoded, it says: {objective}",
    players: "The announcement sounds normal. Except for one phrase, which {my_name} has heard before.",
  },
};

export const EVENT_GRAMMAR: Record<string, GrammarChoice[]> = {
  bot_kind: rule("scrubot", "docbot", "guardbot", "jackobot", "petbot"),
  junk: rule(
    "a box of slightly used batteries",
    "a crate of Bouncy Bubble Beverage",
    "a single unregistered glove",
    "a laser pistol barrel, colour unknown",
    "a stack of blank permits",
    "a ration pack that is still warm",
    "a datapad with somebody's diary on it",
    "a jar of something that moves",
  ),
  graffiti: rule(
    "'THE COMPUTER IS YOUR FRIEND' with 'FRIEND' crossed out",
    "an arrow pointing at the camera, and the word 'SMILE'",
    "a list of clone names, some crossed out",
    "a very good drawing of a Troubleshooter you recognise",
    "'ASK ABOUT THE THIRD FLOOR'",
  ),
  regulation: rule(
    "All citizens must walk on the left, except when on the right.",
    "Talking in hallways is restricted to approved topics. Approved topics will be announced.",
    "Every citizen must carry a smile at all times. Smiles will be inspected.",
    "The colour beige is temporarily above Red clearance.",
    "Running is treason. Walking too slowly is also treason.",
  ),
  rumour: rule(
    "The food vats were off last week, and nobody noticed.",
    "There's a whole floor under this one, and they're living down there.",
    "The last Troubleshooter team on this job didn't come back. Any of them.",
    "IntSec is short-staffed this shift. Very short.",
    "Someone in the briefing room is a Commie. Someone senior.",
  ),
};

export const PERFECT_EDITION_EVENTS: EventPack = {
  id: "fc-events",
  name: "Friend Computer events (draft)",
  grammar: EVENT_GRAMMAR,
  events: Object.entries(specs).map(([id, s]) => ({ id, ...s })),
};

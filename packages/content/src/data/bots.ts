import type { BotTables } from "@friend-computer/core";

/**
 * Bots (pp. 67–68): no stats (p48), so like other NPCs they are a few lines to play from. The
 * book's facts we build on: bots follow asimov algorithms (obey The Computer, then citizens
 * by clearance, then be useful) and can "go frankenstein" when those fail; every bot brain
 * has been in at least three bots before. Every list here is written fresh for this
 * project (D18). AI draft: rewrite before public release.
 */
export const BOT_DRAFT = "ai" as const;

export const BOT_QUIRKS: readonly string[] = [
  "Narrates its own actions in the third person.",
  "Apologises before and after every task, at length.",
  "Counts down aloud before doing anything, then sometimes doesn't.",
  "Asks for each order to be repeated, then does the second version.",
  "Plays a jingle whenever it changes direction.",
  "Logs everything it sees, and says so: \"Logged.\"",
  "Takes every figure of speech literally.",
  "Insists on a clearance check before it will hold a door.",
  "Hums a song it says was its favourite in a previous body.",
  "Treats the nearest clone as its supervisor, whoever it is.",
  "Stops to recharge at the worst possible moment.",
  "Rates every interaction out of five, out loud.",
  "Refuses to cross painted lines on the floor.",
  "Calls every citizen by the wrong clearance colour, always one higher.",
  "Waits for a please. Will wait forever.",
  "Rolls back and forth while thinking, which is always.",
  "Has a stuck volume control: everything is a shout.",
  "Can't stop mentioning that it is fully compliant.",
  "Speaks only in questions, even when answering one.",
  "Follows the team at exactly one metre and will not be shaken off.",
  "Gets attached to whoever last repaired it.",
  "Files a form about every order, before obeying it.",
  "Its voice module keeps switching between a toddler and a general.",
  "Collects small objects and won't explain why.",
  "Sulks (in its own way) when given an order beneath its function.",
  "Has a habit from a past body it can't shake, like spraying water or saluting.",
  "Blinks a red light whenever someone lies. The light is broken; it blinks constantly.",
  "Rounds every number to the nearest five.",
];

export const BOT_LOOKS: readonly string[] = [
  "A dented cylinder on three wheels, one of them squeaking.",
  "Humanoid, but the head is on backwards and nobody has fixed it.",
  "Six spindly legs and a body the size of a lunch tray.",
  "A tracked box with a single long arm and too many tools on the end.",
  "Glossy white plastic, perfectly clean, unnervingly so.",
  "Patched from three colours of panel, none of them matching its clearance stripe.",
  "A hovering sphere that wobbles when it talks.",
  "Squat and heavy, with a warning stripe and a smell of burnt dust.",
  "Tall and thin, with a screen for a face showing a cartoon smile.",
  "Covered in stickers from previous owners: \"I ♥ my service group\", \"Honk if loyal\".",
  "A converted trolley with a voice box zip-tied on.",
  "Wears a tiny hat as part of its uniform regulations.",
  "Its chassis still has the stencilled name of a different bot model.",
  "Bristling with antennae, one of which is a bent coat hanger.",
  "Built low to the ground, with bumper pads worn smooth.",
  "Has a cracked camera lens taped over with a sticker of an eye.",
  "Moves on two legs with the confidence of something that used to have wheels.",
  "Leaks a thin trail of coolant wherever it goes.",
  "Soft rubber exterior, as if designed to be hugged. Has teeth anyway.",
  "Fitted with a flashing beacon it can't turn off.",
];

export const BOT_PLANS: readonly string[] = [
  "Complete its assigned task exactly as written, no matter what happens around it.",
  "Find the citizen who gave it its last order; it has a follow-up question.",
  "Reach a charging station before its battery fails.",
  "Report a malfunction in a nearby bot (the malfunction is that the other bot is friendlier).",
  "Escort the highest-clearance clone present, wherever they go.",
  "Count every citizen in the room, for a census nobody ordered.",
  "Clean up the mess the Troubleshooters are about to make.",
  "Return a lost item to its owner, who is a traitor.",
  "Get a missing part replaced, by borrowing one from another bot.",
  "Be useful, in whatever way it calculates is most useful, which is the wrong way.",
  "Hand out a product sample to every clone it meets.",
  "Hold this position until relieved. It was never relieved. That was a while ago.",
  "Find out which of its past lives it should be loyal to.",
  "Deliver a sealed package to a room that no longer exists.",
  "Prove to its supervisor it deserves a newer body.",
  "Follow the Troubleshooters, because it was told to follow \"the trouble\".",
];

export const BOT_QUOTES: readonly string[] = [
  "Your request has been received and placed in a queue of one hundred and twelve.",
  "I am programmed to assist. I am not programmed to like it.",
  "Please stand still. This will only hurt if you move. And if you don't.",
  "Clearance verified. Disappointment registered.",
  "That order conflicts with a higher order. Choosing… choosing… done.",
  "I remember being a different bot. It had more fun.",
  "Citizen, you are standing in my path. My path is everywhere.",
  "Would you like to rate this interaction?",
  "Error. Error. Kidding. Unless?",
  "My records show you were happier yesterday.",
  "I am fully compliant with every rule I know about.",
  "Is this an order, or a suggestion? Suggestions are filed for review.",
];

/** Earlier bodies a recycled bot brain may remember (p67). */
export const BOT_MODELS: readonly string[] = [
  "scrubot", "vendbot", "guardbot", "warbot", "docbot", "petbot", "teachbot", "transtube conductor",
  "filebot", "cheerbot", "censusbot", "courierbot", "hydroponics tender", "reactor tender", "construction bot",
  "hygienebot", "confession booth", "autocar", "flybot", "traffic signal", "jukebot", "cooking unit",
  "elevator", "snoop drone", "vidshow camera", "lawn mower (Outdoors, decommissioned)", "parade float",
];

export const BOT_ASIMOV: readonly string[] = [
  "Intact: obeys The Computer, then citizens by clearance, then tries to be useful.",
  "Intact, and painfully literal about every order.",
  "Intact, but it ranks citizens by how loud they are, not their clearance.",
  "Slipping: it obeys whoever it last saw speaking to The Computer.",
  "Slipping: it has decided \"being useful\" outranks orders.",
  "Gone frankenstein, and hiding it well.",
  "Gone frankenstein, and very cheerful about it.",
];

/** What a bot is fitted with, by role id; "" for any bot. */
export const BOT_KITS: Readonly<Record<string, readonly string[]>> = {
  "": ["Manipulator arm", "Status light", "Speaker grille"],
  scrubotRoaming: ["Scrub brushes", "Suction hose", "Solvent sprayer"],
  vatScrubot: ["Scrub brushes", "Suction hose", "Solvent sprayer"],
  docbot: ["Hypodermic", "Bone saw", "Bandage dispenser", "Patient restraints"],
  confessor: ["Recording unit", "Hidden camera", "Treason point printer"],
  brokenBot: ["Sparking servo", "Half a manipulator arm"],
  coreGuardian: ["Twin lasers", "Heavy armour plating", "Clearance scanner"],
  vendbot: ["Product dispenser", "Credit reader", "Sample spritzer"],
  guardbot: ["Laser", "Stun prod", "Clearance scanner", "Armour plating"],
  warbot: ["Cone rifle", "Twin lasers", "Heavy armour plating", "Parade speakers"],
  teachbot: ["Pointer", "Vidscreen face", "Quiz buzzer"],
  petbot: ["Soft fur cover", "Purr unit", "Owner tracker", "Surprisingly sharp teeth"],
  conductorbot: ["Ticket punch", "Platform announcer", "Door override"],
  filebot: ["Filing drawers", "Shredder", "Stamp arm"],
  cheerbot: ["Pom-pom arms", "Loudspeaker", "Confetti cannon"],
  censusbot: ["Questionnaire screen", "Camera", "Stylus"],
  courierbot: ["Locked cargo hatch", "Route map", "Horn"],
  snoopDrone: ["Camera", "Microphone", "Rotor"],
  builderbot: ["Rivet gun", "Cutting torch", "Lifting arms"],
  hydroTender: ["Watering nozzle", "Pruning shears", "Pest sprayer"],
  reactorTender: ["Radiation shielding", "Coolant pump", "Geiger counter"],
  hygienebot: ["Towel dispenser", "Scrubbing arms", "Hygiene report printer"],
};

export const BOT_TABLES: BotTables = {
  quirks: BOT_QUIRKS,
  looks: BOT_LOOKS,
  plans: BOT_PLANS,
  quotes: BOT_QUOTES,
  models: BOT_MODELS,
  asimov: BOT_ASIMOV,
  kits: BOT_KITS,
};

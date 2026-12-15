import type { ButtonIdea } from "../types.js";

/**
 * Button ideas for random Troubleshooters (pp. 16, 24–25 describe buttons: observable
 * triggers). Written fresh in our own words, not the book's lists (D18). AI draft: needs a
 * human rewrite before any public release.
 */
const v = (text: string): ButtonIdea => ({ kind: "violence", text, draft: "ai" });
const t = (text: string): ButtonIdea => ({ kind: "treason", text, draft: "ai" });

export const BUTTON_IDEAS: readonly ButtonIdea[] = [
  v("Someone cuts in front of you."),
  v("Being called by the wrong clone number."),
  v("A bot talks down to you."),
  v("Someone touches your assigned gear without asking."),
  v("Being made to repeat yourself."),
  v("A door closes in your face."),
  v("Someone whistles the same tune over and over."),
  v("Being blamed for something a teammate did."),
  v("Paperwork returned for a tiny error."),
  v("Someone eats loudly next to you."),
  v("A briefing officer smiles at you too long."),
  v("Your name is mispronounced in public."),
  v("Being told to calm down."),
  v("Someone takes the last of something you wanted."),
  v("An alarm that nobody switches off."),
  v("Getting splashed with something you can't identify."),
  v("A teammate takes credit for your idea."),
  v("Being shoved in a crowd."),
  v("A vidshow host you can't stand comes on."),
  v("Someone laughs while you are hurt."),
  t("A terminal left logged in."),
  t("Being told something is above your clearance."),
  t("A camera that is clearly broken."),
  t("Someone higher up breaks a rule and gets away with it."),
  t("A form that asks the same question three times."),
  t("Finding something valuable with nobody watching."),
  t("Being thanked by the Computer for a job you did badly."),
  t("A door marked with a clearance colour you don't have."),
  t("Hearing a rumour about a better life somewhere else."),
  t("A bot that will do what anyone tells it."),
  t("Being ordered to report a friend."),
  t("A crate that fell off a transbot."),
  t("Music that isn't on the approved list."),
  t("A lower clearance citizen with nicer shoes than yours."),
  t("Being given an impossible deadline."),
  t("A supervisor who is obviously asleep."),
  t("Someone offers you a deal in a whisper."),
  t("Seeing what's really in the food."),
  t("A mandatory celebration."),
  t("A pill bottle with no label."),
];

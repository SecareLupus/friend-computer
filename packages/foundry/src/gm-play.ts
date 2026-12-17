import {
  DIFFICULTY_LADDER,
  dieSuccesses,
  evenOdds,
  fullName,
  LIKELIHOOD_LABELS,
  LIKELIHOODS,
  SKILL_LABELS,
  SKILLS,
  STAT_LABELS,
  STATS,
  TRIGGERS,
  type GameState,
  type GmView,
  type RollSession,
  type Skill,
  type Stat,
} from "@friend-computer/core";
import { DETAIL_TABLES } from "@friend-computer/content";
import type { Buttons } from "./gm-panel.js";
import { escapeHtml } from "./render.js";

/**
 * The GM panel's Rolls and Rulings tabs (M3.5 Phase B): the same controls as the console's
 * Rolls, Requests, consequence table and oracle. Pure HTML; buttons carry their actions.
 */

const GM = { kind: "gm" } as const;
const e = escapeHtml;
const opt = (value: string, label: string, selected = false) => `<option value="${e(value)}"${selected ? " selected" : ""}>${e(label)}</option>`;
const nameOf = (s: GameState, id: string) => {
  const c = s.characters[id];
  return c ? fullName(c) : id;
};

// --- Rolls ----------------------------------------------------------------------------------------------

function requestForm(b: Buttons, s: GameState): string {
  const chars = Object.values(s.characters);
  if (chars.length === 0) return `<p class="fc-muted">No Troubleshooters yet.</p>`;
  const charOpts = chars.map((c) => opt(c.id, fullName(c))).join("");
  const diff = Array.from({ length: 10 }, (_, i) => i + 1)
    .map((n) => opt(String(n), `${String(n)}${DIFFICULTY_LADDER.find(([d]) => d === n) ? `: ${DIFFICULTY_LADDER.find(([d]) => d === n)?.[1] ?? ""}` : ""}`, n === 2))
    .join("");
  const suggest = b.html(
    {
      label: "Suggest",
      local: (root) => {
        const v = (n: string) => root.querySelector<HTMLSelectElement>(`[name="${n}"]`)?.value ?? "";
        const c = s.characters[v("characterId")];
        const d = root.querySelector<HTMLSelectElement>('[name="difficulty"]');
        if (c && d) d.value = String(evenOdds(c.stats[v("stat") as Stat] + c.skills[v("skill") as Skill]));
      },
    },
    ' title="About even odds for this Troubleshooter\'s Stat + Skill"',
  );
  const request = b.html({
    label: "Request roll",
    primary: true,
    fill: (r) => {
      const targetId = r.value("targetId");
      const targetNpc = r.value("targetNpc").trim();
      return {
        type: "requestRoll",
        by: GM,
        characterId: r.value("characterId"),
        action: r.value("action"),
        stat: r.value("stat") as Stat,
        skill: r.value("skill") as Skill,
        secret: r.checked("secret"),
        difficultyHidden: r.checked("difficultyHidden"),
        difficulty: Number(r.value("difficulty")),
        effect: r.value("effect") as "none" | "attack" | "heal",
        successModifier: 0,
        situational: 0,
        ...(targetId !== "" && { targetId }),
        ...(targetNpc !== "" && { targetNpc }),
      };
    },
  });
  return `<details class="fc-request" data-form="request"><summary>Request a roll</summary>
    <label>Troubleshooter <select name="characterId">${charOpts}</select></label>
    <label>Action <input type="text" name="action" maxlength="300" placeholder="Shoot the malfunctioning scrubot"></label>
    <label>Stat <select name="stat">${STATS.map((x) => opt(x, STAT_LABELS[x], x === "violence")).join("")}</select></label>
    <label>Skill <select name="skill">${SKILLS.map((x) => opt(x, SKILL_LABELS[x], x === "guns")).join("")}</select></label>
    <label>Difficulty <select name="difficulty">${diff}</select> ${suggest}</label>
    <label>Target <select name="targetId">${opt("", "— none —")}${charOpts}</select></label>
    <label>…or NPC target <input type="text" name="targetNpc" maxlength="80"></label>
    <label>Effect <select name="effect">${opt("none", "No effect")}${opt("attack", "Attack: success wounds the target")}${opt("heal", "Heal: success heals the target")}</select></label>
    <label><input type="checkbox" name="secret"> Secret roll</label>
    <label><input type="checkbox" name="difficultyHidden"> Hide the Difficulty</label>
    <div class="fc-actions">${request}</div></details>`;
}

function diceLine(r: RollSession): string {
  const d = r.dice;
  if (!d) return "";
  const ok = dieSuccesses(d);
  const faces = d.faces.map((f, i) => `<span class="fc-die${ok[i] ? " fc-hit" : ""}${i === d.faces.length - 1 ? " fc-computer" : ""}">${String(f)}</span>`).join("");
  const o = r.outcome;
  return `<div class="fc-dice">NODE ${String(d.node)}: ${faces}${o ? ` → ${String(o.net)} net (${o.succeeded ? "success" : "failure"}, margin ${o.margin >= 0 ? "+" : ""}${String(o.margin)})` : ""}${d.computerAttention ? ' <span class="fc-attention">⚠ Computer attention</span>' : ""}</div>`;
}

function rollCard(b: Buttons, view: GmView, r: RollSession): string {
  const s = view.state;
  const roller = s.characters[r.characterId];
  const gmControlled = roller?.owner === undefined;
  const facts = [
    `${STAT_LABELS[r.terms.stat]} + ${SKILL_LABELS[r.terms.skill]}${r.terms.secret ? " (secret)" : ""}`,
    `DIFF ${String(r.difficulty)}${r.difficultyHidden ? " (hidden)" : ""}`,
    r.effect !== "none" ? r.effect : "",
    r.targetId !== undefined ? `target ${nameOf(s, r.targetId)}` : "",
    r.targetNpc !== undefined ? `target ${r.targetNpc} (NPC)` : "",
  ].filter((x) => x !== "");
  const body: string[] = [];
  const buttons: string[] = [];
  if (r.dice?.computerAttention === true && !s.events.queued.some((q) => q.trigger?.kind === "computer_attention" && q.trigger.characterId === r.characterId)) {
    buttons.push(b.html({ label: "⚠ Suggest The Computer's correction", action: { type: "drawEvent", by: GM, where: { at: "floor" }, topic: "computer_attention", characterId: r.characterId } }));
  }
  switch (r.phase) {
    case "requested":
      body.push(gmControlled ? "GM-controlled: accept on their behalf." : "Waiting for the player to accept or counter.");
      buttons.push(b.html({ label: "Accept for them", action: { type: "acceptRoll", by: GM, rollId: r.id } }));
      break;
    case "countered": {
      const c = r.counter;
      if (c) body.push(e(`Counter-proposal: ${STAT_LABELS[c.stat]} + ${SKILL_LABELS[c.skill]}${c.secret ? " (secret)" : ""} — “${c.reason}”. Good reasons deserve a yes.`));
      buttons.push(
        b.html({ label: "Accept their roll", primary: true, fill: (rd) => ({ type: "answerCounter", by: GM, rollId: r.id, accept: true, difficulty: Number(rd.value("difficulty")) }) }),
        `<label>at DIFF <input type="number" name="difficulty" min="1" max="10" value="${String(r.difficulty)}"></label>`,
        b.html({ label: "Keep mine", action: { type: "answerCounter", by: GM, rollId: r.id, accept: false } }),
      );
      break;
    }
    case "agreed": {
      if (!roller) break;
      body.push(gmControlled ? "GM-controlled: pick gear and roll." : "Waiting for the player to add gear.");
      const gear = [...roller.gear, ...roller.secret.treasonousGear].filter((g) => g.kind !== "armour");
      if (gear.length > 0) body.push(gear.map((g) => `<label><input type="checkbox" name="gear" value="${e(g.id)}"> ${e(g.name)} (+${String(g.level)})</label>`).join(" "));
      buttons.push(b.html({ label: gmControlled ? "Roll" : "Roll for them", primary: true, fill: (rd) => ({ type: "declareGear", by: GM, rollId: r.id, gearIds: rd.all("gear") }) }));
      break;
    }
    case "awaitingOutcome":
      body.push(diceLine(r), "Secret roll. Tell the player what their character believes happened:");
      buttons.push(
        b.html({ label: "They think it worked", action: { type: "tellOutcome", by: GM, rollId: r.id, outcome: "success" } }),
        b.html({ label: "They think it failed", action: { type: "tellOutcome", by: GM, rollId: r.id, outcome: "failure" } }),
      );
      break;
    case "moxie": {
      body.push(diceLine(r));
      if (r.perceived !== undefined) body.push(`Player was told: ${e(r.perceived)}`);
      const turn = r.moxieOrder[r.moxieTurn];
      body.push(turn !== undefined ? `Moxie: ${e(nameOf(s, turn))}'s turn.` : "Moxie: open to anyone.");
      for (const sp of r.spends) body.push(`${e(nameOf(s, sp.characterId))} spent ${String(sp.spent)} Moxie (${sp.direction})`);
      buttons.push(b.html({ label: "Close Moxie & resolve", primary: true, action: { type: "closeMoxie", by: GM, rollId: r.id } }));
      break;
    }
    case "resolved":
    case "cancelled":
      break;
  }
  const effects = (view.itemEffects[String(r.id)] ?? []).map((x) => `<div class="fc-muted">${e(x.name)}: ${x.success !== undefined ? `S: ${e(x.success)} ` : ""}${x.treason !== undefined ? `T: ${e(x.treason)}` : ""}</div>`);
  buttons.push(b.html({ label: "Cancel", action: { type: "cancelRoll", by: GM, rollId: r.id } }));
  // Every body line is HTML already: free text was escaped where it was added.
  return `<li class="fc-roll fc-phase-${r.phase}" data-form="roll-${String(r.id)}"><div><strong>#${String(r.id)} ${e(nameOf(s, r.characterId))}</strong> — ${e(r.action)} <em>${r.phase}</em></div>
    <div class="fc-muted">${e(facts.join(" · "))}</div>${body.map((x) => `<div>${x}</div>`).join("")}${effects.join("")}
    <div class="fc-actions">${buttons.join("")}</div></li>`;
}

function requestCards(b: Buttons, s: GameState): string[] {
  const out: string[] = [];
  for (const a of s.accusations) {
    const verdict = (v: "upheld" | "backfired" | "dismissed") => (rd: { value(n: string): string }) => ({ type: "resolveAccusation" as const, by: GM, accusationId: a.id, verdict: v, stars: Number(rd.value("stars")) });
    out.push(`<li class="fc-request-card" data-form="accusation-${String(a.id)}"><strong>Accusation #${String(a.id)}${a.private ? " (private report)" : ""}</strong>
      <div>${e(nameOf(s, a.accuserId))} accuses ${e(nameOf(s, a.accusedId))}: ${e(a.charge)}</div>
      <div class="fc-muted">${a.evidence !== undefined && a.evidence !== "" ? `Evidence: ${e(a.evidence)}` : "No evidence offered: upholding without evidence should backfire (p46)."}</div>
      ${a.sameClearance ? `<div class="fc-muted">Same clearance: the Computer decides. Clever works; lame doesn't.</div>` : ""}
      <div class="fc-actions"><input type="number" name="stars" min="1" max="5" value="1"> ★ ${b.html({ label: "Uphold", primary: true, fill: verdict("upheld") })}${b.html({ label: "Backfire on accuser", fill: verdict("backfired") })}${b.html({ label: "Dismiss", fill: verdict("dismissed") })}</div></li>`);
  }
  for (const u of s.powerUses) {
    const cover = b.html({
      label: "Set up cover roll",
      local: (root) => {
        const form = root.closest(".fc-gm-panel")?.querySelector<HTMLDetailsElement>("details.fc-request");
        if (!form) return;
        form.open = true;
        const set = (n: string, v: string) => {
          const el = form.querySelector<HTMLInputElement | HTMLSelectElement>(`[name="${n}"]`);
          if (el) el.value = v;
        };
        set("characterId", u.characterId);
        set("action", u.cover);
      },
    });
    out.push(`<li class="fc-request-card" data-form="power-${String(u.id)}"><strong>Mutant power #${String(u.id)}: ${e(nameOf(s, u.characterId))}</strong>
      <div>${e(u.power)} → ${e(u.target)} · ${String(u.moxie)} Moxie spent</div>
      <div class="fc-muted">Cover action (always fails; its roll sets how well the power works): ${e(u.cover)}</div>
      <div class="fc-actions">${cover}<input type="text" name="note" maxlength="500" placeholder="what happened (sent to the player)">${b.html({
        label: "Close",
        primary: true,
        fill: (rd) => ({ type: "closePower", by: GM, powerUseId: u.id, ...(rd.value("note").trim() !== "" && { note: rd.value("note").trim() }) }),
      })}</div></li>`);
  }
  for (const f of s.favours) {
    const c = s.characters[f.characterId];
    const source = f.source === "serviceGroup" ? "service group" : "secret society";
    const actions =
      f.phase === "priced"
        ? `Priced at ${String(f.cost)} Moxie; waiting for the player. ${c?.owner === undefined ? b.html({ label: "Pay for them", action: { type: "acceptFavour", by: GM, favourId: f.id } }) : ""}${b.html({ label: "Withdraw", action: { type: "refuseFavour", by: GM, favourId: f.id } })}`
        : `<input type="number" name="cost" min="1" max="5" value="${String(f.cost ?? f.typicalCost ?? 2)}">${b.html({ label: "Name price", primary: true, fill: (rd) => ({ type: "priceFavour", by: GM, favourId: f.id, cost: Number(rd.value("cost")) }) })}<input type="text" name="reason" maxlength="300" placeholder="reason (optional)">${b.html({
            label: "Refuse",
            fill: (rd) => ({ type: "refuseFavour", by: GM, favourId: f.id, ...(rd.value("reason").trim() !== "" && { reason: rd.value("reason").trim() }) }),
          })}`;
    out.push(`<li class="fc-request-card" data-form="favour-${String(f.id)}"><strong>Favour #${String(f.id)}: ${e(nameOf(s, f.characterId))} asks their ${source}</strong><div>${e(f.request)}</div>${f.typicalCost !== undefined ? `<div class="fc-muted">From their menu: usually ${String(f.typicalCost)} Moxie. Your call (p84).</div>` : ""}<div class="fc-actions">${actions}</div></li>`);
  }
  return out;
}

export function rollsHtml(b: Buttons, view: GmView): string {
  const s = view.state;
  const live = s.rolls.filter((r) => r.phase !== "resolved" && r.phase !== "cancelled");
  const requests = requestCards(b, s);
  return [
    requestForm(b, s),
    `<h3>Rolls in play (${String(live.length)})</h3>`,
    live.length > 0 ? `<ul class="fc-rolls">${live.map((r) => rollCard(b, view, r)).join("")}</ul>` : `<p class="fc-muted">No rolls in play.</p>`,
    `<h3>Requests (${String(requests.length)})</h3>`,
    requests.length > 0 ? `<ul class="fc-requests">${requests.join("")}</ul>` : `<p class="fc-muted">No accusations, powers or favours waiting.</p>`,
  ].join("");
}

// --- Rulings --------------------------------------------------------------------------------------------

export function rulingsHtml(b: Buttons, view: GmView): string {
  const s = view.state;
  const failures = view.failures.map((f) => {
    const rows = f.rows
      .map((row) => `<tr class="${row.suggested ? "fc-suggested" : ""}"><td>${row.suggested ? "★ " : ""}${e(row.label)}</td><td>${row.action ? b.html({ label: "Apply", action: row.action }) : '<span class="fc-muted">narrate</span>'}</td></tr>`)
      .join("");
    return `<details open class="fc-failure" data-roll="${String(f.rollId)}"><summary>${e(nameOf(s, f.characterId))} failed "${e(f.action)}" by ${String(f.missing)}: pick ${String(f.missing)} consequence${f.missing === 1 ? "" : "s"} (p28)</summary><table>${rows}</table>${b.html({ label: "Done", command: { name: "failureDone", id: String(f.rollId) } })}</details>`;
  });
  const queued = s.events.queued.filter((q) => q.trigger && TRIGGERS[q.trigger.kind].area === "rulings");
  const ask = b.html({ label: "Ask", primary: true, fill: (r) => ({ type: "askOracle", by: GM, question: r.value("question"), likelihood: r.value("likelihood") as (typeof LIKELIHOODS)[number] }) });
  const answers = [...s.oracle].reverse().slice(0, 5).map((o) => `<li><strong>${e(o.answer)}</strong> — ${e(o.question || "(no question)")} (${LIKELIHOOD_LABELS[o.likelihood]}, ${String(o.roll)})</li>`);
  return [
    `<h3>Consequences (${String(failures.length)})</h3>`,
    failures.length > 0 ? failures.join("") : `<p class="fc-muted">No failed rolls waiting. One consequence per missing success, of your choosing (p28).</p>`,
    queued.length > 0
      ? `<h3>The Computer's corrections</h3><ul class="fc-feed-list">${queued
          .map((q) => `<li class="fc-obligation"><strong>${e(q.title)}</strong> ${e(q.gm)}<div class="fc-actions">${b.html({ label: "Run it", primary: true, action: { type: "runEvent", by: GM, eventId: q.id } })}${b.html({ label: "Re-roll", action: { type: "rerollEvent", by: GM, eventId: q.id } })}${b.html({ label: "Discard", action: { type: "discardEvent", by: GM, eventId: q.id } })}</div></li>`)
          .join("")}</ul>`
      : "",
    `<h3>Oracle</h3><div data-form="oracle" class="fc-actions"><input type="text" name="question" maxlength="300" placeholder="Is the door locked?" aria-label="Oracle question"><select name="likelihood" aria-label="Likelihood">${LIKELIHOODS.map((l) => opt(l, LIKELIHOOD_LABELS[l], l === "even")).join("")}</select>${ask}</div>`,
    answers.length > 0 ? `<ol class="fc-oracle">${answers.join("")}</ol>` : "",
    detailsHtml(b, s),
  ].join("");
}

/** Alpha Complex details (M3.6): colour on the spot, from content's tables. */
function detailsHtml(b: Buttons, s: GameState): string {
  const roll = b.html({
    label: "Roll a detail",
    fill: (r) => {
      const table = DETAIL_TABLES.find((t) => t.id === r.value("table"));
      return table ? { type: "rollDetail", by: GM, table } : undefined;
    },
  });
  const recent = [...s.details].reverse().slice(0, 5).map((d) => `<li><strong>${e(d.label)}:</strong> ${e(d.text)}</li>`);
  return `<h3>Alpha Complex details</h3><div data-form="details" class="fc-actions"><select name="table" aria-label="Detail table">${DETAIL_TABLES.map((t) => opt(t.id, t.label)).join("")}</select>${roll}</div>${recent.length > 0 ? `<ol class="fc-details">${recent.join("")}</ol>` : ""}`;
}

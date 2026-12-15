/**
 * Troubleshooter actor data: a read-only mirror of the engine's public projection (D9).
 * Written only by the GM's client from `Mirror` messages. The secret side is never
 * stored here: Foundry sends every document to every client (M1 plan, "Secrets never go
 * into Foundry documents").
 *
 * The whole PublicCharacter is one JSON string, so each update replaces it outright;
 * Foundry merges object updates key by key, which would keep cleared fields alive.
 * Built lazily because the Foundry base classes exist only at runtime.
 */
export function createTroubleshooterModel(): TypeDataModelClass {
  const { StringField } = foundry.data.fields;
  return class TroubleshooterData extends foundry.abstract.TypeDataModel {
    static defineSchema() {
      return {
        characterId: new StringField({ required: true, blank: true, initial: "" }),
        json: new StringField({ required: true, blank: true, initial: "" }),
      };
    }
  };
}

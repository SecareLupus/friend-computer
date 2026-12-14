export const CLEARANCES = ["infrared", "red", "orange", "yellow", "green", "blue", "indigo", "violet", "ultraviolet"];

/**
 * Troubleshooter actor data. In M0 this is a placeholder; from M1 it is a read-only
 * mirror of engine state written by the GM client (D9). Built lazily because the
 * Foundry base classes exist only at runtime.
 */
export function createTroubleshooterModel(): TypeDataModelClass {
  const { StringField, NumberField } = foundry.data.fields;
  return class TroubleshooterData extends foundry.abstract.TypeDataModel {
    static defineSchema() {
      return {
        clearance: new StringField({ required: true, initial: "red", choices: CLEARANCES }),
        treasonStars: new NumberField({ required: true, integer: true, min: 0, max: 5, initial: 0 }),
        moxie: new NumberField({ required: true, integer: true, min: 0, max: 8, initial: 8 }),
      };
    }
  };
}

/**
 * Minimal ambient types for the parts of the Foundry VTT V14 client API this system
 * uses. Checked against the V14 (build 371) client source. Deliberately narrow.
 */
export {};

declare global {
  interface FoundryUser {
    readonly id: string;
    readonly name: string;
    readonly isGM: boolean;
    readonly active: boolean;
    query(name: string, data: unknown, options?: { timeout?: number }): Promise<unknown>;
  }

  interface FoundryUsers extends Iterable<FoundryUser> {
    readonly activeGM: FoundryUser | null;
    get(id: string): FoundryUser | undefined;
  }

  interface FoundryChatMessage {
    readonly whisper: readonly string[];
    getFlag(scope: string, key: string): unknown;
  }

  interface FoundryActor {
    readonly id: string;
    readonly name: string;
    readonly system: Record<string, unknown>;
  }

  /** Context passed to a CONFIG.queries handler; `user` is the authenticated sender. */
  interface QueryContext {
    readonly user: FoundryUser;
    readonly timeout?: number;
  }

  interface ActorSheetV2Instance {
    readonly element: HTMLElement;
    readonly document: FoundryActor;
    _prepareContext(options: object): Promise<Record<string, unknown>>;
  }
  type ActorSheetV2Class = new (options?: object) => ActorSheetV2Instance;

  type TypeDataModelClass = new (data?: object, options?: object) => object;
  type DataFieldClass = new (options?: object) => object;

  const game: {
    readonly user: FoundryUser;
    readonly users: FoundryUsers;
    readonly settings: {
      register(namespace: string, key: string, config: object): void;
      get(namespace: string, key: string): unknown;
    };
    readonly keybindings: {
      register(namespace: string, action: string, config: object): void;
    };
    i18n: { localize(key: string): string };
  };

  const Hooks: {
    once(hook: string, fn: (...args: never[]) => unknown): number;
    on(hook: string, fn: (...args: never[]) => unknown): number;
  };

  const CONFIG: {
    queries: Record<string, (data: unknown, context: QueryContext) => unknown>;
    Actor: { dataModels: Record<string, TypeDataModelClass> };
  };

  const ChatMessage: {
    create(data: Record<string, unknown>): Promise<unknown>;
  };

  const ui: {
    notifications: { info(message: string): void; warn(message: string): void; error(message: string): void };
  };

  const foundry: {
    abstract: { TypeDataModel: TypeDataModelClass };
    data: { fields: { StringField: DataFieldClass; NumberField: DataFieldClass } };
    applications: {
      api: { HandlebarsApplicationMixin(base: ActorSheetV2Class): ActorSheetV2Class };
      sheets: { ActorSheetV2: ActorSheetV2Class };
    };
    documents: {
      collections: { Actors: { registerSheet(scope: string, sheet: ActorSheetV2Class, options: object): void } };
    };
    utils: { randomID(): string };
  };
}

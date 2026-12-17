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
    readonly type: string;
    readonly isOwner: boolean;
    readonly system: { readonly characterId?: string; readonly json?: string } & Record<string, unknown>;
    readonly ownership: Readonly<Record<string, number>>;
    readonly img: string;
    readonly sheet: { readonly rendered: boolean; render(force?: boolean): Promise<unknown> };
    update(data: Record<string, unknown>, operation?: object): Promise<unknown>;
    delete(operation?: object): Promise<unknown>;
  }

  interface FoundryEmbedded {
    readonly id: string;
    getFlag(scope: string, key: string): unknown;
  }

  interface FoundryScene extends FoundryEmbedded {
    readonly name: string;
    readonly active: boolean;
    readonly width: number;
    readonly height: number;
    readonly walls: Iterable<FoundryEmbedded & { readonly c: readonly number[]; readonly door: number; readonly ds: number }>;
    readonly drawings: Iterable<FoundryEmbedded & { readonly text?: string }>;
    readonly tokens: Iterable<FoundryEmbedded & { readonly actorId: string | null; readonly texture: { readonly src: string } }>;
    createEmbeddedDocuments(type: string, data: readonly object[]): Promise<unknown>;
    updateEmbeddedDocuments(type: string, data: readonly object[]): Promise<unknown>;
    deleteEmbeddedDocuments(type: string, ids: readonly string[]): Promise<unknown>;
    update(data: Record<string, unknown>): Promise<unknown>;
    activate(): Promise<unknown>;
  }

  interface FoundryActors extends Iterable<FoundryActor> {
    get(id: string): FoundryActor | undefined;
  }

  /** Context passed to a CONFIG.queries handler; `user` is the authenticated sender. */
  interface QueryContext {
    readonly user: FoundryUser;
    readonly timeout?: number;
  }

  interface ApplicationV2Instance {
    readonly element: HTMLElement;
    readonly rendered: boolean;
    render(options?: boolean | object): Promise<unknown>;
    close(options?: object): Promise<unknown>;
    bringToFront(): void;
    _renderHTML(context: object, options: object): Promise<unknown>;
    _replaceHTML(result: unknown, content: HTMLElement, options: object): void;
  }
  type ApplicationV2Class = new (options?: object) => ApplicationV2Instance;

  /** V14 sidebar tabs (client/applications/sidebar). */
  interface SidebarTabDescriptor {
    readonly tooltip?: string;
    readonly icon?: string;
    readonly gmOnly?: boolean;
    readonly documentName?: string;
  }
  interface AbstractSidebarTabInstance extends ApplicationV2Instance {
    _canRender(options: object): boolean | undefined;
    _replaceHTML(result: unknown, content: HTMLElement, options?: object): void;
  }
  interface AbstractSidebarTabClass {
    new (options?: object): AbstractSidebarTabInstance;
    tabName: string;
    DEFAULT_OPTIONS: object;
  }

  interface ActorSheetV2Instance extends ApplicationV2Instance {
    readonly document: FoundryActor;
    _prepareContext(options: object): Promise<Record<string, unknown>>;
  }
  type ActorSheetV2Class = new (options?: object) => ActorSheetV2Instance;

  type TypeDataModelClass = new (data?: object, options?: object) => object;
  type DataFieldClass = new (options?: object) => object;

  const game: {
    readonly user: FoundryUser;
    readonly users: FoundryUsers;
    readonly actors: FoundryActors;
    readonly scenes: Iterable<FoundryScene>;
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
    ui: Record<string, unknown>;
    Actor: { dataModels: Record<string, TypeDataModelClass> };
  };

  const CONST: {
    readonly DOCUMENT_OWNERSHIP_LEVELS: { readonly NONE: 0; readonly LIMITED: 1; readonly OBSERVER: 2; readonly OWNER: 3 };
  };

  const Actor: {
    create(data: Record<string, unknown>, operation?: object): Promise<FoundryActor | undefined>;
  };

  const Scene: {
    create(data: Record<string, unknown>): Promise<FoundryScene | undefined>;
  };

  const ChatMessage: {
    create(data: Record<string, unknown>): Promise<unknown>;
  };

  const ui: {
    notifications: { info(message: string): void; warn(message: string): void; error(message: string): void };
    [app: string]: unknown;
  };

  const foundry: {
    abstract: { TypeDataModel: TypeDataModelClass };
    data: { fields: { StringField: DataFieldClass } };
    applications: {
      api: {
        ApplicationV2: ApplicationV2Class;
        HandlebarsApplicationMixin(base: ActorSheetV2Class): ActorSheetV2Class;
      };
      sheets: { ActorSheetV2: ActorSheetV2Class };
      sidebar: { AbstractSidebarTab: AbstractSidebarTabClass; Sidebar: { TABS: Record<string, SidebarTabDescriptor> } };
    };
    documents: {
      collections: { Actors: { registerSheet(scope: string, sheet: ActorSheetV2Class, options: object): void } };
    };
    utils: { randomID(): string };
  };
}

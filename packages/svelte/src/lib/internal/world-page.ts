import { getContext, setContext } from 'svelte';

/** What a page that is open inside an `IslandWorld` can know about what is around it. */
export interface WorldPage {
  /** Address of the model that stands next to the page, to be turned there. */
  readonly model: string | undefined;
}

const KEY = Symbol('world-page');

export const setWorldPage = (page: WorldPage) => setContext(KEY, page);
/** Nothing on an ordinary page. */
export const getWorldPage = () => getContext<WorldPage | undefined>(KEY);

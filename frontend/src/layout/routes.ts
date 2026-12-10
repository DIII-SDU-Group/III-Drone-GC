// Every operator page has its own URL, so a reload stays on the page and the
// browser's back and forward buttons move between pages. The frontend server
// answers every page path with the app (history fallback, see nginx.conf).

export type AppPage =
  | "mission"
  | "dashboard"
  | "runtime"
  | "flight"
  | "operations"
  | "payload"
  | "perception"
  | "configuration"
  | "flight-data"
  | "logs"
  | "map";

// The start page.
export const DEFAULT_PAGE: AppPage = "dashboard";

const PAGE_PATHS: Record<AppPage, string> = {
  dashboard: "/",
  mission: "/mission",
  payload: "/payload",
  perception: "/perception",
  configuration: "/configuration",
  "flight-data": "/flight-data",
  logs: "/logs",
  map: "/map",
  flight: "/flight",
  operations: "/custom-operations",
  runtime: "/runtime",
};

// Older or hand-typed spellings that name a page.
const PATH_ALIASES: Record<string, AppPage> = {
  "/dashboard": "dashboard",
  "/operations": "operations",
};

function basePath(): string {
  const base = import.meta.env.BASE_URL ?? "/";
  return base.endsWith("/") ? base.slice(0, -1) : base;
}

export function pathForPage(page: AppPage): string {
  return `${basePath()}${PAGE_PATHS[page]}` || "/";
}

// The page a path names, or null for a path that names none.
export function pageForPath(pathname: string): AppPage | null {
  const base = basePath();
  let path = base && pathname.startsWith(base) ? pathname.slice(base.length) : pathname;
  if (path.length > 1 && path.endsWith("/")) {
    path = path.slice(0, -1);
  }
  if (path === "") {
    path = "/";
  }
  const page = (Object.keys(PAGE_PATHS) as AppPage[]).find((candidate) => PAGE_PATHS[candidate] === path);
  return page ?? PATH_ALIASES[path] ?? null;
}

export function pageFromLocation(): AppPage {
  return pageForPath(globalThis.location?.pathname ?? "/") ?? DEFAULT_PAGE;
}

// Rewrites an alias or an unknown path to the shown page's own URL, without
// adding a history entry.
export function canonicalizeLocation(page: AppPage) {
  const target = pathForPage(page);
  if (globalThis.location && globalThis.location.pathname !== target) {
    globalThis.history?.replaceState(globalThis.history.state, "", `${target}${globalThis.location.search}${globalThis.location.hash}`);
  }
}

// A new history entry for the page, unless the URL already shows it.
export function pushPage(page: AppPage) {
  const target = pathForPage(page);
  if (globalThis.location && globalThis.location.pathname !== target) {
    globalThis.history?.pushState(null, "", target);
  }
}

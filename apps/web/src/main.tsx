import { decodeMapState, encodeMapState, type MapState, mapStateSchema } from "@meridian/contracts";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Explorer } from "./features/explorer/Explorer";
import { hasWebGL2 } from "./features/map/webgl";
import { SnapshotRoute } from "./features/snapshots/SnapshotRoute";
import "./styles.css";

const rootRoute = createRootRoute({ component: Outlet });

function ExplorerRoute() {
  const state = explorerRoute.useSearch();
  if (!hasWebGL2()) {
    return (
      <main className="grid h-dvh place-items-center p-6 text-center">
        <p>This map needs WebGL 2, which this browser or device does not provide.</p>
      </main>
    );
  }
  return <Explorer state={state} />;
}

const explorerRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  validateSearch: (search: Record<string, unknown>): MapState => mapStateSchema.parse(search),
  component: ExplorerRoute,
});

const snapshotRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/s/$id",
  component: function SnapshotPage() {
    return <SnapshotRoute id={snapshotRoute.useParams().id} />;
  },
});

const router = createRouter({
  routeTree: rootRoute.addChildren([explorerRoute, snapshotRoute]),
  parseSearch: (searchStr) => decodeMapState(searchStr).state,
  stringifySearch: (search) => {
    const parsed = mapStateSchema.safeParse(search);
    return parsed.success ? `?${encodeMapState(parsed.data)}` : "";
  },
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 2, refetchOnWindowFocus: false } },
});

const rootElement = document.getElementById("root");
if (!rootElement) throw new Error("Missing #root element");

createRoot(rootElement).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);

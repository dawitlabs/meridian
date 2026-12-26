import { encodeMapState, mapStateSchema } from "@meridian/contracts";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useEffect } from "react";
import { z } from "zod";

const responseSchema = z.object({ state: mapStateSchema });

type SnapshotResult =
  | { kind: "found"; search: string }
  | { kind: "expired" }
  | { kind: "missing" }
  | { kind: "unreadable" };

async function fetchSnapshot(id: string, signal: AbortSignal): Promise<SnapshotResult> {
  const response = await fetch(`/api/snapshots/${encodeURIComponent(id)}`, { signal });
  if (response.status === 404) return { kind: "missing" };
  if (response.status === 410) return { kind: "expired" };
  if (!response.ok) throw new Error(`Snapshot request failed with HTTP ${response.status}`);
  const parsed = responseSchema.safeParse(await response.json());
  if (!parsed.success) return { kind: "unreadable" };
  return { kind: "found", search: encodeMapState(parsed.data.state) };
}

const MESSAGES: Record<Exclude<SnapshotResult["kind"], "found">, string> = {
  expired: "This shared map has expired.",
  missing: "This shared map does not exist.",
  unreadable: "This shared map was saved in a format this version cannot read.",
};

export function SnapshotRoute({ id }: { id: string }) {
  const router = useRouter();
  const query = useQuery({
    queryKey: ["snapshot", id],
    queryFn: ({ signal }) => fetchSnapshot(id, signal),
    staleTime: Number.POSITIVE_INFINITY,
  });

  useEffect(() => {
    if (query.data?.kind === "found") router.history.replace(`/?${query.data.search}`);
  }, [query.data, router]);

  const message = query.isError
    ? "The shared map could not be loaded. Check your connection and try again."
    : query.data && query.data.kind !== "found"
      ? MESSAGES[query.data.kind]
      : null;

  return (
    <main className="grid h-dvh place-items-center p-6 text-center">
      {message ? (
        <div role="alert" className="space-y-3">
          <p>{message}</p>
          <div className="flex justify-center gap-4">
            {query.isError && (
              <button type="button" className="underline" onClick={() => void query.refetch()}>
                Try again
              </button>
            )}
            <a className="underline" href="/">
              Open the map
            </a>
          </div>
        </div>
      ) : (
        <p role="status">Opening shared map…</p>
      )}
    </main>
  );
}

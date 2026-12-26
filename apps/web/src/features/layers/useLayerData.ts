import { populationResolutionForZoom } from "@meridian/contracts";
import { useQueries, useQuery } from "@tanstack/react-query";
import { type Earthquake, fetchEarthquakes } from "./earthquakes";
import {
  fetchManifest,
  fetchPopulationFile,
  filesForView,
  type PopulationCell,
} from "./population";
import type { Viewport } from "./viewport";

export type LayerStatus =
  { kind: "loading" } | { kind: "ready" } | { kind: "failed"; reason: string; retry: () => void };

const FIVE_MINUTES = 300_000;

function reasonOf(error: unknown): string {
  return error instanceof Error ? error.message : "Unknown error";
}

export function usePopulation(viewport: Viewport | null, enabled: boolean) {
  const manifest = useQuery({
    queryKey: ["population", "manifest"],
    queryFn: ({ signal }) => fetchManifest(signal),
    staleTime: Number.POSITIVE_INFINITY,
    enabled,
  });
  const resolution = viewport ? populationResolutionForZoom(viewport.zoom) : 4;
  const paths = manifest.data && viewport ? filesForView(manifest.data, resolution, viewport) : [];
  const files = useQueries({
    queries: paths.map((path) => ({
      queryKey: ["population", "file", path],
      queryFn: ({ signal }: { signal: AbortSignal }) => fetchPopulationFile(path, signal),
      staleTime: Number.POSITIVE_INFINITY,
      gcTime: FIVE_MINUTES,
      enabled,
    })),
    combine: (results) => ({
      results,
      data: results.flatMap((result): PopulationCell[] => result.data ?? []),
    }),
  });

  const data = files.data;
  const failed = [manifest, ...files.results].find((query) => query.isError);
  const status: LayerStatus = failed
    ? {
        kind: "failed",
        reason: reasonOf(failed.error),
        retry: () => {
          void manifest.refetch();
          for (const file of files.results) if (file.isError) void file.refetch();
        },
      }
    : manifest.isPending || files.results.some((file) => file.isPending)
      ? { kind: "loading" }
      : { kind: "ready" };
  const max = manifest.data?.maxCellPopulation[String(resolution)] ?? 1;
  return { data, max, resolution, status };
}

export function useEarthquakes(enabled: boolean) {
  const query = useQuery<Earthquake[]>({
    queryKey: ["earthquakes"],
    queryFn: ({ signal }) => fetchEarthquakes(signal),
    staleTime: FIVE_MINUTES,
    refetchInterval: FIVE_MINUTES,
    enabled,
  });
  const status: LayerStatus = query.isError
    ? { kind: "failed", reason: reasonOf(query.error), retry: () => void query.refetch() }
    : query.isPending
      ? { kind: "loading" }
      : { kind: "ready" };
  return { data: query.data ?? [], status };
}

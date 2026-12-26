import type { LayerId, MapState, UrlIssue } from "@meridian/contracts";
import type { LayerStatus } from "../layers/useLayerData";
import type { MapEngine } from "../map/useMapEngine";

// Engineering spike controls only: the product UI waits for the visual direction to be picked.
export function DevPanel(props: {
  state: MapState;
  issues: UrlIssue[];
  engine: MapEngine;
  statuses: Record<LayerId, LayerStatus>;
  renderErrors: Partial<Record<string, string>>;
  resolution: number;
  onChange: (next: (current: MapState) => MapState, options: { replace: boolean }) => void;
  onClearRenderError: (id: string) => void;
}) {
  const { state, onChange } = props;
  const toggle = (id: LayerId) =>
    onChange(
      (current) => ({
        ...current,
        layers: current.layers.map((layer) =>
          layer.id === id ? { ...layer, visible: !layer.visible } : layer,
        ),
      }),
      { replace: false },
    );

  return (
    <section
      aria-label="Spike controls"
      className="absolute top-2 left-2 max-w-80 space-y-2 rounded bg-white/90 p-3 font-mono text-xs text-black"
    >
      <p data-testid="engine-status">
        engine: {props.engine.status}
        {props.engine.basemapFailed ? " · basemap failed" : ""} · h3 r{props.resolution}
      </p>
      {props.issues.length > 0 && (
        <p role="status" data-testid="url-issues">
          Link adjusted: {props.issues.map((issue) => `${issue.code} (${issue.param})`).join(", ")}
        </p>
      )}
      <ul className="space-y-1">
        {state.layers.map((layer) => {
          const status = props.statuses[layer.id];
          const renderError = props.renderErrors[layer.id];
          return (
            <li key={layer.id} data-testid={`layer-${layer.id}`} data-status={status.kind}>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={layer.visible} onChange={() => toggle(layer.id)} />
                {layer.id} · {status.kind}
              </label>
              {status.kind === "failed" && (
                <button type="button" className="underline" onClick={status.retry}>
                  retry ({status.reason})
                </button>
              )}
              {renderError && (
                <button
                  type="button"
                  className="underline"
                  onClick={() => props.onClearRenderError(layer.id)}
                >
                  render failed, retry
                </button>
              )}
            </li>
          );
        })}
      </ul>
      <div className="flex gap-2">
        <button
          type="button"
          className="underline"
          onClick={() =>
            onChange(
              (current) => ({
                ...current,
                projection: current.projection === "globe" ? "mercator" : "globe",
              }),
              { replace: false },
            )
          }
        >
          {state.projection === "globe" ? "flat" : "globe"}
        </button>
        <button
          type="button"
          className="underline"
          onClick={() =>
            onChange(
              (current) => ({ ...current, basemap: current.basemap === "dark" ? "light" : "dark" }),
              { replace: false },
            )
          }
        >
          {state.basemap === "dark" ? "light" : "dark"}
        </button>
      </div>
    </section>
  );
}

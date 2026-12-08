import { useEffect, useRef, useState, type CSSProperties, type ReactElement } from "react";
import {
  applyWindowGlassStrength,
  loadWindowGlassAreas,
  loadWindowGlassStrength,
  WINDOW_GLASS_AREAS,
  windowGlassAreaStrengths,
} from "../../features/settings/model/appearance";
import {
  areaField,
  GLASS_POINTS,
  glassBlurPx,
  glassLevels,
  glassMaskAlphas,
  loadGlassMode,
  loadGlassPoints,
  screenField,
  subscribeGlassChange,
  type GlassBox,
  type GlassField as Field,
  type GlassPoint,
} from "../../features/settings/model/glassField";

const COLS = 64;
/** How far an area's edge fades into its neighbour, as a share of the width. */
const AREA_FEATHER = 0.08;

type Layer = { blur: number; mask: string };
type FieldState = { mid: Layer; high: Layer; tint: string } | null;

export function glassMaskUrl(alphas: Float32Array, cols: number, rows: number): string {
  const canvas = document.createElement("canvas");
  canvas.width = cols;
  canvas.height = rows;
  const context = canvas.getContext("2d");
  if (!context) return "none";
  const image = context.createImageData(cols, rows);
  for (let index = 0; index < alphas.length; index += 1) {
    image.data[index * 4 + 3] = Math.round(alphas[index] * 255);
  }
  context.putImageData(image, 0, 0);
  return `url(${canvas.toDataURL("image/png")})`;
}

/** The largest visible element matching `selector` inside `shell`. */
function largest(shell: Element, selector: string): Element | null {
  let best: Element | null = null;
  let bestArea = 0;
  for (const element of shell.querySelectorAll(selector)) {
    const rect = element.getBoundingClientRect();
    const area = rect.width * rect.height;
    if (area > bestArea) {
      best = element;
      bestArea = area;
    }
  }
  return best;
}

const AREA_SELECTORS = {
  main: ".body-glass",
  sidebar: ".sidebar-glass",
  cards: ".inset-card",
} as const;

/**
 * Fork (L-483): Glass by area / by screen over a custom wallpaper. Draws the
 * glass strength map as a tint layer and two extra-blurred copies of the
 * wallpaper that fade in where the map is stronger, so stronger and weaker
 * glass melt into each other instead of meeting at a straight edge. Off (no
 * layers, no cost) while the glass is even, without a wallpaper, and for
 * areas over a video (those keep each surface's own blur).
 */
export function GlassField(): ReactElement | null {
  const root = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<FieldState>(null);
  const wasActive = useRef(false);

  useEffect(() => {
    const html = document.documentElement;
    let frame = 0;
    const observed = new Set<Element>();
    const resize =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => schedule());

    const compute = () => {
      frame = 0;
      const shell = root.current?.parentElement ?? null;
      const mode = loadGlassMode();
      const strength = loadWindowGlassStrength();
      const video = html.classList.contains("has-wallpaper-video");
      const wallpaper =
        html.classList.contains("is-windows") && html.classList.contains("has-app-wallpaper");
      const areas = loadWindowGlassAreas();
      const points = loadGlassPoints();
      const custom =
        mode === "area"
          ? WINDOW_GLASS_AREAS.some((area) => areas[area] != null) && !video
          : GLASS_POINTS.some((point) => points[point] != null);
      const active = Boolean(shell) && wallpaper && custom;

      if (!active || !shell) {
        if (html.classList.contains("glass-field")) html.classList.remove("glass-field");
        setState(null);
        if (wasActive.current) {
          wasActive.current = false;
          // Puts back the even wallpaper blur and the surfaces' own glass.
          applyWindowGlassStrength(strength);
        }
        return;
      }

      const box = shell.getBoundingClientRect();
      if (box.width < 1 || box.height < 1) return;
      const rows = Math.max(16, Math.round((COLS * box.height) / box.width));
      let field: Field;
      if (mode === "screen") {
        const values = {} as Record<GlassPoint, number>;
        for (const point of GLASS_POINTS) values[point] = points[point] ?? strength;
        field = screenField(values, COLS, rows);
      } else {
        const strengths = windowGlassAreaStrengths(strength, areas);
        const layers: { box: GlassBox; strength: number }[] = [];
        for (const area of ["main", "sidebar", "cards"] as const) {
          const element = largest(shell, AREA_SELECTORS[area]);
          if (!element) continue;
          if (resize && !observed.has(element)) {
            observed.add(element);
            resize.observe(element);
          }
          const rect = element.getBoundingClientRect();
          layers.push({
            box: {
              left: (rect.left - box.left) / box.width,
              right: (rect.right - box.left) / box.width,
              top: (rect.top - box.top) / box.height,
              bottom: (rect.bottom - box.top) / box.height,
            },
            strength: strengths[area],
          });
        }
        field = areaField(strength, layers, COLS, rows, AREA_FEATHER, box.height / box.width);
      }

      const levels = glassLevels(field);
      const alphas = glassMaskAlphas(field, levels);
      // Guarded: re-adding a class still counts as a change for the observer.
      if (!html.classList.contains("glass-field")) html.classList.add("glass-field");
      wasActive.current = true;
      // The wallpaper itself takes the weakest blur; every layer shares the
      // strongest zoom so the copies line up and their blurred edges stay hidden.
      html.style.setProperty("--window-wallpaper-blur", `${glassBlurPx(levels.low)}px`);
      html.style.setProperty("--window-wallpaper-scale", String(1 + levels.high * 0.0005));
      setState({
        mid: { blur: glassBlurPx(levels.mid), mask: glassMaskUrl(alphas.mid, COLS, rows) },
        high: { blur: glassBlurPx(levels.high), mask: glassMaskUrl(alphas.high, COLS, rows) },
        tint: glassMaskUrl(alphas.tint, COLS, rows),
      });
    };

    const schedule = () => {
      if (frame) return;
      frame = requestAnimationFrame(compute);
    };

    const classes = new MutationObserver(schedule);
    classes.observe(html, { attributes: true, attributeFilter: ["class"] });
    const unsubscribe = subscribeGlassChange(schedule);
    const shell = root.current?.parentElement;
    if (shell && resize) resize.observe(shell);
    window.addEventListener("resize", schedule);
    schedule();
    return () => {
      if (frame) cancelAnimationFrame(frame);
      classes.disconnect();
      unsubscribe();
      resize?.disconnect();
      window.removeEventListener("resize", schedule);
      html.classList.remove("glass-field");
    };
  }, []);

  const masked = (mask: string): CSSProperties => ({
    maskImage: mask,
    WebkitMaskImage: mask,
  });

  return (
    <div ref={root} className="app-glass-field" aria-hidden="true" data-glass-field>
      {state ? (
        <>
          {state.mid.blur > 0 ? (
            <div
              className="app-glass-field-blur"
              style={{ filter: `blur(${state.mid.blur}px)`, ...masked(state.mid.mask) }}
            />
          ) : null}
          {state.high.blur > 0 ? (
            <div
              className="app-glass-field-blur"
              style={{ filter: `blur(${state.high.blur}px)`, ...masked(state.high.mask) }}
            />
          ) : null}
          <div className="app-glass-field-tint" style={masked(state.tint)} />
        </>
      ) : null}
    </div>
  );
}

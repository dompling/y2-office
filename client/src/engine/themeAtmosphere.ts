export type SceneTheme = "light" | "dark";

export interface AtmosphereProfile {
  theme: SceneTheme;
  background: number;
  fogColor: number;
  fogDensity: number;
  skyTop: number;
  skyHorizon: number;
  skyBottom: number;
  waterInner: number;
  waterOuter: number;
  plinthColor: number;
  plinthStepColor: number;
  brassTrimColor: number;
}

/** Parse `?surroundings=0|1` flag. Defaults to enabled (`true`) unless explicitly disabled. */
export function resolveSurroundingsEnabled(search?: string): boolean {
  if (!search) return true;
  try {
    const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
    const value = params.get("surroundings");
    if (value === "0" || value === "false" || value === "off") return false;
    return true;
  } catch {
    return true;
  }
}

export function resolveSceneTheme(raw?: string | null): SceneTheme {
  return raw === "dark" ? "dark" : "light";
}

/** Harmonized day/night 3D atmosphere aligned with Y2 brand colors:
 * Deep Emerald #0A211D, Mint #1DE9B6, Brushed Brass #DFB36A. */
export function getThemeAtmosphere(mapId: string, theme: SceneTheme): AtmosphereProfile {
  const isIsland = mapId === "qingyu-island";

  if (isIsland) {
    if (theme === "dark") {
      return {
        theme,
        background: 0x09171c,
        fogColor: 0x0a1c21,
        fogDensity: 0.012,
        skyTop: 0x08131a,
        skyHorizon: 0x113136,
        skyBottom: 0x0a211d,
        waterInner: 0x136a66,
        waterOuter: 0x071a1c,
        plinthColor: 0x0a211d,
        plinthStepColor: 0x102924,
        brassTrimColor: 0xd4a254,
      };
    }
    return {
      theme,
      background: 0xb4dce0,
      fogColor: 0xc2e2e3,
      fogDensity: 0.0085,
      skyTop: 0x67aecf,
      skyHorizon: 0xd6ece9,
      skyBottom: 0xa8d5d3,
      waterInner: 0x3ec6b8,
      waterOuter: 0x185c68,
      plinthColor: 0x0a211d,
      plinthStepColor: 0xdfdbd3,
      brassTrimColor: 0xdfb36a,
    };
  }

  // Default: Y2 two-floor office (architectural diorama)
  if (theme === "dark") {
    return {
      theme,
      background: 0x0d1615,
      fogColor: 0x0f1b19,
      fogDensity: 0.011,
      skyTop: 0x08100f,
      skyHorizon: 0x162925,
      skyBottom: 0x0a211d,
      waterInner: 0x163832,
      waterOuter: 0x0a1916,
      plinthColor: 0x0a211d,
      plinthStepColor: 0x162925,
      brassTrimColor: 0xd4a254,
    };
  }
  return {
    theme,
    background: 0xe9e4dc,
    fogColor: 0xece7df,
    fogDensity: 0.0075,
    skyTop: 0xc9d8d3,
    skyHorizon: 0xf2efe9,
    skyBottom: 0xdcd6cb,
    waterInner: 0x35b8a3,
    waterOuter: 0x0a211d,
    plinthColor: 0x0a211d,
    plinthStepColor: 0xdfdbd3,
    brassTrimColor: 0xdfb36a,
  };
}

// Selected values live in the profile. Effective quality is per device
// and per frame budget, so a slow session never rewrites these preferences.
export const QUALITIES = ['auto', 'low', 'medium', 'high'];
export const SIZES = [0, 540, 720, 900, 1080];
export const DETAIL = ['reflection', 'shadow', 'snow', 'cars'];

export function videoSettings(raw = {}) {
  const options = {
    resolution: SIZES.includes(raw?.resolution) ? raw.resolution : 0,
    fps: raw?.fps === true,
  };
  for (const key of DETAIL) {
    const value = raw?.[key];
    options[key] = [0, 1, 2].includes(value) ? value : -1;
  }
  return options;
}
export function usePreset(settings, quality) {
  if (!QUALITIES.includes(quality)) return;
  settings.quality = quality;
  settings.video = videoSettings({ fps: settings.video?.fps });
}

export function renderPlan(video, tier, auto) {
  const { resolution, reflection, shadow, snow, cars } = videoSettings(video);
  // In Auto a manual resolution is an upper bound. Never jump back
  // to a full 1080p target when overload has forced the lowest tier.
  const limit = auto ? Math.min(resolution, [540, 900, 1080][tier]) : resolution;
  const plan = { resolution: limit, reflection, shadow, snow, cars };
  for (const key of DETAIL) {
    if (plan[key] === -1) plan[key] = tier;
    // In auto mode the override limits the cost of the selected effect.
    // Always honour the requested car detail during a close tandem.
    else if (auto && key !== 'cars') plan[key] = Math.min(plan[key], tier);
  }
  return plan;
}

// Fit either device orientation inside the chosen 16:9 pixel budget. Keep
// the aspect ratio of the actual screen, including ultra-wide phones.
export function sceneRatio(w, h, dpr, tier, autoPhone, resolution, scale = 1) {
  let cap = [0.84e6, 1.62e6, autoPhone ? 1.94e6 : 3.38e6][tier];
  let ratio = Math.min(
    Math.max(dpr, [1, 1.09, 1.36][tier]),
    [1.22, 1.83, autoPhone ? 2.08 : 2.35][tier],
    Math.sqrt(cap / (w * h))
  );
  if (resolution) {
    const width = Math.round((resolution * 16) / 9);
    const fit = Math.min(width / Math.max(w, h), resolution / Math.min(w, h));
    cap = width * resolution;
    ratio = fit;
  }
  // Keep even an external display within the pixel cap.
  return { ratio: Math.max(Math.min(0.55, ratio), ratio * scale), cap };
}

// The player and the closest tandem car always keep the detailed shell.
// Additional neighbours scale with hardware. Distant cars remain visible.
export const CROWD_DETAIL = [2, 4, 7];

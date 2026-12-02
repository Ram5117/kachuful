export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

export function animateWithWillChange(
  el: HTMLElement | null | undefined,
  keyframes: Keyframe[],
  options: KeyframeAnimationOptions
): Animation | null {
  if (!el || typeof el.animate !== 'function') return null;

  el.style.willChange = 'transform, opacity';
  try {
    const anim = el.animate(keyframes, options);
    const cleanup = () => {
      el.style.willChange = '';
    };
    anim.finished.then(cleanup, cleanup);
    return anim;
  } catch {
    el.style.willChange = '';
    return null;
  }
}

/**
 * Pure FLIP translation (+ optional opacity fade under reduced motion).
 * Never scales or changes element width/height.
 */
export function animateFlipTranslate(
  el: HTMLElement | null | undefined,
  fromRect: DOMRect | null | undefined,
  durationMs: number,
  easing = 'cubic-bezier(0.22, 1, 0.36, 1)',
  fadeFromOpacity?: number
): Animation | null {
  if (!el || !fromRect) return null;

  if (prefersReducedMotion()) {
    return animateWithWillChange(
      el,
      [{ opacity: fadeFromOpacity ?? 0.2 }, { opacity: 1 }],
      { duration: 100, easing: 'ease-out', fill: 'none' }
    );
  }

  const toRect = el.getBoundingClientRect();
  const fromCx = fromRect.left + fromRect.width / 2;
  const fromCy = fromRect.top + fromRect.height / 2;
  const toCx = toRect.left + toRect.width / 2;
  const toCy = toRect.top + toRect.height / 2;

  const dx = fromCx - toCx;
  const dy = fromCy - toCy;
  if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return null;

  const startOpacity = fadeFromOpacity ?? 1;
  return animateWithWillChange(
    el,
    [
      { transform: `translate(${dx}px, ${dy}px)`, opacity: startOpacity },
      { transform: 'translate(0px, 0px)', opacity: 1 },
    ],
    { duration: durationMs, easing, fill: 'none' }
  );
}

/**
 * Sweeps all trick cards together toward the winner's avatar using ease-in
 * and fading out over the last third of the movement. Zero scale changes.
 */
export function animateTrickSweep(
  elements: HTMLElement[],
  targetRect: DOMRect | null | undefined,
  durationMs = 850
): Animation[] {
  const anims: Animation[] = [];
  if (elements.length === 0) return anims;

  if (prefersReducedMotion() || !targetRect) {
    for (const el of elements) {
      const a = animateWithWillChange(
        el,
        [{ opacity: 1 }, { opacity: 0 }],
        { duration: 100, easing: 'ease-out', fill: 'forwards' }
      );
      if (a) anims.push(a);
    }
    return anims;
  }

  const targetCx = targetRect.left + targetRect.width / 2;
  const targetCy = targetRect.top + targetRect.height / 2;

  for (const el of elements) {
    const r = el.getBoundingClientRect();
    const dx = targetCx - (r.left + r.width / 2);
    const dy = targetCy - (r.top + r.height / 2);

    const a = animateWithWillChange(
      el,
      [
        { transform: 'translate(0px, 0px)', opacity: 1, offset: 0 },
        {
          transform: `translate(${dx * 0.66}px, ${dy * 0.66}px)`,
          opacity: 1,
          offset: 0.66,
        },
        { transform: `translate(${dx}px, ${dy}px)`, opacity: 0, offset: 1 },
      ],
      {
        duration: durationMs,
        easing: 'cubic-bezier(0.55, 0.055, 0.675, 0.19)',
        fill: 'forwards',
      }
    );
    if (a) anims.push(a);
  }

  return anims;
}

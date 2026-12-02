/**
 * Captures live rendered pixels of cross-origin Desmos cards from the active browser tab
 * using getDisplayMedia (preferCurrentTab: true) and crops each card cleanly by DOM rect.
 */
export async function captureLiveDesmosSnapshots(
  targets: { id: string; rect: DOMRect }[]
): Promise<Map<string, string>> {
  const results = new Map<string, string>();
  if (targets.length === 0) return results;
  if (!navigator.mediaDevices || typeof navigator.mediaDevices.getDisplayMedia !== 'function') {
    throw new Error('Tab capture is not supported in this browser.');
  }

  const stream = await navigator.mediaDevices.getDisplayMedia({
    video: {
      displaySurface: 'browser',
    },
    preferCurrentTab: true,
    selfBrowserSurface: 'include',
  } as DisplayMediaStreamOptions);

  try {
    const video = document.createElement('video');
    video.srcObject = stream;
    video.muted = true;
    await video.play();
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

    const vw = video.videoWidth;
    const vh = video.videoHeight;
    if (!vw || !vh) return results;

    const fullCanvas = document.createElement('canvas');
    fullCanvas.width = vw;
    fullCanvas.height = vh;
    const fctx = fullCanvas.getContext('2d');
    if (!fctx) return results;
    fctx.drawImage(video, 0, 0, vw, vh);

    const scaleX = vw / Math.max(1, window.innerWidth);
    const scaleY = vh / Math.max(1, window.innerHeight);

    for (const t of targets) {
      const sx = Math.max(0, Math.round(t.rect.left * scaleX));
      const sy = Math.max(0, Math.round(t.rect.top * scaleY));
      const sw = Math.max(1, Math.min(vw - sx, Math.round(t.rect.width * scaleX)));
      const sh = Math.max(1, Math.min(vh - sy, Math.round(t.rect.height * scaleY)));
      if (sw < 20 || sh < 20) continue;

      const cropCanvas = document.createElement('canvas');
      cropCanvas.width = sw;
      cropCanvas.height = sh;
      const cctx = cropCanvas.getContext('2d');
      if (!cctx) continue;
      cctx.drawImage(fullCanvas, sx, sy, sw, sh, 0, 0, sw, sh);
      results.set(t.id, cropCanvas.toDataURL('image/png'));
    }
  } finally {
    stream.getTracks().forEach((tr) => tr.stop());
  }

  return results;
}

export async function captureSingleDesmosCard(id: string): Promise<string | null> {
  const el = document.querySelector(`[data-desmos-body-id="${id}"]`) as HTMLElement | null;
  if (!el) return null;
  const rect = el.getBoundingClientRect();
  if (rect.width < 20 || rect.height < 20) return null;
  const map = await captureLiveDesmosSnapshots([{ id, rect }]);
  return map.get(id) ?? null;
}

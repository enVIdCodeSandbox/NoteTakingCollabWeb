/**
 * Captures live rendered pixels of cross-origin Desmos cards from the active browser tab
 * using getDisplayMedia (preferCurrentTab: true) and crops each card cleanly by DOM rect.
 */
async function openTabCaptureStream(): Promise<MediaStream> {
  if (!navigator.mediaDevices || typeof navigator.mediaDevices.getDisplayMedia !== 'function') {
    throw new Error('Tab capture is not supported in this browser.');
  }
  return navigator.mediaDevices.getDisplayMedia({
    video: {
      displaySurface: 'browser',
    },
    preferCurrentTab: true,
    selfBrowserSurface: 'include',
  } as DisplayMediaStreamOptions);
}

async function prepareVideoFrameSource(stream: MediaStream): Promise<HTMLVideoElement | null> {
  const video = document.createElement('video');
  video.srcObject = stream;
  video.muted = true;
  await video.play();
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  if (!video.videoWidth || !video.videoHeight) return null;
  return video;
}

function cropRectFromVideo(video: HTMLVideoElement, rect: DOMRect): string | null {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) return null;

  const scaleX = vw / Math.max(1, window.innerWidth);
  const scaleY = vh / Math.max(1, window.innerHeight);

  const sx = Math.max(0, Math.round(rect.left * scaleX));
  const sy = Math.max(0, Math.round(rect.top * scaleY));
  const sw = Math.max(1, Math.min(vw - sx, Math.round(rect.width * scaleX)));
  const sh = Math.max(1, Math.min(vh - sy, Math.round(rect.height * scaleY)));
  if (sw < 20 || sh < 20) return null;

  const cropCanvas = document.createElement('canvas');
  cropCanvas.width = sw;
  cropCanvas.height = sh;
  const cctx = cropCanvas.getContext('2d');
  if (!cctx) return null;
  cctx.drawImage(video, sx, sy, sw, sh, 0, 0, sw, sh);
  return cropCanvas.toDataURL('image/png');
}

export async function captureSingleDesmosCard(id: string): Promise<string | null> {
  const el = document.querySelector(`[data-desmos-body-id="${id}"]`) as HTMLElement | null;
  if (!el) return null;
  const rect = el.getBoundingClientRect();
  if (rect.width < 20 || rect.height < 20) return null;

  const stream = await openTabCaptureStream();
  try {
    const video = await prepareVideoFrameSource(stream);
    if (!video) return null;
    return cropRectFromVideo(video, rect);
  } finally {
    stream.getTracks().forEach((tr) => tr.stop());
  }
}

function isRectComfortablyVisible(rect: DOMRect): boolean {
  return (
    rect.width >= 20 &&
    rect.height >= 20 &&
    rect.left >= 0 &&
    rect.top >= 0 &&
    rect.right <= window.innerWidth &&
    rect.bottom <= window.innerHeight
  );
}

/**
 * Captures snapshots for all requested Desmos card IDs in a single tab-capture session,
 * optionally panning off-screen cards into view before reading their DOM pixels.
 */
export async function captureMultipleDesmosCards(
  ids: string[],
  options: {
    panToCard?: (id: string) => Promise<void>;
    restoreViewport?: () => Promise<void>;
  } = {}
): Promise<Record<string, string>> {
  const results: Record<string, string> = {};
  if (ids.length === 0) return results;

  const stream = await openTabCaptureStream();
  let panned = false;
  try {
    const video = await prepareVideoFrameSource(stream);
    if (!video) return results;

    for (const id of ids) {
      let el = document.querySelector(`[data-desmos-body-id="${id}"]`) as HTMLElement | null;
      let rect = el?.getBoundingClientRect() ?? null;

      if ((!rect || !isRectComfortablyVisible(rect)) && options.panToCard) {
        await options.panToCard(id);
        panned = true;
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        el = document.querySelector(`[data-desmos-body-id="${id}"]`) as HTMLElement | null;
        rect = el?.getBoundingClientRect() ?? null;
      }

      if (rect && rect.width >= 20 && rect.height >= 20) {
        const snap = cropRectFromVideo(video, rect);
        if (snap) results[id] = snap;
      }
    }
  } finally {
    stream.getTracks().forEach((tr) => tr.stop());
    if (panned && options.restoreViewport) {
      await options.restoreViewport().catch(() => {});
    }
  }

  return results;
}

const PREFIX = 'myworld.besttime.';

export function loadBestTime(trackId: string): number | null {
  const raw = localStorage.getItem(PREFIX + trackId);
  if (!raw) return null;
  const value = parseFloat(raw);
  return Number.isFinite(value) ? value : null;
}

export function saveBestTime(trackId: string, seconds: number): void {
  localStorage.setItem(PREFIX + trackId, seconds.toString());
}

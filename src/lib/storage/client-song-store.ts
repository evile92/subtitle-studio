import type { SongJob } from '@/types/song';

const SONG_JOBS_STORAGE_KEY = 'subtitle_studio_song_jobs_v1';
const MAX_STORED_SONGS = 25;

const EMPTY_SONGS: SongJob[] = [];

const listeners = new Set<() => void>();
let storeVersion = 0;
let loadedFromStorage = false;
let memorySongs: SongJob[] = [];
let cachedVersion = -1;
let cachedSnapshot: SongJob[] = EMPTY_SONGS;

function notify(): void {
  storeVersion += 1;
  for (const listener of listeners) {
    listener();
  }
}

function loadFromLocalStorage(): void {
  if (loadedFromStorage || typeof window === 'undefined') return;
  loadedFromStorage = true;
  try {
    const raw = window.localStorage.getItem(SONG_JOBS_STORAGE_KEY);
    if (!raw) {
      memorySongs = [];
      return;
    }
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      memorySongs = parsed.filter(
        (item): item is SongJob =>
          Boolean(item && typeof item === 'object' && typeof item.id === 'string' && Array.isArray(item.lines))
      );
    }
  } catch {
    memorySongs = [];
  }
}

function persistToLocalStorage(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      SONG_JOBS_STORAGE_KEY,
      JSON.stringify(memorySongs.slice(0, MAX_STORED_SONGS))
    );
  } catch {
    // Ignore storage quota or private browsing restrictions
  }
}

export function subscribeSongJobs(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getSongJobsSnapshot(): SongJob[] {
  loadFromLocalStorage();
  if (cachedVersion !== storeVersion) {
    cachedSnapshot = memorySongs.length > 0 ? [...memorySongs] : EMPTY_SONGS;
    cachedVersion = storeVersion;
  }
  return cachedSnapshot;
}

export function getServerSongJobsSnapshot(): SongJob[] {
  return EMPTY_SONGS;
}

export function saveSongJob(job: SongJob): void {
  loadFromLocalStorage();
  const updatedJob: SongJob = {
    ...job,
    updatedAt: new Date().toISOString(),
  };
  const next = [
    updatedJob,
    ...memorySongs.filter((existing) => existing.id !== updatedJob.id),
  ].slice(0, MAX_STORED_SONGS);
  memorySongs = next;
  persistToLocalStorage();
  notify();
}

export function deleteSongJob(id: string): void {
  loadFromLocalStorage();
  const next = memorySongs.filter((existing) => existing.id !== id);
  if (next.length === memorySongs.length) return;
  memorySongs = next;
  persistToLocalStorage();
  notify();
}

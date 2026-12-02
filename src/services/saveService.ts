import { initializeApp, getApps, FirebaseApp } from 'firebase/app';
import {
  getAuth,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInWithPopup,
  GoogleAuthProvider,
  signOut,
  onAuthStateChanged,
  updateProfile,
  Auth,
  User,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDoc,
  setDoc,
  collection,
  query,
  orderBy,
  limit,
  getDocs,
  Firestore,
} from 'firebase/firestore';
import {
  GameSettings,
  LeaderboardEntry,
  LevelCompletionResult,
  LevelRecord,
  PlayerProfile,
} from '../game/types';
import { LEVELS } from '../game/levels/levels';

const PROFILE_STORAGE_KEY = 'pendulum_escape_g0401_profile_v1';
const LEADERBOARD_STORAGE_KEY = 'pendulum_escape_g0401_leaderboard_v1';

export const DEFAULT_SETTINGS: GameSettings = {
  masterVolume: 0.75,
  sfxVolume: 0.85,
  musicVolume: 0.45,
  muted: false,
  screenShake: true,
  touchControls: 'auto',
};

function createDefaultLevels(): Record<number, LevelRecord> {
  const levels: Record<number, LevelRecord> = {};
  for (const lvl of LEVELS) {
    levels[lvl.id] = {
      unlocked: lvl.id === 1,
      completed: false,
      bestScore: 0,
      bestTimeMs: null,
      stars: 0,
      bestCores: 0,
    };
  }
  return levels;
}

export function createDefaultProfile(
  uid = `guest-${Math.random().toString(36).slice(2, 8)}`,
  displayName = 'Runner G0401',
  isGuest = true,
  email?: string
): PlayerProfile {
  return {
    uid,
    displayName,
    isGuest,
    email,
    totalScore: 0,
    totalStars: 0,
    levels: createDefaultLevels(),
    settings: { ...DEFAULT_SETTINGS },
  };
}

interface FirebaseRuntime {
  configured: boolean;
  app: FirebaseApp | null;
  auth: Auth | null;
  db: Firestore | null;
}

function initFirebaseIfConfigured(): FirebaseRuntime {
  const env = import.meta.env as Record<string, string | undefined>;
  const apiKey = env.VITE_FIREBASE_API_KEY;
  const authDomain = env.VITE_FIREBASE_AUTH_DOMAIN;
  const projectId = env.VITE_FIREBASE_PROJECT_ID;

  if (!apiKey || !authDomain || !projectId) {
    return { configured: false, app: null, auth: null, db: null };
  }

  try {
    const config = {
      apiKey,
      authDomain,
      projectId,
      storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
      messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
      appId: env.VITE_FIREBASE_APP_ID,
    };
    const app = getApps().length ? getApps()[0] : initializeApp(config);
    const auth = getAuth(app);
    const db = getFirestore(app);
    return { configured: true, app, auth, db };
  } catch {
    return { configured: false, app: null, auth: null, db: null };
  }
}

class SaveService {
  private firebase: FirebaseRuntime = initFirebaseIfConfigured();

  public isFirebaseConfigured(): boolean {
    return this.firebase.configured;
  }

  public loadLocalProfile(): PlayerProfile {
    try {
      const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
      if (!raw) {
        const fresh = createDefaultProfile();
        this.saveLocalProfile(fresh);
        return fresh;
      }
      const parsed = JSON.parse(raw) as Partial<PlayerProfile>;
      const base = createDefaultProfile(
        parsed.uid || undefined,
        parsed.displayName || 'Runner G0401',
        parsed.isGuest ?? true,
        parsed.email
      );

      const mergedLevels = createDefaultLevels();
      if (parsed.levels) {
        for (const lvl of LEVELS) {
          if (parsed.levels[lvl.id]) {
            mergedLevels[lvl.id] = {
              ...mergedLevels[lvl.id],
              ...parsed.levels[lvl.id],
            };
          }
        }
      }
      mergedLevels[1].unlocked = true;

      const profile: PlayerProfile = {
        ...base,
        ...parsed,
        levels: mergedLevels,
        settings: { ...DEFAULT_SETTINGS, ...(parsed.settings || {}) },
      };
      this.recalculateTotals(profile);
      return profile;
    } catch {
      return createDefaultProfile();
    }
  }

  public saveLocalProfile(profile: PlayerProfile): void {
    this.recalculateTotals(profile);
    try {
      localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
    } catch {
      // Ignore quota errors cleanly
    }
  }

  private recalculateTotals(profile: PlayerProfile): void {
    let totalScore = 0;
    let totalStars = 0;
    for (const key of Object.keys(profile.levels)) {
      const rec = profile.levels[Number(key)];
      if (rec) {
        totalScore += rec.bestScore;
        totalStars += rec.stars;
      }
    }
    profile.totalScore = totalScore;
    profile.totalStars = totalStars;
  }

  public calculateStars(
    levelId: number,
    timeMs: number,
    coresCollected: number,
    totalCores: number,
    deaths: number
  ): number {
    const level = LEVELS.find((l) => l.id === levelId);
    const parMs = (level?.parTimeSec ?? 60) * 1000;
    const coreRatio = totalCores > 0 ? coresCollected / totalCores : 1;

    let stars = 1;
    if (timeMs <= parMs * 1.35 || coreRatio >= 0.65) {
      stars = 2;
    }
    if (timeMs <= parMs && coreRatio >= 0.85 && deaths <= 2) {
      stars = 3;
    }
    return stars;
  }

  public async recordLevelCompletion(
    currentProfile: PlayerProfile,
    params: {
      levelId: number;
      levelName: string;
      timeMs: number;
      score: number;
      coresCollected: number;
      totalCores: number;
      deaths: number;
    }
  ): Promise<{ profile: PlayerProfile; result: LevelCompletionResult }> {
    const profile: PlayerProfile = {
      ...currentProfile,
      levels: { ...currentProfile.levels },
    };

    const existing = profile.levels[params.levelId] ?? {
      unlocked: true,
      completed: false,
      bestScore: 0,
      bestTimeMs: null,
      stars: 0,
      bestCores: 0,
    };

    const stars = this.calculateStars(
      params.levelId,
      params.timeMs,
      params.coresCollected,
      params.totalCores,
      params.deaths
    );

    const isNewBest = params.score > existing.bestScore;
    const bestTimeMs =
      existing.bestTimeMs === null
        ? params.timeMs
        : Math.min(existing.bestTimeMs, params.timeMs);

    profile.levels[params.levelId] = {
      unlocked: true,
      completed: true,
      bestScore: Math.max(existing.bestScore, params.score),
      bestTimeMs,
      stars: Math.max(existing.stars, stars),
      bestCores: Math.max(existing.bestCores, params.coresCollected),
    };

    // Unlock next level
    const nextLevelId = params.levelId + 1;
    if (profile.levels[nextLevelId]) {
      profile.levels[nextLevelId] = {
        ...profile.levels[nextLevelId],
        unlocked: true,
      };
    }

    this.saveLocalProfile(profile);

    // Record to local leaderboard
    const entry: LeaderboardEntry = {
      id: `${profile.uid}-${params.levelId}-${Date.now()}`,
      playerName: profile.displayName,
      uid: profile.uid,
      levelId: params.levelId,
      levelName: params.levelName,
      score: params.score,
      timeMs: params.timeMs,
      stars,
      coresCollected: params.coresCollected,
      totalCores: params.totalCores,
      recordedAt: new Date().toISOString(),
      source: this.firebase.configured && !profile.isGuest ? 'cloud' : 'local',
    };

    this.saveLocalLeaderboardEntry(entry);

    // Sync to Firestore if configured and signed in
    if (this.firebase.configured && this.firebase.db && !profile.isGuest) {
      try {
        await setDoc(
          doc(this.firebase.db, 'profiles', profile.uid),
          {
            displayName: profile.displayName,
            totalScore: profile.totalScore,
            totalStars: profile.totalStars,
            levels: profile.levels,
            settings: profile.settings,
            updatedAt: new Date().toISOString(),
          },
          { merge: true }
        );
        await setDoc(doc(this.firebase.db, 'leaderboard', entry.id), entry);
      } catch {
        // Offline / Firestore unavailable — local save already succeeded
      }
    }

    return {
      profile,
      result: {
        ...params,
        stars,
        isNewBest,
      },
    };
  }

  public updateSettings(
    profile: PlayerProfile,
    settings: GameSettings
  ): PlayerProfile {
    const next: PlayerProfile = { ...profile, settings: { ...settings } };
    this.saveLocalProfile(next);
    if (this.firebase.configured && this.firebase.db && !next.isGuest) {
      setDoc(
        doc(this.firebase.db, 'profiles', next.uid),
        { settings: next.settings },
        { merge: true }
      ).catch(() => {});
    }
    return next;
  }

  public updateDisplayName(
    profile: PlayerProfile,
    displayName: string
  ): PlayerProfile {
    const clean = displayName.trim().slice(0, 24) || 'Runner G0401';
    const next: PlayerProfile = { ...profile, displayName: clean };
    this.saveLocalProfile(next);
    if (
      this.firebase.configured &&
      this.firebase.auth?.currentUser &&
      !next.isGuest
    ) {
      updateProfile(this.firebase.auth.currentUser, {
        displayName: clean,
      }).catch(() => {});
    }
    return next;
  }

  public resetProgress(profile: PlayerProfile): PlayerProfile {
    const fresh = createDefaultProfile(
      profile.uid,
      profile.displayName,
      profile.isGuest,
      profile.email
    );
    fresh.settings = { ...profile.settings };
    this.saveLocalProfile(fresh);
    return fresh;
  }

  private saveLocalLeaderboardEntry(entry: LeaderboardEntry): void {
    try {
      const existing = this.getLocalLeaderboard();
      existing.push(entry);
      existing.sort((a, b) => b.score - a.score || a.timeMs - b.timeMs);
      const trimmed = existing.slice(0, 50);
      localStorage.setItem(LEADERBOARD_STORAGE_KEY, JSON.stringify(trimmed));
    } catch {
      // Ignore storage errors
    }
  }

  public getLocalLeaderboard(): LeaderboardEntry[] {
    try {
      const raw = localStorage.getItem(LEADERBOARD_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as LeaderboardEntry[];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  public async fetchLeaderboard(levelFilter?: number): Promise<LeaderboardEntry[]> {
    const localEntries = this.getLocalLeaderboard();
    let merged = [...localEntries];

    if (this.firebase.configured && this.firebase.db) {
      try {
        const q = query(
          collection(this.firebase.db, 'leaderboard'),
          orderBy('score', 'desc'),
          limit(40)
        );
        const snap = await getDocs(q);
        const cloudEntries: LeaderboardEntry[] = [];
        snap.forEach((docSnap) => {
          cloudEntries.push(docSnap.data() as LeaderboardEntry);
        });
        const seen = new Set(cloudEntries.map((e) => e.id));
        merged = [
          ...cloudEntries,
          ...localEntries.filter((e) => !seen.has(e.id)),
        ];
      } catch {
        // Fallback smoothly to local entries
      }
    }

    if (levelFilter) {
      merged = merged.filter((e) => e.levelId === levelFilter);
    }
    merged.sort((a, b) => b.score - a.score || a.timeMs - b.timeMs);
    return merged.slice(0, 30);
  }

  // Firebase Auth helpers (only active if Firebase env vars are provided)
  public subscribeAuth(
    callback: (user: User | null) => void
  ): () => void {
    if (!this.firebase.configured || !this.firebase.auth) {
      return () => {};
    }
    return onAuthStateChanged(this.firebase.auth, callback);
  }

  public async signInWithGoogle(): Promise<PlayerProfile | null> {
    if (!this.firebase.configured || !this.firebase.auth) return null;
    const provider = new GoogleAuthProvider();
    const cred = await signInWithPopup(this.firebase.auth, provider);
    return this.syncCloudProfileOnSignIn(cred.user);
  }

  public async signInEmail(
    email: string,
    password: string
  ): Promise<PlayerProfile | null> {
    if (!this.firebase.configured || !this.firebase.auth) return null;
    const cred = await signInWithEmailAndPassword(
      this.firebase.auth,
      email,
      password
    );
    return this.syncCloudProfileOnSignIn(cred.user);
  }

  public async registerEmail(
    email: string,
    password: string,
    displayName: string
  ): Promise<PlayerProfile | null> {
    if (!this.firebase.configured || !this.firebase.auth) return null;
    const cred = await createUserWithEmailAndPassword(
      this.firebase.auth,
      email,
      password
    );
    await updateProfile(cred.user, {
      displayName: displayName.trim() || 'Runner G0401',
    });
    return this.syncCloudProfileOnSignIn(cred.user);
  }

  public async signOutAccount(): Promise<PlayerProfile> {
    if (this.firebase.configured && this.firebase.auth) {
      await signOut(this.firebase.auth).catch(() => {});
    }
    const guest = createDefaultProfile();
    const local = this.loadLocalProfile();
    guest.levels = local.levels;
    guest.settings = local.settings;
    this.saveLocalProfile(guest);
    return guest;
  }

  private async syncCloudProfileOnSignIn(user: User): Promise<PlayerProfile> {
    const local = this.loadLocalProfile();
    const profile: PlayerProfile = {
      ...local,
      uid: user.uid,
      displayName: user.displayName || local.displayName || 'Runner G0401',
      email: user.email || undefined,
      isGuest: false,
    };

    if (this.firebase.db) {
      try {
        const ref = doc(this.firebase.db, 'profiles', user.uid);
        const snap = await getDoc(ref);
        if (snap.exists()) {
          const data = snap.data() as Partial<PlayerProfile>;
          if (data.levels) {
            for (const lvl of LEVELS) {
              const cloudRec = data.levels[lvl.id];
              const localRec = profile.levels[lvl.id];
              if (cloudRec && localRec) {
                profile.levels[lvl.id] = {
                  unlocked: cloudRec.unlocked || localRec.unlocked,
                  completed: cloudRec.completed || localRec.completed,
                  bestScore: Math.max(cloudRec.bestScore, localRec.bestScore),
                  bestTimeMs:
                    cloudRec.bestTimeMs && localRec.bestTimeMs
                      ? Math.min(cloudRec.bestTimeMs, localRec.bestTimeMs)
                      : cloudRec.bestTimeMs ?? localRec.bestTimeMs,
                  stars: Math.max(cloudRec.stars, localRec.stars),
                  bestCores: Math.max(cloudRec.bestCores, localRec.bestCores),
                };
              }
            }
          }
        }
        this.recalculateTotals(profile);
        await setDoc(ref, profile, { merge: true });
      } catch {
        // Keep local progress if Firestore fails
      }
    }

    this.saveLocalProfile(profile);
    return profile;
  }
}

export const saveService = new SaveService();

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Award,
  BookOpen,
  ChevronRight,
  Compass,
  Link2,
  Lock,
  Pause,
  Play,
  RotateCcw,
  Settings as SettingsIcon,
  Shield,
  Star,
  Trophy,
  User,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { LEVELS, getLevelById } from './game/levels/levels';
import { PendulumEscapeGame } from './game/Game';
import { soundEngine } from './game/audio/soundEngine';
import {
  GameScreen,
  GameSettings,
  HudSnapshot,
  LeaderboardEntry,
  LevelCompletionResult,
  PlayOverlay,
  PlayerProfile,
} from './game/types';
import { saveService } from './services/saveService';

function formatTime(ms: number): string {
  const totalTenths = Math.floor(ms / 100);
  const tenths = totalTenths % 10;
  const totalSec = Math.floor(totalTenths / 10);
  const sec = totalSec % 60;
  const min = Math.floor(totalSec / 60);
  return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}.${tenths}`;
}

const AMBIENT_MOTES = Array.from({ length: 16 }, (_, idx) => ({
  id: idx,
  left: `${(idx * 6.3 + 4) % 94}%`,
  top: `${(idx * 11.7 + 18) % 86}%`,
  size: 2 + (idx % 3),
  dur: `${7 + (idx % 5) * 1.8}s`,
  delay: `${-(idx * 1.3)}s`,
  violet: idx % 4 === 0,
}));

export default function App() {
  const [profile, setProfile] = useState<PlayerProfile>(() =>
    saveService.loadLocalProfile()
  );
  const [screen, setScreen] = useState<GameScreen>('TITLE');
  const [activeLevelId, setActiveLevelId] = useState<number>(1);
  const [overlay, setOverlay] = useState<PlayOverlay>('NONE');
  const [completionResult, setCompletionResult] =
    useState<LevelCompletionResult | null>(null);

  const [hud, setHud] = useState<HudSnapshot>({
    levelId: 1,
    levelName: LEVELS[0].name,
    elapsedMs: 0,
    score: 0,
    coresCollected: 0,
    totalCores: LEVELS[0].collectibles.length,
    deaths: 0,
    shields: 5,
    maxShields: 5,
    animState: 'idle',
    canGrab: false,
    isSwinging: false,
    swingSpeedRatio: 0,
    checkpointReached: false,
  });

  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [leaderboardFilter, setLeaderboardFilter] = useState<number | undefined>(
    undefined
  );
  const [loadingBoard, setLoadingBoard] = useState(false);

  const [callsignDraft, setCallsignDraft] = useState(profile.displayName);
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [authFeedback, setAuthFeedback] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const [isTouchDevice, setIsTouchDevice] = useState(false);
  const [touchActive, setTouchActive] = useState({
    left: false,
    right: false,
    jump: false,
    grab: false,
  });

  const gameContainerRef = useRef<HTMLDivElement | null>(null);
  const gameInstanceRef = useRef<PendulumEscapeGame | null>(null);
  const profileRef = useRef(profile);
  profileRef.current = profile;

  const isFirebaseConfigured = useMemo(
    () => saveService.isFirebaseConfigured(),
    []
  );

  // Detect coarse pointer / touch capability
  useEffect(() => {
    const checkTouch = () => {
      const coarse =
        window.matchMedia('(pointer: coarse)').matches ||
        'ontouchstart' in window ||
        window.innerWidth < 860;
      setIsTouchDevice(coarse);
    };
    checkTouch();
    window.addEventListener('resize', checkTouch);
    return () => window.removeEventListener('resize', checkTouch);
  }, []);

  // Sync audio engine with settings
  useEffect(() => {
    soundEngine.updateSettings(profile.settings);
    gameInstanceRef.current?.updateSettings(profile.settings);
  }, [profile.settings]);

  // Clear touch inputs on window blur so movement never sticks
  useEffect(() => {
    const onBlur = () => {
      gameInstanceRef.current?.clearInputs();
      setTouchActive({ left: false, right: false, jump: false, grab: false });
    };
    window.addEventListener('blur', onBlur);
    return () => window.removeEventListener('blur', onBlur);
  }, []);

  // Load leaderboard when opening leaderboard view
  useEffect(() => {
    if (screen !== 'LEADERBOARD') return;
    let cancelled = false;
    setLoadingBoard(true);
    saveService.fetchLeaderboard(leaderboardFilter).then((rows) => {
      if (!cancelled) {
        setLeaderboard(rows);
        setLoadingBoard(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [screen, leaderboardFilter]);

  const showTouchOverlay = useMemo(() => {
    if (profile.settings.touchControls === 'always') return true;
    if (profile.settings.touchControls === 'off') return false;
    return isTouchDevice;
  }, [profile.settings.touchControls, isTouchDevice]);

  const highestUnlockedLevel = useMemo(() => {
    let highest = 1;
    for (const lvl of LEVELS) {
      if (profile.levels[lvl.id]?.unlocked) {
        highest = lvl.id;
      }
    }
    return highest;
  }, [profile.levels]);

  const startLevel = useCallback((levelId: number) => {
    setActiveLevelId(levelId);
    setOverlay('NONE');
    setCompletionResult(null);
    const lvl = getLevelById(levelId);
    setHud({
      levelId,
      levelName: lvl.name,
      elapsedMs: 0,
      score: 0,
      coresCollected: 0,
      totalCores: lvl.collectibles.length,
      deaths: 0,
      shields: 5,
      maxShields: 5,
      animState: 'idle',
      canGrab: false,
      isSwinging: false,
      swingSpeedRatio: 0,
      checkpointReached: false,
    });
    setScreen('PLAYING');
    soundEngine.startAmbientMusic();
  }, []);

  // Title screen Enter/Space quick-start
  useEffect(() => {
    if (screen !== 'TITLE') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        startLevel(highestUnlockedLevel);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [screen, highestUnlockedLevel, startLevel]);

  // Mount & clean up isolated Phaser canvas only when screen === 'PLAYING'
  useEffect(() => {
    if (screen !== 'PLAYING' || !gameContainerRef.current) {
      return;
    }

    const callbacks = {
      onHudUpdate: (snapshot: HudSnapshot) => {
        setHud(snapshot);
      },
      onPauseRequested: () => {
        setOverlay((prev) => {
          const next = prev === 'PAUSED' ? 'NONE' : 'PAUSED';
          gameInstanceRef.current?.setPaused(next === 'PAUSED');
          return next;
        });
      },
      onLevelComplete: async (rawResult: LevelCompletionResult) => {
        gameInstanceRef.current?.setPaused(true);
        const { profile: updated, result } =
          await saveService.recordLevelCompletion(profileRef.current, {
            levelId: rawResult.levelId,
            levelName: rawResult.levelName,
            timeMs: rawResult.timeMs,
            score: rawResult.score,
            coresCollected: rawResult.coresCollected,
            totalCores: rawResult.totalCores,
            deaths: rawResult.deaths,
          });
        setProfile(updated);
        setCompletionResult(result);
        setOverlay('VICTORY');
      },
      onGameOver: (snapshot: HudSnapshot) => {
        setHud(snapshot);
        gameInstanceRef.current?.setPaused(true);
        setOverlay('GAME_OVER');
      },
    };

    const instance = new PendulumEscapeGame(
      gameContainerRef.current,
      activeLevelId,
      profileRef.current.settings,
      callbacks
    );
    gameInstanceRef.current = instance;

    return () => {
      instance.destroy();
      gameInstanceRef.current = null;
    };
  }, [screen, activeLevelId]);

  const handlePauseToggle = () => {
    if (overlay === 'VICTORY' || overlay === 'GAME_OVER') return;
    const nextPaused = overlay !== 'PAUSED';
    setOverlay(nextPaused ? 'PAUSED' : 'NONE');
    gameInstanceRef.current?.setPaused(nextPaused);
  };

  const handleRestartLevel = () => {
    setOverlay('NONE');
    setCompletionResult(null);
    gameInstanceRef.current?.setPaused(false);
    gameInstanceRef.current?.restartLevel();
  };

  const handleExitToMenu = (target: GameScreen = 'TITLE') => {
    setOverlay('NONE');
    setCompletionResult(null);
    soundEngine.stopAmbientMusic();
    setScreen(target);
  };

  const updateSettings = (patch: Partial<GameSettings>) => {
    const nextSettings = { ...profile.settings, ...patch };
    const updated = saveService.updateSettings(profile, nextSettings);
    setProfile(updated);
  };

  const handleToggleMute = () => {
    updateSettings({ muted: !profile.settings.muted });
  };

  const handleSaveCallsign = (e: React.FormEvent) => {
    e.preventDefault();
    const updated = saveService.updateDisplayName(profile, callsignDraft);
    setProfile(updated);
    setCallsignDraft(updated.displayName);
    setAuthFeedback('Callsign saved.');
  };

  const handleFirebaseAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthFeedback(null);
    try {
      const next =
        authMode === 'login'
          ? await saveService.signInEmail(authEmail, authPassword)
          : await saveService.registerEmail(
              authEmail,
              authPassword,
              callsignDraft
            );
      if (next) {
        setProfile(next);
        setCallsignDraft(next.displayName);
        setAuthFeedback('Cloud profile synced.');
      }
    } catch (err) {
      setAuthFeedback(
        err instanceof Error ? err.message : 'Authentication failed.'
      );
    }
  };

  const handleGoogleSignIn = async () => {
    setAuthFeedback(null);
    try {
      const next = await saveService.signInWithGoogle();
      if (next) {
        setProfile(next);
        setCallsignDraft(next.displayName);
      }
    } catch (err) {
      setAuthFeedback(
        err instanceof Error ? err.message : 'Google sign-in failed.'
      );
    }
  };

  const handleSignOut = async () => {
    const guest = await saveService.signOutAccount();
    setProfile(guest);
    setCallsignDraft(guest.displayName);
    setAuthFeedback('Signed out to local guest mode.');
  };

  const handleResetProgress = () => {
    if (!confirmReset) {
      setConfirmReset(true);
      return;
    }
    const fresh = saveService.resetProgress(profile);
    setProfile(fresh);
    setConfirmReset(false);
  };

  const hasNextLevel = activeLevelId < LEVELS.length;

  return (
    <div className="relative w-full h-[100dvh] overflow-hidden bg-[#060913] text-slate-100">
      {/* ===================================================================== */}
      {/* TITLE SCREEN                                                          */}
      {/* ===================================================================== */}
      {screen === 'TITLE' && (
        <div className="relative w-full h-full overflow-hidden">
          {/* Illustrated Key-Art Backdrop with slow atmospheric pan */}
          <img
            src="/src/assets/images/title_ruins_backdrop_1795961611826.jpg"
            alt="Ancient subterranean ruins with glowing cyan energy pendulum"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover animate-ruins-pan"
          />

          {/* Measured contrast scrim preserving negative space on the left */}
          <div className="absolute inset-0 bg-gradient-to-r from-[#050814]/95 via-[#050814]/72 to-[#050814]/25" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#050814]/90 via-transparent to-[#050814]/45" />

          {/* Ambient drifting dust motes */}
          <div className="pointer-events-none absolute inset-0 overflow-hidden">
            {AMBIENT_MOTES.map((m) => (
              <span
                key={m.id}
                className="ambient-mote absolute rounded-full"
                style={
                  {
                    left: m.left,
                    top: m.top,
                    width: `${m.size}px`,
                    height: `${m.size}px`,
                    backgroundColor: m.violet ? '#c084fc' : '#22d3ee',
                    boxShadow: m.violet
                      ? '0 0 8px rgba(192,132,252,0.8)'
                      : '0 0 8px rgba(34,211,238,0.8)',
                    '--dur': m.dur,
                    '--delay': m.delay,
                  } as React.CSSProperties
                }
              />
            ))}
          </div>

          {/* Top-right quiet profile & audio controls */}
          <div className="relative z-10 flex items-center justify-end gap-3 px-6 pt-5 md:px-12 md:pt-7">
            <button
              onClick={() => setScreen('PROFILE')}
              className="btn-secondary-glass flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium text-slate-200 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <User className="w-4 h-4 text-cyan-400" />
              <span>{profile.displayName}</span>
              <span aria-hidden="true" className="text-slate-500">
                ·
              </span>
              <span className="font-mono-tabular text-cyan-300">
                {profile.totalStars}/{LEVELS.length * 3} Stars
              </span>
            </button>
            <button
              onClick={handleToggleMute}
              aria-label={profile.settings.muted ? 'Unmute audio' : 'Mute audio'}
              className="btn-secondary-glass flex items-center justify-center w-10 h-10 rounded-lg text-slate-200 cursor-pointer"
            >
              {profile.settings.muted ? (
                <VolumeX className="w-4 h-4 text-rose-400" />
              ) : (
                <Volume2 className="w-4 h-4 text-cyan-300" />
              )}
            </button>
          </div>

          {/* Primary Title Lockup & Menu Actions in Left Negative Space */}
          <div className="relative z-10 flex flex-col justify-center h-[calc(100%-110px)] px-6 md:px-14 lg:px-20 max-w-2xl">
            {/* Bespoke SVG Title Emblem */}
            <div className="mb-5">
              <svg
                viewBox="0 0 420 118"
                className="w-full max-w-[420px] h-auto drop-shadow-[0_6px_28px_rgba(6,182,212,0.28)]"
                role="img"
                aria-label="Pendulum Escape G0401"
              >
                <defs>
                  <linearGradient
                    id="titleCyanGrad"
                    x1="0%"
                    y1="0%"
                    x2="100%"
                    y2="100%"
                  >
                    <stop offset="0%" stopColor="#f8fafc" />
                    <stop offset="55%" stopColor="#67e8f9" />
                    <stop offset="100%" stopColor="#a855f7" />
                  </linearGradient>
                </defs>
                {/* Geometric Pendulum Anchor & Orb Emblem */}
                <line
                  x1="28"
                  y1="4"
                  x2="28"
                  y2="58"
                  stroke="#38bdf8"
                  strokeWidth="2.5"
                  strokeDasharray="4 3"
                />
                <circle
                  cx="28"
                  cy="70"
                  r="15"
                  fill="#082f49"
                  stroke="#67e8f9"
                  strokeWidth="2.5"
                />
                <circle cx="28" cy="70" r="6" fill="#ecfeff" />
                <path
                  d="M 10 92 Q 28 104 46 92"
                  fill="none"
                  stroke="#a855f7"
                  strokeWidth="2"
                  strokeLinecap="round"
                />

                {/* Title Wordmark */}
                <text
                  x="62"
                  y="44"
                  fill="url(#titleCyanGrad)"
                  fontFamily="Cinzel, Georgia, serif"
                  fontWeight="700"
                  fontSize="31"
                  letterSpacing="3"
                >
                  PENDULUM
                </text>
                <text
                  x="62"
                  y="82"
                  fill="#f1f5f9"
                  fontFamily="Cinzel, Georgia, serif"
                  fontWeight="700"
                  fontSize="33"
                  letterSpacing="4"
                >
                  ESCAPE
                </text>
                <text
                  x="64"
                  y="107"
                  fill="#22d3ee"
                  fontFamily="JetBrains Mono, monospace"
                  fontWeight="700"
                  fontSize="13"
                  letterSpacing="4"
                >
                  EXPEDITION G0401
                </text>
              </svg>
            </div>

            <p className="text-sm md:text-base text-slate-300 leading-relaxed max-w-md mb-8">
              Swing across collapsed subterranean ruins using real pendulum
              momentum. Time your release, evade crimson forge hazards, and
              reach the dimensional exit gate.
            </p>

            {/* Primary CTA + Secondary Menu Actions */}
            <div className="flex flex-col gap-3 max-w-sm">
              <button
                onClick={() => startLevel(highestUnlockedLevel)}
                className="btn-primary-cyan flex items-center justify-between rounded-xl px-6 py-3.5 text-base font-semibold text-white whitespace-nowrap cursor-pointer"
              >
                <span className="flex items-center gap-3">
                  <Play className="w-5 h-5 fill-current" />
                  <span>
                    {highestUnlockedLevel > 1
                      ? `Continue Sector 0${highestUnlockedLevel}`
                      : 'Start Escape'}
                  </span>
                </span>
                <ChevronRight className="w-5 h-5 opacity-90" />
              </button>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  onClick={() => setScreen('LEVEL_SELECT')}
                  className="btn-secondary-glass flex items-center gap-2.5 rounded-xl px-4 py-2.5 text-sm font-medium text-slate-100 whitespace-nowrap cursor-pointer"
                >
                  <Compass className="w-4 h-4 text-cyan-400 shrink-0" />
                  <span>Level Select</span>
                </button>
                <button
                  onClick={() => setScreen('HOW_TO_PLAY')}
                  className="btn-secondary-glass flex items-center gap-2.5 rounded-xl px-4 py-2.5 text-sm font-medium text-slate-100 whitespace-nowrap cursor-pointer"
                >
                  <BookOpen className="w-4 h-4 text-cyan-400 shrink-0" />
                  <span>How to Play</span>
                </button>
                <button
                  onClick={() => setScreen('LEADERBOARD')}
                  className="btn-secondary-glass flex items-center gap-2.5 rounded-xl px-4 py-2.5 text-sm font-medium text-slate-100 whitespace-nowrap cursor-pointer"
                >
                  <Trophy className="w-4 h-4 text-purple-400 shrink-0" />
                  <span>Leaderboard</span>
                </button>
                <button
                  onClick={() => setScreen('SETTINGS')}
                  className="btn-secondary-glass flex items-center gap-2.5 rounded-xl px-4 py-2.5 text-sm font-medium text-slate-100 whitespace-nowrap cursor-pointer"
                >
                  <SettingsIcon className="w-4 h-4 text-slate-300 shrink-0" />
                  <span>Settings</span>
                </button>
              </div>
            </div>
          </div>

          {/* Single Flat Control-Hint Line */}
          <div className="relative z-10 px-6 pb-5 md:px-14 lg:px-20 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-400">
            <span className="font-mono-tabular tracking-wide">
              A / D Move · Space Jump · E Grab & Release · Esc Pause
            </span>
            <span>
              {isFirebaseConfigured ? 'Cloud Sync Active' : 'Local Save Mode'}
            </span>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* LEVEL SELECT                                                          */}
      {/* ===================================================================== */}
      {screen === 'LEVEL_SELECT' && (
        <div className="relative w-full h-full overflow-y-auto custom-scroll bg-[radial-gradient(ellipse_at_top,#131e3d_0%,#060913_68%)] p-6 md:p-10">
          <div className="max-w-5xl mx-auto">
            <div className="flex items-center justify-between gap-4 mb-8">
              <div>
                <h1 className="font-display text-2xl md:text-3xl font-bold text-slate-100 tracking-wide">
                  Select Sector
                </h1>
                <p className="text-sm text-slate-400 mt-1">
                  Complete each sector to unlock the deeper chambers of G0401.
                </p>
              </div>
              <button
                onClick={() => setScreen('TITLE')}
                className="btn-secondary-glass flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium text-slate-200 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Back</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {LEVELS.map((lvl) => {
                const record = profile.levels[lvl.id];
                const unlocked = record?.unlocked ?? lvl.id === 1;
                return (
                  <div
                    key={lvl.id}
                    className={`game-panel rounded-2xl overflow-hidden flex flex-col transition-transform duration-150 ${
                      unlocked ? 'hover:-translate-y-1' : 'opacity-75'
                    }`}
                  >
                    <div className="relative aspect-video bg-slate-900 overflow-hidden">
                      <img
                        src={lvl.thumbnail}
                        alt={lvl.name}
                        referrerPolicy="no-referrer"
                        className={`w-full h-full object-cover ${
                          unlocked ? '' : 'grayscale brightness-50'
                        }`}
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-[#080c1a] via-transparent to-transparent" />
                      {!unlocked && (
                        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-950/60">
                          <Lock className="w-7 h-7 text-slate-300" />
                          <span className="text-xs font-medium text-slate-300">
                            Complete Sector 0{lvl.id - 1}
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="p-5 flex-1 flex flex-col">
                      <div className="flex items-center justify-between gap-2 text-xs text-slate-400 mb-1.5">
                        <span>
                          {lvl.code} · {lvl.difficulty}
                        </span>
                        <span className="font-mono-tabular">
                          Par {lvl.parTimeSec}s
                        </span>
                      </div>

                      <h2 className="font-display text-lg font-bold text-slate-100">
                        {lvl.name}
                      </h2>
                      <p className="text-xs text-slate-400 mt-1.5 leading-relaxed flex-1">
                        {lvl.description}
                      </p>

                      {/* Stars & Records */}
                      <div className="mt-4 pt-4 border-t border-slate-800/80 flex items-center justify-between text-xs">
                        <div className="flex items-center gap-1">
                          {[1, 2, 3].map((s) => (
                            <Star
                              key={s}
                              className={`w-4 h-4 ${
                                (record?.stars ?? 0) >= s
                                  ? 'text-amber-400 fill-amber-400'
                                  : 'text-slate-700'
                              }`}
                            />
                          ))}
                        </div>
                        <div className="font-mono-tabular text-slate-300">
                          {record?.bestTimeMs
                            ? `${formatTime(record.bestTimeMs)} · ${record.bestScore} pts`
                            : 'No clear yet'}
                        </div>
                      </div>

                      <button
                        disabled={!unlocked}
                        onClick={() => startLevel(lvl.id)}
                        className={`mt-4 w-full rounded-xl py-2.5 px-4 text-sm font-semibold flex items-center justify-center gap-2 whitespace-nowrap ${
                          unlocked
                            ? 'btn-primary-cyan text-white cursor-pointer'
                            : 'bg-slate-800/70 text-slate-500 border border-slate-700/50 cursor-not-allowed'
                        }`}
                      >
                        {unlocked ? (
                          <>
                            <Play className="w-4 h-4 fill-current" />
                            <span>Play Sector</span>
                          </>
                        ) : (
                          <>
                            <Lock className="w-4 h-4" />
                            <span>Locked</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* HOW TO PLAY                                                           */}
      {/* ===================================================================== */}
      {screen === 'HOW_TO_PLAY' && (
        <div className="relative w-full h-full overflow-y-auto custom-scroll bg-[radial-gradient(ellipse_at_top,#131e3d_0%,#060913_68%)] p-6 md:p-10">
          <div className="max-w-4xl mx-auto">
            <div className="flex items-center justify-between gap-4 mb-8">
              <div>
                <h1 className="font-display text-2xl md:text-3xl font-bold text-slate-100">
                  How to Play
                </h1>
                <p className="text-sm text-slate-400 mt-1">
                  Master momentum conservation and precision timing to escape.
                </p>
              </div>
              <button
                onClick={() => setScreen('TITLE')}
                className="btn-secondary-glass flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium text-slate-200 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Back</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
              <div className="game-panel rounded-2xl p-6">
                <h2 className="text-base font-semibold text-cyan-300 mb-4">
                  Desktop Controls
                </h2>
                <div className="space-y-3 text-sm">
                  <div className="flex items-center justify-between border-b border-slate-800/80 pb-2.5">
                    <span className="text-slate-300">Move / Pump Swing</span>
                    <span className="font-mono-tabular text-cyan-200">
                      A / D or Arrow Keys
                    </span>
                  </div>
                  <div className="flex items-center justify-between border-b border-slate-800/80 pb-2.5">
                    <span className="text-slate-300">Jump / Air Hop</span>
                    <span className="font-mono-tabular text-cyan-200">
                      Space / W / Up
                    </span>
                  </div>
                  <div className="flex items-center justify-between border-b border-slate-800/80 pb-2.5">
                    <span className="text-slate-300">Grab & Release Orb</span>
                    <span className="font-mono-tabular text-cyan-200">E</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-300">Pause Menu</span>
                    <span className="font-mono-tabular text-cyan-200">ESC</span>
                  </div>
                </div>
              </div>

              <div className="game-panel rounded-2xl p-6">
                <h2 className="text-base font-semibold text-purple-300 mb-4">
                  Pendulum Momentum Physics
                </h2>
                <svg
                  viewBox="0 0 360 135"
                  className="w-full h-auto mb-3"
                  role="img"
                  aria-label="Pendulum swing arc diagram"
                >
                  <line
                    x1="180"
                    y1="12"
                    x2="245"
                    y2="82"
                    stroke="#38bdf8"
                    strokeWidth="2.5"
                  />
                  <circle cx="180" cy="12" r="6" fill="#94a3b8" />
                  <path
                    d="M 95 72 Q 180 124 265 70"
                    fill="none"
                    stroke="#22d3ee"
                    strokeWidth="2"
                    strokeDasharray="5 4"
                  />
                  <path
                    d="M 252 75 L 296 36"
                    fill="none"
                    stroke="#a855f7"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                  />
                  <polygon points="299,33 288,36 294,44" fill="#a855f7" />
                  <circle cx="245" cy="82" r="10" fill="#22d3ee" />
                  <text
                    x="75"
                    y="112"
                    fill="#94a3b8"
                    fontSize="11"
                    fontFamily="Plus Jakarta Sans"
                  >
                    1. Jump & Press E
                  </text>
                  <text
                    x="150"
                    y="128"
                    fill="#67e8f9"
                    fontSize="11"
                    fontFamily="Plus Jakarta Sans"
                  >
                    2. Pump A / D
                  </text>
                  <text
                    x="252"
                    y="24"
                    fill="#e9d5ff"
                    fontSize="11"
                    fontFamily="Plus Jakarta Sans"
                  >
                    3. Release E on upswing
                  </text>
                </svg>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Releasing near the forward upswing converts your angular
                  velocity into a long parabolic flight arc. Chaining multiple
                  pendulums keeps your kinetic speed high.
                </p>
              </div>
            </div>

            <div className="game-panel rounded-2xl p-6">
              <h2 className="text-base font-semibold text-slate-100 mb-3">
                Ruins Elements & Hazards
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 text-xs text-slate-300">
                <div>
                  <div className="font-semibold text-cyan-300 mb-1">
                    Energy Cores
                  </div>
                  <p className="text-slate-400 leading-relaxed">
                    Floating cyan crystals boost your score and count toward a
                    3-star sector rating.
                  </p>
                </div>
                <div>
                  <div className="font-semibold text-sky-300 mb-1">
                    Beacon Checkpoints
                  </div>
                  <p className="text-slate-400 leading-relaxed">
                    Touch an ancient obelisk to lock in your respawn point if
                    your shields take a hit.
                  </p>
                </div>
                <div>
                  <div className="font-semibold text-rose-400 mb-1">
                    Spikes & Plasma Traps
                  </div>
                  <p className="text-slate-400 leading-relaxed">
                    Crimson spikes, patrolling saw rotors, and pulsed beams
                    drain one Energy Shield.
                  </p>
                </div>
                <div>
                  <div className="font-semibold text-purple-300 mb-1">
                    Dimensional Portal
                  </div>
                  <p className="text-slate-400 leading-relaxed">
                    Enter the swirling cyan-violet gate at the end of each
                    sector to escape.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* SETTINGS                                                              */}
      {/* ===================================================================== */}
      {screen === 'SETTINGS' && (
        <div className="relative w-full h-full overflow-y-auto custom-scroll bg-[radial-gradient(ellipse_at_top,#131e3d_0%,#060913_68%)] p-6 md:p-10">
          <div className="max-w-2xl mx-auto">
            <div className="flex items-center justify-between gap-4 mb-8">
              <div>
                <h1 className="font-display text-2xl md:text-3xl font-bold text-slate-100">
                  Settings
                </h1>
                <p className="text-sm text-slate-400 mt-1">
                  Adjust audio mix, camera feedback, and touch controls.
                </p>
              </div>
              <button
                onClick={() => setScreen('TITLE')}
                className="btn-secondary-glass flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium text-slate-200 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Back</span>
              </button>
            </div>

            <div className="game-panel rounded-2xl p-6 space-y-6">
              <div>
                <div className="flex items-center justify-between text-sm mb-2">
                  <span className="font-medium text-slate-200">
                    Master Volume
                  </span>
                  <span className="font-mono-tabular text-cyan-300">
                    {Math.round(profile.settings.masterVolume * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={profile.settings.masterVolume}
                  onChange={(e) =>
                    updateSettings({ masterVolume: Number(e.target.value) })
                  }
                  className="w-full accent-cyan-400 cursor-pointer"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-sm mb-2">
                  <span className="font-medium text-slate-200">
                    Sound Effects
                  </span>
                  <span className="font-mono-tabular text-cyan-300">
                    {Math.round(profile.settings.sfxVolume * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={profile.settings.sfxVolume}
                  onChange={(e) =>
                    updateSettings({ sfxVolume: Number(e.target.value) })
                  }
                  className="w-full accent-cyan-400 cursor-pointer"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-sm mb-2">
                  <span className="font-medium text-slate-200">
                    Ambient Music
                  </span>
                  <span className="font-mono-tabular text-cyan-300">
                    {Math.round(profile.settings.musicVolume * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={profile.settings.musicVolume}
                  onChange={(e) =>
                    updateSettings({ musicVolume: Number(e.target.value) })
                  }
                  className="w-full accent-cyan-400 cursor-pointer"
                />
              </div>

              <div className="pt-4 border-t border-slate-800/80 flex items-center justify-between">
                <div>
                  <div className="text-sm font-medium text-slate-200">
                    Mute All Audio
                  </div>
                  <div className="text-xs text-slate-400">
                    Silence effects and ambient synth
                  </div>
                </div>
                <button
                  onClick={handleToggleMute}
                  className={`px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
                    profile.settings.muted
                      ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                      : 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/40'
                  }`}
                >
                  {profile.settings.muted ? 'Muted' : 'Active'}
                </button>
              </div>

              <div className="flex items-center justify-between">
                <div>
                  <div className="text-sm font-medium text-slate-200">
                    Camera Shake
                  </div>
                  <div className="text-xs text-slate-400">
                    Impact shake on hazard hits
                  </div>
                </div>
                <button
                  onClick={() =>
                    updateSettings({
                      screenShake: !profile.settings.screenShake,
                    })
                  }
                  className={`px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
                    profile.settings.screenShake
                      ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/40'
                      : 'bg-slate-800 text-slate-400 border border-slate-700'
                  }`}
                >
                  {profile.settings.screenShake ? 'Enabled' : 'Disabled'}
                </button>
              </div>

              <div className="flex items-center justify-between gap-4">
                <div>
                  <div className="text-sm font-medium text-slate-200">
                    On-Screen Touch Controls
                  </div>
                  <div className="text-xs text-slate-400">
                    Show mobile directional and action buttons
                  </div>
                </div>
                <div className="flex items-center gap-1 p-1 bg-slate-900 rounded-lg border border-slate-800">
                  {(['auto', 'always', 'off'] as const).map((mode) => (
                    <button
                      key={mode}
                      onClick={() => updateSettings({ touchControls: mode })}
                      className={`px-3 py-1.5 rounded-md text-xs font-medium capitalize cursor-pointer ${
                        profile.settings.touchControls === mode
                          ? 'bg-cyan-500/25 text-cyan-200'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {mode}
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-4 border-t border-slate-800/80 flex items-center justify-between gap-4">
                <div>
                  <div className="text-sm font-medium text-slate-200">
                    Reset Saved Progress
                  </div>
                  <div className="text-xs text-slate-400">
                    Clears unlocked sectors, stars, and best times
                  </div>
                </div>
                <button
                  onClick={handleResetProgress}
                  onMouseLeave={() => setConfirmReset(false)}
                  className="px-4 py-2 rounded-lg text-xs font-semibold bg-rose-500/15 text-rose-300 border border-rose-500/35 hover:bg-rose-500/25 whitespace-nowrap cursor-pointer"
                >
                  {confirmReset ? 'Confirm Reset' : 'Reset Progress'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* LEADERBOARD                                                           */}
      {/* ===================================================================== */}
      {screen === 'LEADERBOARD' && (
        <div className="relative w-full h-full overflow-y-auto custom-scroll bg-[radial-gradient(ellipse_at_top,#131e3d_0%,#060913_68%)] p-6 md:p-10">
          <div className="max-w-4xl mx-auto">
            <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
              <div>
                <h1 className="font-display text-2xl md:text-3xl font-bold text-slate-100">
                  Leaderboard
                </h1>
                <p className="text-sm text-slate-400 mt-1">
                  {isFirebaseConfigured
                    ? 'Synced with Cloud Firestore and local runs.'
                    : 'Local browser leaderboard. Configure Firebase to share globally.'}
                </p>
              </div>
              <button
                onClick={() => setScreen('TITLE')}
                className="btn-secondary-glass flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium text-slate-200 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Back</span>
              </button>
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-900/90 border border-slate-800 rounded-xl w-fit mb-6">
              <button
                onClick={() => setLeaderboardFilter(undefined)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                  leaderboardFilter === undefined
                    ? 'bg-cyan-500/25 text-cyan-200'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                All Sectors
              </button>
              {LEVELS.map((l) => (
                <button
                  key={l.id}
                  onClick={() => setLeaderboardFilter(l.id)}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer whitespace-nowrap ${
                    leaderboardFilter === l.id
                      ? 'bg-cyan-500/25 text-cyan-200'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Sector 0{l.id}
                </button>
              ))}
            </div>

            <div className="game-panel rounded-2xl overflow-hidden">
              {loadingBoard ? (
                <div className="p-10 text-center text-sm text-slate-400">
                  Loading records...
                </div>
              ) : leaderboard.length === 0 ? (
                <div className="p-12 text-center">
                  <Trophy className="w-9 h-9 text-slate-600 mx-auto mb-3" />
                  <div className="text-base font-medium text-slate-200">
                    No Escape Records Yet
                  </div>
                  <p className="text-xs text-slate-400 mt-1 mb-5">
                    Complete any sector to record your score and clear time.
                  </p>
                  <button
                    onClick={() => startLevel(1)}
                    className="btn-primary-cyan rounded-xl px-5 py-2.5 text-sm font-semibold text-white cursor-pointer"
                  >
                    Play Sector 01
                  </button>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-slate-800 text-xs text-slate-400">
                        <th className="py-3.5 px-4 font-medium">Rank</th>
                        <th className="py-3.5 px-4 font-medium">Runner</th>
                        <th className="py-3.5 px-4 font-medium">Sector</th>
                        <th className="py-3.5 px-4 font-medium">Stars</th>
                        <th className="py-3.5 px-4 font-medium">Cores</th>
                        <th className="py-3.5 px-4 font-medium">Time</th>
                        <th className="py-3.5 px-4 font-medium text-right">
                          Score
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {leaderboard.map((row, idx) => (
                        <tr
                          key={row.id}
                          className="border-b border-slate-800/50 last:border-0 hover:bg-slate-800/30"
                        >
                          <td className="py-3 px-4 font-mono-tabular text-slate-300">
                            #{idx + 1}
                          </td>
                          <td className="py-3 px-4 font-medium text-slate-100">
                            {row.playerName}
                          </td>
                          <td className="py-3 px-4 text-slate-300">
                            {row.levelName}
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-0.5">
                              {[1, 2, 3].map((s) => (
                                <Star
                                  key={s}
                                  className={`w-3.5 h-3.5 ${
                                    row.stars >= s
                                      ? 'text-amber-400 fill-amber-400'
                                      : 'text-slate-700'
                                  }`}
                                />
                              ))}
                            </div>
                          </td>
                          <td className="py-3 px-4 font-mono-tabular text-slate-300">
                            {row.coresCollected}/{row.totalCores}
                          </td>
                          <td className="py-3 px-4 font-mono-tabular text-slate-300">
                            {formatTime(row.timeMs)}
                          </td>
                          <td className="py-3 px-4 font-mono-tabular font-semibold text-cyan-300 text-right">
                            {row.score}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* PROFILE & ACCOUNT                                                     */}
      {/* ===================================================================== */}
      {screen === 'PROFILE' && (
        <div className="relative w-full h-full overflow-y-auto custom-scroll bg-[radial-gradient(ellipse_at_top,#131e3d_0%,#060913_68%)] p-6 md:p-10">
          <div className="max-w-2xl mx-auto space-y-6">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h1 className="font-display text-2xl md:text-3xl font-bold text-slate-100">
                  Runner Profile
                </h1>
                <p className="text-sm text-slate-400 mt-1">
                  {profile.isGuest
                    ? 'Playing in offline guest mode using LocalStorage.'
                    : `Signed in as ${profile.email || profile.displayName}`}
                </p>
              </div>
              <button
                onClick={() => setScreen('TITLE')}
                className="btn-secondary-glass flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium text-slate-200 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Back</span>
              </button>
            </div>

            <div className="game-panel rounded-2xl p-6">
              <div className="grid grid-cols-3 gap-4 pb-6 mb-6 border-b border-slate-800/80">
                <div>
                  <div className="text-xs text-slate-400">Total Score</div>
                  <div className="font-mono-tabular text-xl font-bold text-cyan-300 mt-1">
                    {profile.totalScore}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-400">Stars Earned</div>
                  <div className="font-mono-tabular text-xl font-bold text-amber-300 mt-1">
                    {profile.totalStars} / {LEVELS.length * 3}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-400">Sectors Cleared</div>
                  <div className="font-mono-tabular text-xl font-bold text-slate-100 mt-1">
                    {
                      Object.values(profile.levels).filter((l) => l.completed)
                        .length
                    }{' '}
                    / {LEVELS.length}
                  </div>
                </div>
              </div>

              <form onSubmit={handleSaveCallsign} className="space-y-3">
                <label className="block text-sm font-medium text-slate-200">
                  Adventurer Callsign
                </label>
                <div className="flex gap-3">
                  <input
                    type="text"
                    maxLength={24}
                    value={callsignDraft}
                    onChange={(e) => setCallsignDraft(e.target.value)}
                    className="flex-1 rounded-xl bg-slate-900 border border-slate-700 px-4 py-2.5 text-sm text-slate-100 focus:outline-none focus:border-cyan-400"
                    placeholder="Runner G0401"
                  />
                  <button
                    type="submit"
                    className="btn-primary-cyan rounded-xl px-5 py-2.5 text-sm font-semibold text-white whitespace-nowrap cursor-pointer"
                  >
                    Save Name
                  </button>
                </div>
              </form>
            </div>

            <div className="game-panel rounded-2xl p-6">
              <h2 className="text-base font-semibold text-slate-100 mb-2">
                Cloud Account & Firebase Sync
              </h2>
              {isFirebaseConfigured ? (
                profile.isGuest ? (
                  <div className="space-y-4">
                    <p className="text-xs text-slate-400">
                      Sign in to back up progress and submit runs to the cloud
                      leaderboard.
                    </p>
                    <form onSubmit={handleFirebaseAuth} className="space-y-3">
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => setAuthMode('login')}
                          className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                            authMode === 'login'
                              ? 'bg-cyan-500/25 text-cyan-200'
                              : 'text-slate-400'
                          }`}
                        >
                          Sign In
                        </button>
                        <button
                          type="button"
                          onClick={() => setAuthMode('register')}
                          className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                            authMode === 'register'
                              ? 'bg-cyan-500/25 text-cyan-200'
                              : 'text-slate-400'
                          }`}
                        >
                          Create Account
                        </button>
                      </div>
                      <input
                        type="email"
                        required
                        value={authEmail}
                        onChange={(e) => setAuthEmail(e.target.value)}
                        placeholder="Email address"
                        className="w-full rounded-xl bg-slate-900 border border-slate-700 px-4 py-2.5 text-sm text-slate-100"
                      />
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={authPassword}
                        onChange={(e) => setAuthPassword(e.target.value)}
                        placeholder="Password (min 6 chars)"
                        className="w-full rounded-xl bg-slate-900 border border-slate-700 px-4 py-2.5 text-sm text-slate-100"
                      />
                      <div className="flex flex-wrap gap-3">
                        <button
                          type="submit"
                          className="btn-primary-cyan rounded-xl px-5 py-2.5 text-sm font-semibold text-white cursor-pointer"
                        >
                          {authMode === 'login' ? 'Sign In' : 'Register'}
                        </button>
                        <button
                          type="button"
                          onClick={handleGoogleSignIn}
                          className="btn-secondary-glass rounded-xl px-5 py-2.5 text-sm font-medium text-slate-200 cursor-pointer"
                        >
                          Continue with Google
                        </button>
                      </div>
                    </form>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-4">
                    <div className="text-sm text-slate-300">
                      Cloud Sync Active · {profile.email}
                    </div>
                    <button
                      onClick={handleSignOut}
                      className="btn-secondary-glass rounded-xl px-4 py-2 text-xs font-medium text-slate-200 cursor-pointer"
                    >
                      Sign Out
                    </button>
                  </div>
                )
              ) : (
                <div className="space-y-2 text-xs text-slate-400 leading-relaxed">
                  <p>
                    Firebase credentials are not configured, so your progress
                    and leaderboard runs are automatically saved in LocalStorage
                    with zero setup required.
                  </p>
                  <p className="text-slate-300">
                    To enable Firebase Authentication & Firestore later, add{' '}
                    <code className="font-mono-tabular text-cyan-300">
                      VITE_FIREBASE_API_KEY
                    </code>
                    ,{' '}
                    <code className="font-mono-tabular text-cyan-300">
                      VITE_FIREBASE_AUTH_DOMAIN
                    </code>
                    , and{' '}
                    <code className="font-mono-tabular text-cyan-300">
                      VITE_FIREBASE_PROJECT_ID
                    </code>{' '}
                    to your <code className="font-mono-tabular">.env</code> file
                    (see <code className="font-mono-tabular">README.md</code>).
                  </p>
                </div>
              )}

              {authFeedback && (
                <div className="mt-3 text-xs text-cyan-300">{authFeedback}</div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* ACTIVE GAMEPLAY SHELL                                                 */}
      {/* ===================================================================== */}
      {screen === 'PLAYING' && (
        <div className="relative w-full h-full overflow-hidden bg-[#050914]">
          {/* Isolated Phaser 3 + Matter.js Canvas Mount */}
          <div id="phaser-game-container" ref={gameContainerRef} className="w-full h-full" />

          {/* Unobtrusive HUD Overlay (pointer-events: none, no backdrop-filter) */}
          <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-3 md:p-5">
            {/* Top Perimeter HUD Clusters */}
            <div className="flex items-start justify-between gap-3">
              {/* Top-Left: Sector & Energy Shields */}
              <div className="hud-cluster rounded-xl px-3.5 py-2.5 flex flex-col gap-1.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-100">
                  <span className="text-cyan-300 font-mono-tabular">
                    0{hud.levelId}
                  </span>
                  <span aria-hidden="true" className="text-slate-600">
                    ·
                  </span>
                  <span className="font-display tracking-wide">
                    {hud.levelName}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <Shield className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                  <div className="flex items-center gap-1">
                    {Array.from({ length: hud.maxShields }, (_, i) => (
                      <span
                        key={i}
                        className={`h-2 w-4 rounded-sm ${
                          i < hud.shields
                            ? 'bg-cyan-400'
                            : 'bg-slate-800 border border-slate-700'
                        }`}
                      />
                    ))}
                  </div>
                  <span className="font-mono-tabular text-[11px] text-slate-300">
                    {hud.shields}/{hud.maxShields}
                  </span>
                </div>
              </div>

              {/* Top-Center: Timer, Cores, Score */}
              <div className="hud-cluster rounded-xl px-4 py-2.5 flex items-center gap-4 md:gap-6 text-xs">
                <div className="flex flex-col">
                  <span className="text-[10px] text-slate-400">Time</span>
                  <span className="font-mono-tabular text-sm font-bold text-slate-100">
                    {formatTime(hud.elapsedMs)}
                  </span>
                </div>
                <div className="h-6 w-px bg-slate-800" />
                <div className="flex flex-col">
                  <span className="text-[10px] text-slate-400">Cores</span>
                  <span className="font-mono-tabular text-sm font-bold text-cyan-300">
                    {hud.coresCollected}/{hud.totalCores}
                  </span>
                </div>
                <div className="h-6 w-px bg-slate-800" />
                <div className="flex flex-col">
                  <span className="text-[10px] text-slate-400">Score</span>
                  <span className="font-mono-tabular text-sm font-bold text-purple-300">
                    {hud.score}
                  </span>
                </div>
              </div>

              {/* Top-Right: Quick Action Buttons (pointer-events-auto) */}
              <div className="pointer-events-auto flex items-center gap-2">
                <button
                  onClick={handleToggleMute}
                  aria-label={profile.settings.muted ? 'Unmute' : 'Mute'}
                  className="hud-cluster w-10 h-10 rounded-xl flex items-center justify-center text-slate-200 hover:border-cyan-400/60 cursor-pointer"
                >
                  {profile.settings.muted ? (
                    <VolumeX className="w-4 h-4 text-rose-400" />
                  ) : (
                    <Volume2 className="w-4 h-4 text-cyan-300" />
                  )}
                </button>
                <button
                  onClick={handleRestartLevel}
                  aria-label="Restart level"
                  className="hud-cluster w-10 h-10 rounded-xl flex items-center justify-center text-slate-200 hover:border-cyan-400/60 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
                <button
                  onClick={handlePauseToggle}
                  aria-label="Pause game"
                  className="hud-cluster w-10 h-10 rounded-xl flex items-center justify-center text-slate-200 hover:border-cyan-400/60 cursor-pointer"
                >
                  <Pause className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Bottom Context Prompt + Optional Mobile Touch Controls */}
            <div className="flex items-end justify-between gap-4">
              {/* Left Touch Cluster */}
              {showTouchOverlay ? (
                <div className="pointer-events-auto flex items-center gap-3 pb-1">
                  <button
                    type="button"
                    data-active={touchActive.left}
                    aria-label="Move Left"
                    onPointerDown={(e) => {
                      e.preventDefault();
                      setTouchActive((s) => ({ ...s, left: true }));
                      gameInstanceRef.current?.setTouchLeft(true);
                    }}
                    onPointerUp={() => {
                      setTouchActive((s) => ({ ...s, left: false }));
                      gameInstanceRef.current?.setTouchLeft(false);
                    }}
                    onPointerLeave={() => {
                      setTouchActive((s) => ({ ...s, left: false }));
                      gameInstanceRef.current?.setTouchLeft(false);
                    }}
                    onPointerCancel={() => {
                      setTouchActive((s) => ({ ...s, left: false }));
                      gameInstanceRef.current?.setTouchLeft(false);
                    }}
                    className="touch-control-btn w-15 h-15 rounded-2xl flex items-center justify-center text-slate-100"
                  >
                    <ArrowLeft className="w-6 h-6" />
                  </button>
                  <button
                    type="button"
                    data-active={touchActive.right}
                    aria-label="Move Right"
                    onPointerDown={(e) => {
                      e.preventDefault();
                      setTouchActive((s) => ({ ...s, right: true }));
                      gameInstanceRef.current?.setTouchRight(true);
                    }}
                    onPointerUp={() => {
                      setTouchActive((s) => ({ ...s, right: false }));
                      gameInstanceRef.current?.setTouchRight(false);
                    }}
                    onPointerLeave={() => {
                      setTouchActive((s) => ({ ...s, right: false }));
                      gameInstanceRef.current?.setTouchRight(false);
                    }}
                    onPointerCancel={() => {
                      setTouchActive((s) => ({ ...s, right: false }));
                      gameInstanceRef.current?.setTouchRight(false);
                    }}
                    className="touch-control-btn w-15 h-15 rounded-2xl flex items-center justify-center text-slate-100"
                  >
                    <ArrowRight className="w-6 h-6" />
                  </button>
                </div>
              ) : (
                <div />
              )}

              {/* Contextual Pendulum Action Cue */}
              <div className="mb-1 hidden sm:block">
                {(hud.canGrab || hud.isSwinging) && (
                  <div className="hud-cluster rounded-lg px-3.5 py-1.5 text-xs font-medium text-cyan-200">
                    {hud.isSwinging
                      ? 'Hold A / D to build momentum · Press E to release'
                      : 'Pendulum in range · Press E to grab'}
                  </div>
                )}
              </div>

              {/* Right Touch Cluster */}
              {showTouchOverlay ? (
                <div className="pointer-events-auto flex items-center gap-3 pb-1">
                  <button
                    type="button"
                    data-active={touchActive.grab}
                    aria-label="Grab or Release Pendulum"
                    onPointerDown={(e) => {
                      e.preventDefault();
                      setTouchActive((s) => ({ ...s, grab: true }));
                      gameInstanceRef.current?.triggerTouchGrab();
                    }}
                    onPointerUp={() =>
                      setTouchActive((s) => ({ ...s, grab: false }))
                    }
                    onPointerCancel={() =>
                      setTouchActive((s) => ({ ...s, grab: false }))
                    }
                    className={`touch-control-btn w-16 h-16 rounded-2xl flex flex-col items-center justify-center gap-0.5 text-xs font-semibold ${
                      hud.canGrab || hud.isSwinging
                        ? 'text-cyan-200 border-cyan-400'
                        : 'text-slate-200'
                    }`}
                  >
                    <Link2 className="w-5 h-5" />
                    <span>{hud.isSwinging ? 'Drop' : 'Grab'}</span>
                  </button>
                  <button
                    type="button"
                    data-active={touchActive.jump}
                    aria-label="Jump"
                    onPointerDown={(e) => {
                      e.preventDefault();
                      setTouchActive((s) => ({ ...s, jump: true }));
                      gameInstanceRef.current?.triggerTouchJump();
                    }}
                    onPointerUp={() =>
                      setTouchActive((s) => ({ ...s, jump: false }))
                    }
                    onPointerCancel={() =>
                      setTouchActive((s) => ({ ...s, jump: false }))
                    }
                    className="touch-control-btn w-16 h-16 rounded-2xl flex flex-col items-center justify-center gap-0.5 text-xs font-semibold text-slate-100"
                  >
                    <ArrowUp className="w-5 h-5" />
                    <span>Jump</span>
                  </button>
                </div>
              ) : (
                <div />
              )}
            </div>
          </div>

          {/* ================================================================= */}
          {/* PAUSE MODAL                                                       */}
          {/* ================================================================= */}
          {overlay === 'PAUSED' && (
            <div className="absolute inset-0 z-30 flex items-center justify-center bg-slate-950/75 p-4">
              <div className="game-panel rounded-2xl p-7 w-full max-w-sm text-center">
                <h2 className="font-display text-2xl font-bold text-slate-100 mb-1">
                  Paused
                </h2>
                <p className="text-xs text-slate-400 mb-6">
                  Sector 0{hud.levelId} · {hud.levelName}
                </p>

                <div className="space-y-2.5">
                  <button
                    onClick={handlePauseToggle}
                    className="btn-primary-cyan w-full rounded-xl py-3 text-sm font-semibold text-white cursor-pointer"
                  >
                    Resume
                  </button>
                  <button
                    onClick={handleRestartLevel}
                    className="btn-secondary-glass w-full rounded-xl py-2.5 text-sm font-medium text-slate-200 cursor-pointer"
                  >
                    Restart Sector
                  </button>
                  <button
                    onClick={() => handleExitToMenu('LEVEL_SELECT')}
                    className="btn-secondary-glass w-full rounded-xl py-2.5 text-sm font-medium text-slate-200 cursor-pointer"
                  >
                    Level Select
                  </button>
                  <button
                    onClick={() => handleExitToMenu('TITLE')}
                    className="btn-secondary-glass w-full rounded-xl py-2.5 text-sm font-medium text-slate-400 cursor-pointer"
                  >
                    Main Menu
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ================================================================= */}
          {/* VICTORY MODAL                                                     */}
          {/* ================================================================= */}
          {overlay === 'VICTORY' && completionResult && (
            <div className="absolute inset-0 z-30 flex items-center justify-center bg-slate-950/80 p-4">
              <div className="game-panel rounded-2xl p-7 w-full max-w-md text-center">
                <div className="w-12 h-12 rounded-2xl bg-cyan-500/15 border border-cyan-400/40 flex items-center justify-center mx-auto mb-4">
                  <Award className="w-6 h-6 text-cyan-300" />
                </div>

                <div className="text-xs text-cyan-300 font-medium mb-1">
                  Sector 0{completionResult.levelId} Cleared
                </div>
                <h2 className="font-display text-2xl font-bold text-slate-100">
                  {completionResult.levelName}
                </h2>

                {/* Earned Stars */}
                <div className="flex items-center justify-center gap-2 my-5">
                  {[1, 2, 3].map((s) => (
                    <Star
                      key={s}
                      className={`w-8 h-8 ${
                        completionResult.stars >= s
                          ? 'text-amber-400 fill-amber-400 drop-shadow-[0_0_12px_rgba(251,191,36,0.5)]'
                          : 'text-slate-700'
                      }`}
                    />
                  ))}
                </div>

                {/* Summary Metrics */}
                <div className="grid grid-cols-3 gap-3 py-4 border-y border-slate-800/80 mb-6 text-xs">
                  <div>
                    <div className="text-slate-400">Time</div>
                    <div className="font-mono-tabular text-base font-bold text-slate-100 mt-0.5">
                      {formatTime(completionResult.timeMs)}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400">Cores</div>
                    <div className="font-mono-tabular text-base font-bold text-cyan-300 mt-0.5">
                      {completionResult.coresCollected}/
                      {completionResult.totalCores}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400">Score</div>
                    <div className="font-mono-tabular text-base font-bold text-purple-300 mt-0.5">
                      {completionResult.score}
                    </div>
                  </div>
                </div>

                {completionResult.isNewBest && (
                  <div className="text-xs font-medium text-amber-300 mb-4">
                    New Personal Best Score
                  </div>
                )}

                <div className="space-y-2.5">
                  {hasNextLevel ? (
                    <button
                      onClick={() => startLevel(activeLevelId + 1)}
                      className="btn-primary-cyan w-full rounded-xl py-3 text-sm font-semibold text-white cursor-pointer"
                    >
                      Next Sector (0{activeLevelId + 1})
                    </button>
                  ) : (
                    <button
                      onClick={() => handleExitToMenu('LEADERBOARD')}
                      className="btn-primary-cyan w-full rounded-xl py-3 text-sm font-semibold text-white cursor-pointer"
                    >
                      View Leaderboard
                    </button>
                  )}

                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      onClick={handleRestartLevel}
                      className="btn-secondary-glass rounded-xl py-2.5 text-sm font-medium text-slate-200 cursor-pointer"
                    >
                      Play Again
                    </button>
                    <button
                      onClick={() => handleExitToMenu('LEVEL_SELECT')}
                      className="btn-secondary-glass rounded-xl py-2.5 text-sm font-medium text-slate-200 cursor-pointer"
                    >
                      Level Select
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ================================================================= */}
          {/* GAME OVER MODAL                                                   */}
          {/* ================================================================= */}
          {overlay === 'GAME_OVER' && (
            <div className="absolute inset-0 z-30 flex items-center justify-center bg-slate-950/82 p-4">
              <div className="game-panel rounded-2xl p-7 w-full max-w-sm text-center">
                <div className="text-xs font-medium text-rose-400 mb-1">
                  Energy Shields Depleted
                </div>
                <h2 className="font-display text-2xl font-bold text-slate-100 mb-2">
                  Run Terminated
                </h2>
                <p className="text-xs text-slate-400 mb-5">
                  Sector 0{hud.levelId} · {hud.levelName}
                </p>

                <div className="grid grid-cols-2 gap-3 py-3.5 border-y border-slate-800/80 mb-6 text-xs">
                  <div>
                    <div className="text-slate-400">Cores</div>
                    <div className="font-mono-tabular text-base font-bold text-cyan-300 mt-0.5">
                      {hud.coresCollected}/{hud.totalCores}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400">Score</div>
                    <div className="font-mono-tabular text-base font-bold text-slate-100 mt-0.5">
                      {hud.score}
                    </div>
                  </div>
                </div>

                <div className="space-y-2.5">
                  <button
                    onClick={handleRestartLevel}
                    className="btn-primary-cyan w-full rounded-xl py-3 text-sm font-semibold text-white cursor-pointer"
                  >
                    Retry Sector
                  </button>
                  <button
                    onClick={() => handleExitToMenu('LEVEL_SELECT')}
                    className="btn-secondary-glass w-full rounded-xl py-2.5 text-sm font-medium text-slate-200 cursor-pointer"
                  >
                    Level Select
                  </button>
                  <button
                    onClick={() => handleExitToMenu('TITLE')}
                    className="btn-secondary-glass w-full rounded-xl py-2.5 text-sm font-medium text-slate-400 cursor-pointer"
                  >
                    Main Menu
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

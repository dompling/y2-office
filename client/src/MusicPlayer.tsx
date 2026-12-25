// The office record player. Every track is generated live with WebAudio —
// chord progressions, bass, brushed drums, rain and vinyl crackle are all
// synthesised in the browser, so playback never depends on an external
// audio file or stream. Playback is purely local: anyone who can see the
// office (boss or visiting employee) can put a record on.
import { useCallback, useEffect, useRef, useState } from "react";

type TrackStyle = "lofi" | "jazz" | "rain" | "night";

export interface Track {
  id: string;
  title: string;
  mood: string;
  tag: string;
  bpm: number;
  color: string;
  style: TrackStyle;
  /** Chord voicings as MIDI notes, one per bar. */
  chords: number[][];
  /** Bass root (MIDI) per bar. */
  roots: number[];
  /** Melody pool (MIDI). */
  melody: number[];
  swing: number;
}

export const TRACKS: Track[] = [
  {
    id: "lofi-afternoon",
    title: "午后工位",
    mood: "lofi · 键盘声里垫一点暖意",
    tag: "专注",
    bpm: 72,
    color: "#ff6b4a",
    style: "lofi",
    chords: [
      [53, 57, 60, 64], // Fmaj7
      [52, 55, 59, 62], // Em7
      [50, 53, 57, 60], // Dm7
      [48, 52, 55, 59], // Cmaj7
    ],
    roots: [41, 40, 38, 36],
    melody: [69, 72, 74, 76, 79, 81],
    swing: 0.18,
  },
  {
    id: "jazz-cafe",
    title: "咖啡角爵士",
    mood: "摇摆爵士 · 像楼下咖啡馆的现场",
    tag: "提神",
    bpm: 112,
    color: "#d97706",
    style: "jazz",
    chords: [
      [50, 53, 57, 60], // Dm7
      [55, 59, 62, 65], // G7
      [48, 52, 55, 59], // Cmaj7
      [57, 61, 64, 67], // A7
    ],
    roots: [38, 43, 36, 45],
    melody: [69, 71, 72, 74, 76, 79, 81, 83],
    swing: 0.62,
  },
  {
    id: "rain-window",
    title: "雨夜窗边",
    mood: "雨声钢琴 · 适合加班到深夜",
    tag: "安静",
    bpm: 60,
    color: "#3b82f6",
    style: "rain",
    chords: [
      [57, 60, 64], // Am
      [53, 57, 60], // F
      [60, 64, 67], // C
      [55, 59, 62], // G
    ],
    roots: [45, 41, 48, 43],
    melody: [69, 72, 76, 79, 81],
    swing: 0,
  },
  {
    id: "night-shift",
    title: "夜班电台",
    mood: "星空慢摇 · 合成器垫着夜色",
    tag: "放空",
    bpm: 66,
    color: "#7c3aed",
    style: "night",
    chords: [
      [48, 55, 59, 62, 64], // Cmaj9
      [45, 52, 55, 60], // Am7
      [41, 48, 53, 57], // Fmaj7
      [43, 50, 55, 59], // G
    ],
    roots: [36, 33, 29, 31],
    melody: [72, 74, 76, 79, 81, 84],
    swing: 0.1,
  },
];

const midiHz = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);

interface TrackBus {
  input: GainNode;
  sources: AudioBufferSourceNode[];
  timer: number;
}

/**
 * Generative music engine: a 16th-note step scheduler that voices each
 * track's chord progression with style-specific patterns. Pausing suspends
 * the AudioContext, which freezes the scheduler clock with it.
 */
class MusicEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private bus: TrackBus | null = null;
  private track: Track | null = null;
  private step = 0;
  private nextStepTime = 0;
  private startedAtCtxTime = 0;
  volume = 0.7;

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) throw new Error("unsupported");
      this.ctx = new Ctor();
      const compressor = this.ctx.createDynamicsCompressor();
      compressor.threshold.value = -18;
      compressor.ratio.value = 4;
      compressor.connect(this.ctx.destination);
      this.master = this.ctx.createGain();
      this.master.gain.value = this.volume * this.volume;
      this.master.connect(compressor);
      // Shared white-noise buffer for hats, brushes, rain and crackle.
      const len = this.ctx.sampleRate * 2;
      this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        last = (last + 0.02 * white) / 1.02; // soften toward pink
        data[i] = (white * 0.55 + last * 2.2) * 0.7;
      }
    }
    return this.ctx;
  }

  setVolume(v: number) {
    this.volume = v;
    if (this.ctx && this.master) {
      this.master.gain.setTargetAtTime(v * v, this.ctx.currentTime, 0.03);
    }
  }

  /** Start (or switch to) a track and make sure the context is running. */
  async play(track: Track) {
    const ctx = this.ensureContext();
    await ctx.resume();
    if (this.track?.id === track.id && this.bus) return;
    this.stopBus();
    this.track = track;
    this.step = 0;
    this.startedAtCtxTime = ctx.currentTime;
    this.nextStepTime = ctx.currentTime + 0.08;

    const input = ctx.createGain();
    input.gain.value = 0;
    input.gain.setTargetAtTime(1, ctx.currentTime, 0.25);
    if (this.master) input.connect(this.master);

    // Gentle echo for the rain / night tracks.
    if (track.style === "rain" || track.style === "night") {
      const delay = ctx.createDelay(1);
      delay.delayTime.value = track.style === "rain" ? 0.38 : 0.46;
      const feedback = ctx.createGain();
      feedback.gain.value = 0.34;
      const wet = ctx.createGain();
      wet.gain.value = 0.22;
      input.connect(delay);
      delay.connect(feedback);
      feedback.connect(delay);
      delay.connect(wet);
      if (this.master) wet.connect(this.master);
    }

    const bus: TrackBus = { input, sources: [], timer: 0 };
    this.bus = bus;
    this.startAmbience(track, bus);
    bus.timer = window.setInterval(() => this.schedule(), 90);
    this.schedule();
  }

  async pause() {
    if (this.ctx && this.ctx.state === "running") await this.ctx.suspend();
  }

  async resume() {
    const ctx = this.ensureContext();
    await ctx.resume();
  }

  dispose() {
    this.stopBus();
    if (this.ctx) void this.ctx.close().catch(() => undefined);
    this.ctx = null;
    this.master = null;
    this.track = null;
  }

  /** Seconds since this track started (frozen while suspended). */
  elapsed(): number {
    if (!this.ctx || !this.track) return 0;
    return Math.max(0, this.ctx.currentTime - this.startedAtCtxTime);
  }

  /** 0..1 through one full chord-progression cycle. */
  cycleProgress(): number {
    if (!this.ctx || !this.track) return 0;
    const cycleSteps = this.track.chords.length * 16;
    const stepDur = 60 / this.track.bpm / 4;
    const stepsDone = this.elapsed() / stepDur;
    return (stepsDone % cycleSteps) / cycleSteps;
  }

  private stopBus() {
    if (!this.bus || !this.ctx) return;
    const bus = this.bus;
    this.bus = null;
    window.clearInterval(bus.timer);
    const now = this.ctx.currentTime;
    bus.input.gain.cancelScheduledValues(now);
    bus.input.gain.setTargetAtTime(0, now, 0.08);
    for (const src of bus.sources) {
      try {
        src.stop(now + 0.35);
      } catch {
        /* already stopped */
      }
    }
    window.setTimeout(() => bus.input.disconnect(), 500);
  }

  private startAmbience(track: Track, bus: TrackBus) {
    if (!this.ctx || !this.noiseBuffer) return;
    const ctx = this.ctx;
    const loop = (filterType: BiquadFilterType, freq: number, gain: number) => {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = filterType;
      filter.frequency.value = freq;
      const g = ctx.createGain();
      g.gain.value = gain;
      src.connect(filter);
      filter.connect(g);
      g.connect(bus.input);
      src.start();
      bus.sources.push(src);
    };
    if (track.style === "rain") loop("lowpass", 1300, 0.16);
    if (track.style === "lofi") loop("highpass", 3200, 0.012); // vinyl hiss
    if (track.style === "jazz") loop("lowpass", 420, 0.02); // café murmur
    if (track.style === "night") loop("lowpass", 300, 0.012);
  }

  private schedule() {
    if (!this.ctx || !this.track || !this.bus) return;
    const ahead = this.ctx.currentTime + 0.28;
    const stepDur = 60 / this.track.bpm / 4;
    while (this.nextStepTime < ahead) {
      const swingDelay = this.step % 4 === 2 ? stepDur * this.track.swing : 0;
      this.playStep(this.track, this.step, this.nextStepTime + swingDelay, stepDur);
      this.step += 1;
      this.nextStepTime += stepDur;
    }
  }

  // ---- voices ----------------------------------------------------------

  private tone(
    midi: number,
    time: number,
    dur: number,
    opts: {
      type?: OscillatorType;
      gain?: number;
      attack?: number;
      filterFreq?: number;
      detune?: number;
    } = {},
  ) {
    if (!this.ctx || !this.bus) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = opts.type ?? "triangle";
    osc.frequency.value = midiHz(midi);
    if (opts.detune) osc.detune.value = opts.detune;
    const g = ctx.createGain();
    const peak = opts.gain ?? 0.12;
    const attack = opts.attack ?? 0.01;
    g.gain.setValueAtTime(0, time);
    g.gain.linearRampToValueAtTime(peak, time + attack);
    g.gain.exponentialRampToValueAtTime(0.0008, time + dur);
    let head: AudioNode = osc;
    if (opts.filterFreq) {
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = opts.filterFreq;
      osc.connect(filter);
      head = filter;
    }
    head.connect(g);
    g.connect(this.bus.input);
    osc.start(time);
    osc.stop(time + dur + 0.05);
  }

  private noiseHit(
    time: number,
    dur: number,
    opts: { type: BiquadFilterType; freq: number; gain: number; q?: number },
  ) {
    if (!this.ctx || !this.bus || !this.noiseBuffer) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.playbackRate.value = 0.9 + Math.random() * 0.2;
    const filter = ctx.createBiquadFilter();
    filter.type = opts.type;
    filter.frequency.value = opts.freq;
    filter.Q.value = opts.q ?? 0.8;
    const g = ctx.createGain();
    g.gain.setValueAtTime(opts.gain, time);
    g.gain.exponentialRampToValueAtTime(0.0008, time + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.bus.input);
    src.start(time, Math.random() * 1.5);
    src.stop(time + dur + 0.05);
  }

  private kick(time: number, gain = 0.5) {
    if (!this.ctx || !this.bus) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(130, time);
    osc.frequency.exponentialRampToValueAtTime(44, time + 0.12);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, time);
    g.gain.exponentialRampToValueAtTime(0.0008, time + 0.22);
    osc.connect(g);
    g.connect(this.bus.input);
    osc.start(time);
    osc.stop(time + 0.26);
  }

  // ---- per-style step patterns -----------------------------------------

  private playStep(track: Track, step: number, time: number, stepDur: number) {
    const bar = Math.floor(step / 16) % track.chords.length;
    const s = step % 16;
    const chord = track.chords[bar] ?? [];
    const root = track.roots[bar] ?? 36;
    const barDur = stepDur * 16;

    switch (track.style) {
      case "lofi": {
        if (s === 0 || s === 7) {
          for (const note of chord) {
            this.tone(note, time, stepDur * 7, {
              type: "triangle",
              gain: 0.055,
              attack: 0.02,
              filterFreq: 1100,
              detune: (Math.random() - 0.5) * 7,
            });
          }
        }
        if (s === 0) this.tone(root + 12, time, stepDur * 6, { type: "sine", gain: 0.22 });
        if (s === 10) this.tone(root + 19, time, stepDur * 4, { type: "sine", gain: 0.14 });
        if (s === 0 || s === 10) this.kick(time, 0.42);
        if (s === 4 || s === 12) {
          this.noiseHit(time, 0.16, { type: "bandpass", freq: 1800, gain: 0.16, q: 0.7 });
        }
        if (s % 2 === 0) {
          this.noiseHit(time, s % 4 === 2 ? 0.09 : 0.04, {
            type: "highpass",
            freq: 7000,
            gain: s % 4 === 0 ? 0.05 : 0.035,
          });
        }
        if (s % 2 === 0 && Math.random() < 0.16) {
          const note = track.melody[Math.floor(Math.random() * track.melody.length)] ?? 72;
          this.tone(note, time, stepDur * 5, {
            type: "sine",
            gain: 0.07,
            attack: 0.015,
            filterFreq: 2400,
          });
        }
        if (Math.random() < 0.05) {
          // Vinyl pop.
          this.noiseHit(time + Math.random() * stepDur, 0.015, {
            type: "highpass",
            freq: 2500,
            gain: 0.05 + Math.random() * 0.06,
          });
        }
        break;
      }
      case "jazz": {
        // Walking bass on every quarter.
        if (s % 4 === 0) {
          const walk = [0, 7, 9, 11][s / 4] ?? 0;
          const nextRoot = track.roots[(bar + 1) % track.roots.length] ?? root;
          const note = s === 12 ? nextRoot + 11 : root + 12 + walk;
          this.tone(note, time, stepDur * 3.6, { type: "triangle", gain: 0.2, filterFreq: 700 });
        }
        // Piano comping stabs.
        if (s === 0 || s === 6 || s === 10) {
          for (const note of chord) {
            this.tone(note + 12, time, stepDur * 3.2, {
              type: "triangle",
              gain: 0.045,
              attack: 0.005,
              filterFreq: 3200,
            });
          }
        }
        // Ride cymbal: ding, ding-a-ding.
        if (s % 4 === 0 || s % 4 === 2) {
          this.noiseHit(time, 0.14, { type: "highpass", freq: 8500, gain: 0.045 });
        }
        if (s === 4 || s === 12) {
          this.noiseHit(time, 0.12, { type: "bandpass", freq: 2400, gain: 0.07, q: 0.6 });
        }
        if (s % 2 === 0 && Math.random() < 0.3) {
          const note = track.melody[Math.floor(Math.random() * track.melody.length)] ?? 74;
          this.tone(note, time, stepDur * 3.4, {
            type: "triangle",
            gain: 0.06,
            attack: 0.008,
            filterFreq: 3600,
          });
        }
        break;
      }
      case "rain": {
        // Slow arpeggio over the rain.
        if (s % 2 === 0) {
          const idx = (s / 2) % (chord.length + 1);
          const note =
            idx < chord.length ? (chord[idx] ?? 60) + 12 : (chord[0] ?? 60) + 24;
          this.tone(note, time, stepDur * 7, {
            type: "sine",
            gain: 0.09,
            attack: 0.01,
            filterFreq: 2600,
          });
          this.tone(note + 12, time, stepDur * 5, { type: "sine", gain: 0.018 });
        }
        if (s === 0) {
          this.tone(root + 12, time, barDur * 0.95, {
            type: "sine",
            gain: 0.13,
            attack: 0.08,
          });
        }
        if (s === 8 && Math.random() < 0.7) {
          const note = track.melody[Math.floor(Math.random() * track.melody.length)] ?? 76;
          this.tone(note + 12, time, stepDur * 8, { type: "sine", gain: 0.045, attack: 0.02 });
        }
        break;
      }
      case "night": {
        if (s === 0) {
          for (const note of chord) {
            this.tone(note + 12, time, barDur * 1.05, {
              type: "sawtooth",
              gain: 0.016,
              attack: barDur * 0.3,
              filterFreq: 900,
              detune: (Math.random() - 0.5) * 9,
            });
            this.tone(note + 12, time, barDur * 1.05, {
              type: "triangle",
              gain: 0.03,
              attack: barDur * 0.25,
              filterFreq: 1400,
            });
          }
          this.tone(root + 12, time, barDur * 0.95, {
            type: "sine",
            gain: 0.17,
            attack: 0.1,
          });
        }
        if (s % 4 === 0) {
          this.noiseHit(time, 0.05, { type: "highpass", freq: 9000, gain: 0.016 });
        }
        if (s % 2 === 0 && Math.random() < 0.2) {
          const note = track.melody[Math.floor(Math.random() * track.melody.length)] ?? 79;
          this.tone(note, time, stepDur * 9, {
            type: "sine",
            gain: 0.065,
            attack: 0.01,
            filterFreq: 3800,
          });
        }
        break;
      }
    }
  }
}

export interface MusicPlayerState {
  trackIndex: number;
  track: Track;
  isPlaying: boolean;
  volume: number;
  elapsed: number;
  progress: number;
  error: string;
  toggle: () => void;
  select: (index: number) => void;
  next: () => void;
  prev: () => void;
  setVolume: (v: number) => void;
}

export function useMusicPlayer(): MusicPlayerState {
  const engineRef = useRef<MusicEngine | null>(null);
  if (!engineRef.current) engineRef.current = new MusicEngine();
  const [trackIndex, setTrackIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [volume, setVolumeState] = useState(0.7);
  const [elapsed, setElapsed] = useState(0);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const track = TRACKS[trackIndex] ?? (TRACKS[0] as Track);

  useEffect(() => {
    const engine = engineRef.current;
    return () => engine?.dispose();
  }, []);

  useEffect(() => {
    if (!isPlaying) return;
    const engine = engineRef.current;
    if (!engine) return;
    const tick = () => {
      setElapsed(engine.elapsed());
      setProgress(engine.cycleProgress());
    };
    tick();
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [isPlaying, trackIndex]);

  const start = useCallback((index: number) => {
    const engine = engineRef.current;
    const next = TRACKS[index];
    if (!engine || !next) return;
    setTrackIndex(index);
    setElapsed(0);
    setProgress(0);
    engine
      .play(next)
      .then(() => {
        setIsPlaying(true);
        setError("");
      })
      .catch(() => setError("这个浏览器放不了唱片，换个浏览器试试。"));
  }, []);

  const toggle = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    if (isPlaying) {
      engine
        .pause()
        .then(() => setIsPlaying(false))
        .catch(() => setError("暂停没成功，再点一下试试。"));
    } else if (elapsed > 0) {
      engine
        .resume()
        .then(() => {
          setIsPlaying(true);
          setError("");
        })
        .catch(() => setError("这个浏览器放不了唱片，换个浏览器试试。"));
    } else {
      start(trackIndex);
    }
  }, [isPlaying, elapsed, start, trackIndex]);

  const select = useCallback(
    (index: number) => {
      if (index === trackIndex && (isPlaying || elapsed > 0)) {
        toggle();
      } else {
        start(index);
      }
    },
    [trackIndex, isPlaying, elapsed, toggle, start],
  );

  const next = useCallback(() => {
    start((trackIndex + 1) % TRACKS.length);
  }, [start, trackIndex]);

  const prev = useCallback(() => {
    start((trackIndex - 1 + TRACKS.length) % TRACKS.length);
  }, [start, trackIndex]);

  const setVolume = useCallback((v: number) => {
    setVolumeState(v);
    engineRef.current?.setVolume(v);
  }, []);

  return {
    trackIndex,
    track,
    isPlaying,
    volume,
    elapsed,
    progress,
    error,
    toggle,
    select,
    next,
    prev,
    setVolume,
  };
}

function formatElapsed(seconds: number): string {
  const total = Math.floor(seconds);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

function PrevIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-6 w-6" fill="currentColor">
      <path d="M6 5h2v14H6zM20 5v14L9.5 12z" />
    </svg>
  );
}
function NextIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-6 w-6" fill="currentColor">
      <path d="M16 5h2v14h-2zM4 5v14l10.5-7z" />
    </svg>
  );
}
function PlayIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="ml-0.5 h-8 w-8" fill="currentColor">
      <path d="M7 4.5v15l13-7.5z" />
    </svg>
  );
}
function PauseIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-8 w-8" fill="currentColor">
      <path d="M6.5 4.5h4v15h-4zM13.5 4.5h4v15h-4z" />
    </svg>
  );
}
function VolumeIcon({ muted }: { muted: boolean }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-5 w-5 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M11 5 6.5 9H3v6h3.5L11 19z" fill="currentColor" stroke="none" />
      {muted ? (
        <path d="m15 9.5 5 5m0-5-5 5" />
      ) : (
        <>
          <path d="M14.5 9.5a4 4 0 0 1 0 5" />
          <path d="M17 7a7.5 7.5 0 0 1 0 10" />
        </>
      )}
    </svg>
  );
}

/** The record-player drawer body: spinning vinyl, transport, track list. */
export function MusicDrawer({ player }: { player: MusicPlayerState }) {
  const { track, isPlaying } = player;
  return (
    <div>
      <div className="flex items-center gap-4">
        {/* Vinyl disc */}
        <div className="relative h-28 w-28 shrink-0" aria-hidden="true">
          <div
            className={`absolute inset-0 rounded-full shadow-[0_10px_24px_rgba(20,48,46,0.35)] ${
              isPlaying ? "vinyl-spinning" : ""
            }`}
            style={{
              background:
                "repeating-radial-gradient(circle at 50% 50%, #1c2422 0 2px, #2b3532 2px 4px)",
            }}
          >
            <div
              className="absolute inset-0 m-auto h-11 w-11 rounded-full ring-2 ring-white/25 transition-colors duration-500"
              style={{ backgroundColor: track.color }}
            >
              <div className="absolute inset-0 m-auto h-2.5 w-2.5 rounded-full bg-[var(--surface)]" />
            </div>
            <div className="absolute left-1/2 top-2 h-2 w-2 -translate-x-1/2 rounded-full bg-white/70" />
          </div>
          {/* Tonearm */}
          <div
            className="absolute -right-1 -top-1 h-16 w-1.5 origin-top rounded-full bg-[#94a3b8] shadow transition-transform duration-700"
            style={{ transform: `rotate(${isPlaying ? 32 : 8}deg)` }}
          >
            <div className="absolute -left-1.5 -top-1.5 h-4 w-4 rounded-full bg-[#475569] ring-2 ring-white/60" />
            <div className="absolute -left-1 bottom-0 h-3.5 w-3.5 rounded-[4px] bg-[#334155]" />
          </div>
        </div>

        <div className="min-w-0 flex-1">
          <p className="truncate text-xl font-black leading-tight">{track.title}</p>
          <p className="mt-0.5 text-sm leading-snug text-[var(--dim)]">{track.mood}</p>
          <p className="mt-2 flex items-center gap-2 text-sm tabular-nums text-[var(--dim)]">
            <span
              aria-hidden="true"
              className="inline-flex h-3.5 items-end gap-[2.5px]"
            >
              {[0, 1, 2, 3].map((i) => (
                <span
                  key={i}
                  className={`w-[3px] rounded-full ${isPlaying ? "eq-bar" : ""}`}
                  style={{
                    height: isPlaying ? undefined : 4,
                    backgroundColor: track.color,
                    animationDelay: `${i * 0.14}s`,
                  }}
                />
              ))}
            </span>
            {isPlaying ? "正在播放" : player.elapsed > 0 ? "已暂停" : "还没放"} ·{" "}
            {formatElapsed(player.elapsed)}
          </p>
          {/* One chord-progression cycle */}
          <div
            aria-hidden="true"
            className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-[var(--surface-alt)]"
          >
            <div
              className="h-full rounded-full transition-[width] duration-300 ease-linear"
              style={{ width: `${Math.round(player.progress * 100)}%`, backgroundColor: track.color }}
            />
          </div>
        </div>
      </div>

      {/* Transport */}
      <div className="mt-5 flex items-center justify-center gap-5">
        <button
          type="button"
          aria-label="上一首"
          className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--surface-alt)] text-[var(--text)] transition-transform active:scale-90"
          onClick={player.prev}
        >
          <PrevIcon />
        </button>
        <button
          type="button"
          aria-label={isPlaying ? "暂停" : "播放"}
          className="flex h-16 w-16 items-center justify-center rounded-full text-white shadow-lg transition-transform active:scale-90"
          style={{ backgroundColor: track.color }}
          onClick={player.toggle}
        >
          {isPlaying ? <PauseIcon /> : <PlayIcon />}
        </button>
        <button
          type="button"
          aria-label="下一首"
          className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--surface-alt)] text-[var(--text)] transition-transform active:scale-90"
          onClick={player.next}
        >
          <NextIcon />
        </button>
      </div>

      {/* Volume */}
      <div className="mt-4 flex items-center gap-2.5 px-1 text-[var(--dim)]">
        <VolumeIcon muted={player.volume === 0} />
        <label className="sr-only" htmlFor="music-volume">
          音量
        </label>
        <input
          id="music-volume"
          aria-label="音量"
          type="range"
          min={0}
          max={100}
          step={1}
          value={Math.round(player.volume * 100)}
          onChange={(e) => player.setVolume(Number(e.target.value) / 100)}
          className="music-volume min-h-0 flex-1"
          style={{ accentColor: track.color }}
        />
        <span className="w-9 text-right text-sm tabular-nums">
          {Math.round(player.volume * 100)}%
        </span>
      </div>

      {player.error && (
        <p role="alert" className="pop-in mt-3 inline-block rounded-full bg-[var(--danger-solid)] px-3 py-1 text-xs font-semibold text-white shadow-lg">
          {player.error}
        </p>
      )}

      {/* Track list */}
      <ul className="mt-4 space-y-2">
        {TRACKS.map((item, i) => {
          const active = i === player.trackIndex;
          return (
            <li key={item.id}>
              <button
                type="button"
                aria-pressed={active}
                aria-label={`${active && isPlaying ? "暂停" : "播放"}《${item.title}》`}
                className={`flex w-full items-center gap-3 rounded-2xl px-3.5 py-3 text-left transition-transform active:scale-[0.98] ${
                  active ? "bg-[var(--surface-alt)] ring-1 ring-[var(--border)]" : "bg-[var(--surface-alt)]/50"
                }`}
                onClick={() => player.select(i)}
              >
                <span
                  aria-hidden="true"
                  className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full"
                  style={{
                    background:
                      "repeating-radial-gradient(circle at 50% 50%, #1c2422 0 1.5px, #2b3532 1.5px 3px)",
                  }}
                >
                  <span
                    className="h-4 w-4 rounded-full ring-1 ring-white/30"
                    style={{ backgroundColor: item.color }}
                  />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-bold leading-tight">{item.title}</span>
                  <span className="block truncate text-xs text-[var(--dim)]">{item.mood}</span>
                </span>
                <span
                  className="shrink-0 rounded-full border border-[var(--control-border)] bg-[var(--surface)] px-2 py-0.5 text-xs font-semibold text-[var(--text)]"
                >
                  {item.tag}
                </span>
                {active && (
                  <span aria-hidden="true" className="flex h-4 shrink-0 items-end gap-[2.5px]">
                    {[0, 1, 2].map((bar) => (
                      <span
                        key={bar}
                        className={`w-[3px] rounded-full ${isPlaying ? "eq-bar" : ""}`}
                        style={{
                          height: isPlaying ? undefined : 4,
                          backgroundColor: item.color,
                          animationDelay: `${bar * 0.16}s`,
                        }}
                      />
                    ))}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
      <p className="mt-4 px-1 text-sm leading-relaxed text-[var(--dim)]">
        谁路过都能点开听一首，关上抽屉音乐也不会停——员工干活时也能跟着晃。
      </p>
    </div>
  );
}

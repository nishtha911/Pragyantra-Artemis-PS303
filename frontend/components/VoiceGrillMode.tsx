"use client";

import { useCallback, useRef, useState } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  Flame,
  Mic,
  MicOff,
  RotateCcw,
  Volume2,
  Zap,
  Brain,
  Heart,
  XCircle,
  Trophy,
} from "lucide-react";
import { analyzeVoiceConfidence, getQuestion, speakText, transcribeVoice } from "../lib/api";
import { getNode } from "../lib/knowledge-graph";
import { useLearnIQStore } from "../lib/store";
import { useShallow } from "zustand/react/shallow";

interface VoiceGrillModeProps {
  nodeId: string;
  onClose: () => void;
}

type Phase =
  | "intro"
  | "thinking"
  | "asking"
  | "listening"
  | "processing"
  | "responding"
  | "retry_pause"
  | "done";

interface RoundAttempt {
  transcript: string;
  verdict: string;
  stutterDetected: boolean;
  guruReply: string;
}

interface RoundSummary {
  round: number;
  question: string;
  attempts: RoundAttempt[];
  finalVerdict: string;
}

const MAX_ROUNDS = 3;
const MAX_RETRIES_PER_ROUND = 2;
const RETRY_DELAY_MS = 2500;

// ─── Orb colours ────────────────────────────────────────────────────────────
function orbColors(
  phase: Phase,
  isStutter: boolean,
  lastVerdict: string | null
): { from: string; via: string; to: string; shadow: string } {
  if (isStutter) return { from: "#f43f5e", via: "#fb7185", to: "#e11d48", shadow: "rgba(244,63,94,0.45)" };
  if (lastVerdict === "PASSED") return { from: "#10b981", via: "#34d399", to: "#059669", shadow: "rgba(16,185,129,0.45)" };
  if (phase === "listening") return { from: "#7c3aed", via: "#a855f7", to: "#06b6d4", shadow: "rgba(139,92,246,0.55)" };
  if (phase === "asking" || phase === "responding") return { from: "#0ea5e9", via: "#38bdf8", to: "#6366f1", shadow: "rgba(14,165,233,0.5)" };
  if (phase === "processing" || phase === "thinking") return { from: "#6366f1", via: "#818cf8", to: "#a78bfa", shadow: "rgba(99,102,241,0.4)" };
  return { from: "#7c3aed", via: "#8b5cf6", to: "#a855f7", shadow: "rgba(139,92,246,0.3)" };
}

function AudioOrb({
  phase,
  isStutter,
  lastVerdict,
}: {
  phase: Phase;
  isStutter: boolean;
  lastVerdict: string | null;
}) {
  const isListening = phase === "listening";
  const isSpeaking = phase === "asking" || phase === "responding";
  const isBusy = phase === "processing" || phase === "thinking";
  const { from, via, to, shadow } = orbColors(phase, isStutter, lastVerdict);

  return (
    <div className="relative flex items-center justify-center" style={{ width: 240, height: 240 }}>
      {/* Outer glow rings — only when active */}
      {(isListening || isSpeaking) && (
        <>
          <div
            className="absolute inset-0 rounded-full opacity-[0.09]"
            style={{
              background: `radial-gradient(circle, ${from}, transparent)`,
              animation: "orbPulse 2.4s ease-in-out infinite",
              transform: "scale(1.55)",
            }}
          />
          <div
            className="absolute inset-0 rounded-full opacity-[0.13]"
            style={{
              background: `radial-gradient(circle, ${from}, transparent)`,
              animation: "orbPulse 1.9s ease-in-out infinite 0.3s",
              transform: "scale(1.28)",
            }}
          />
        </>
      )}

      {/* Rotating arc — listening mode */}
      {isListening && (
        <svg
          className="absolute inset-0"
          viewBox="0 0 240 240"
          style={{ animation: "spin 3s linear infinite" }}
        >
          <circle cx="120" cy="120" r="108" fill="none" stroke={from} strokeWidth="1.5" strokeDasharray="60 620" strokeLinecap="round" opacity="0.5" />
          <circle cx="120" cy="120" r="108" fill="none" stroke={via} strokeWidth="1.5" strokeDasharray="30 650" strokeLinecap="round" opacity="0.4" strokeDashoffset="180" />
        </svg>
      )}

      {/* Core orb */}
      <div
        className="relative flex items-center justify-center rounded-full transition-all duration-700"
        style={{
          width: 120,
          height: 120,
          background: `linear-gradient(135deg, ${from}, ${via}, ${to})`,
          boxShadow: `0 0 ${isListening ? 55 : isSpeaking ? 48 : 24}px ${shadow}, inset 0 0 24px rgba(255,255,255,0.08)`,
        }}
      >
        {/* Inner shimmer ring */}
        <div
          className="absolute inset-3 rounded-full border border-white/20"
          style={{ background: "radial-gradient(circle at 35% 30%, rgba(255,255,255,0.18), transparent 60%)" }}
        />

        {isBusy ? (
          <div className="h-7 w-7 animate-spin rounded-full border-2 border-white/20 border-t-white" />
        ) : isListening ? (
          <Mic className="relative h-10 w-10 text-white drop-shadow-lg" style={{ animation: "micBounce 1.2s ease-in-out infinite" }} />
        ) : isSpeaking ? (
          <Volume2 className="relative h-10 w-10 text-white drop-shadow-lg" />
        ) : (
          <Brain className="relative h-10 w-10 text-white/80 drop-shadow-lg" />
        )}
      </div>

      {/* Sound wave bars — speaking only */}
      {isSpeaking && (
        <div className="absolute -bottom-7 flex items-end justify-center gap-[3px]" style={{ width: 80 }}>
          {[4, 7, 11, 14, 11, 7, 4].map((h, i) => (
            <div
              key={i}
              className="rounded-full"
              style={{
                width: 4,
                height: h * 2,
                background: `linear-gradient(to top, ${from}, ${via})`,
                animation: `waveBar 0.7s ease-in-out ${i * 0.09}s infinite alternate`,
                opacity: 0.8,
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Round progress dots ─────────────────────────────────────────────────────
function RoundDots({ current, total, summaries }: { current: number; total: number; summaries: RoundSummary[] }) {
  return (
    <div className="flex items-center gap-3">
      {Array.from({ length: total }).map((_, i) => {
        const summary = summaries[i];
        const isActive = i + 1 === current;
        const isDone = i + 1 < current || !!summary;
        const passed = summary?.finalVerdict === "PASSED";

        return (
          <div key={i} className="flex flex-col items-center gap-1.5">
            <div
              className={`flex items-center justify-center rounded-full border-2 transition-all duration-500 ${
                isDone
                  ? passed
                    ? "border-emerald-400 bg-emerald-500/20"
                    : "border-rose-400 bg-rose-500/20"
                  : isActive
                  ? "border-violet-400 bg-violet-500/20 shadow-lg shadow-violet-500/30"
                  : "border-white/10 bg-white/[0.02]"
              }`}
              style={{ width: 32, height: 32 }}
            >
              {isDone ? (
                passed ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                ) : (
                  <XCircle className="h-4 w-4 text-rose-400" />
                )
              ) : isActive ? (
                <span className="text-[11px] font-bold text-violet-300">{i + 1}</span>
              ) : (
                <span className="text-[11px] text-zinc-600">{i + 1}</span>
              )}
            </div>
            <span className={`text-[9px] font-semibold uppercase tracking-wider ${isActive ? "text-violet-400" : "text-zinc-700"}`}>
              {isDone ? (passed ? "✓" : "✗") : isActive ? "NOW" : "—"}
            </span>
          </div>
        );
      })}
    </div>
  );
}

// ─── Conversation message component ─────────────────────────────────────────
function MsgBubble({
  role,
  text,
  verdict,
}: {
  role: "guru" | "user";
  text: string;
  verdict?: string;
}) {
  const isGuru = role === "guru";
  const borderColor =
    verdict === "PASSED"
      ? "border-emerald-500/25 bg-emerald-500/5"
      : verdict === "FAILED"
      ? "border-rose-500/25 bg-rose-500/5"
      : verdict === "RETRY"
      ? "border-amber-500/25 bg-amber-500/5"
      : isGuru
      ? "border-violet-500/15 bg-violet-500/5"
      : "border-white/[0.06] bg-white/[0.02]";

  return (
    <div className={`w-full rounded-2xl border p-4 ${borderColor} transition-all duration-300`}>
      <div className="mb-2 flex items-center gap-2">
        <div
          className={`flex h-5 w-5 items-center justify-center rounded-full text-[9px] font-bold uppercase ${
            isGuru ? "bg-violet-500/20 text-violet-300" : "bg-white/[0.06] text-zinc-400"
          }`}
        >
          {isGuru ? "G" : "U"}
        </div>
        <span
          className={`text-[10px] font-semibold uppercase tracking-wider ${
            isGuru ? "text-violet-400" : "text-zinc-500"
          }`}
        >
          {isGuru ? "Guru" : "You"}
        </span>
        {verdict && (
          <span
            className={`ml-auto rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-widest ${
              verdict === "PASSED"
                ? "bg-emerald-500/20 text-emerald-300"
                : verdict === "FAILED"
                ? "bg-rose-500/20 text-rose-300"
                : "bg-amber-500/20 text-amber-300"
            }`}
          >
            {verdict}
          </span>
        )}
      </div>
      <p className={`text-sm leading-relaxed ${isGuru ? "text-zinc-200" : "italic text-zinc-400"}`}>
        {isGuru ? text : `"${text}"`}
      </p>
    </div>
  );
}

// ─── Main component ──────────────────────────────────────────────────────────
export default function VoiceGrillMode({ nodeId, onClose }: VoiceGrillModeProps) {
  const { sessionId, studentProfile, activeGrillSessionId, completeGrill, grillStreak } =
    useLearnIQStore(
      useShallow((s) => ({
        sessionId: s.sessionId,
        studentProfile: s.studentProfile,
        activeGrillSessionId: s.activeGrillSessionId,
        completeGrill: s.completeGrill,
        grillStreak: s.grillStreak,
      }))
    );

  const node = getNode(nodeId);
  const nodeTitle = node?.title ?? nodeId.replace(/_/g, " ");
  const domain = studentProfile?.domain ?? "the topic";

  const [phase, setPhase] = useState<Phase>("intro");
  const [round, setRound] = useState(1);
  const [retryCount, setRetryCount] = useState(0);
  const [streak, setStreak] = useState(grillStreak);
  const [questionText, setQuestionText] = useState("");
  const [transcript, setTranscript] = useState("");
  const [guruReply, setGuruReply] = useState("");
  const [lastVerdict, setLastVerdict] = useState<"PASSED" | "RETRY" | "FAILED" | null>(null);
  const [isStutter, setIsStutter] = useState(false);
  const [roundSummaries, setRoundSummaries] = useState<RoundSummary[]>([]);
  const [statusText, setStatusText] = useState("Ready");
  const [voiceError, setVoiceError] = useState("");
  const [score, setScore] = useState(0);

  // Chat feed (persistent across retries within a round)
  const [chatFeed, setChatFeed] = useState<{ role: "guru" | "user"; text: string; verdict?: string }[]>([]);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const silenceSamplesRef = useRef(0);
  const totalSamplesRef = useRef(0);
  const audioContextRef = useRef<AudioContext | null>(null);
  const silenceCheckRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const currentQuestionRef = useRef("");
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const scrollToBottom = () => {
    setTimeout(() => chatEndRef.current?.scrollIntoView({ behavior: "smooth" }), 80);
  };

  const speak = useCallback(
    async (text: string): Promise<void> => {
      if (!sessionId) return;
      try {
        const blob = await speakText(text, sessionId);
        const url = URL.createObjectURL(blob);
        return new Promise<void>((resolve) => {
          const audio = new Audio(url);
          audio.onended = () => { URL.revokeObjectURL(url); resolve(); };
          audio.onerror = () => { URL.revokeObjectURL(url); resolve(); };
          void audio.play();
        });
      } catch { /* silent */ }
    },
    [sessionId]
  );

  function detectStutter(text: string): boolean {
    const words = text.toLowerCase().split(/\s+/).filter(Boolean);
    if (words.length < 3) return false;
    let repeats = 0;
    for (let i = 1; i < words.length; i++) {
      if (words[i] === words[i - 1]) repeats++;
    }
    const fillers = ["um", "uh", "er", "ah", "umm", "uhh", "hmm"];
    const fillerCount = words.filter((w) => fillers.includes(w)).length;
    return repeats >= 1 || fillerCount >= 2 || (fillerCount >= 1 && words.length < 8);
  }

  const startRecording = useCallback(async () => {
    setVoiceError("");
    silenceSamplesRef.current = 0;
    totalSamplesRef.current = 0;

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Microphone error";
      setVoiceError(
        msg.toLowerCase().includes("denied") || msg.toLowerCase().includes("notallowed")
          ? "Microphone blocked. Please allow mic access."
          : msg
      );
      setPhase("intro");
      return;
    }

    const AudioCtx = window.AudioContext ?? (window as never as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    audioContextRef.current = ctx;
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    ctx.createMediaStreamSource(stream).connect(analyser);
    const freqData = new Uint8Array(analyser.frequencyBinCount);

    silenceCheckRef.current = setInterval(() => {
      analyser.getByteFrequencyData(freqData);
      const avg = freqData.reduce((a, b) => a + b, 0) / freqData.length;
      totalSamplesRef.current++;
      if (avg < 10) silenceSamplesRef.current++;
    }, 200);

    const mimeTypes = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", "audio/mp4"];
    const supported = mimeTypes.find((m) => MediaRecorder.isTypeSupported(m));
    const recorder = supported
      ? new MediaRecorder(stream, { mimeType: supported })
      : new MediaRecorder(stream);

    audioChunksRef.current = [];

    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) audioChunksRef.current.push(e.data);
    };

    recorder.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      if (silenceCheckRef.current) clearInterval(silenceCheckRef.current);
      try { audioContextRef.current?.close(); } catch { /* */ }

      const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || "audio/webm" });
      if (blob.size < 800) {
        setVoiceError("Didn't catch that — tap the mic and speak again.");
        setPhase("listening");
        return;
      }

      setPhase("processing");
      setStatusText("Transcribing...");

      let spokenText = "";
      try {
        const fd = new FormData();
        fd.append("audio", blob, "answer.webm");
        const { transcript: t } = await transcribeVoice(fd);
        spokenText = (t || "").trim();
      } catch {
        setVoiceError("Transcription failed. Try again.");
        setPhase("listening");
        return;
      }

      if (!spokenText) {
        setVoiceError("Couldn't understand. Try again.");
        setPhase("listening");
        return;
      }

      setTranscript(spokenText);
      setChatFeed((prev) => [...prev, { role: "user", text: spokenText }]);
      scrollToBottom();
      setStatusText("Guru is thinking...");

      const silenceRatio = totalSamplesRef.current > 0 ? silenceSamplesRef.current / totalSamplesRef.current : 0;
      const wordCount = spokenText.split(/\s+/).length;
      const stutterDetected = detectStutter(spokenText);
      setIsStutter(stutterDetected);

      let analysis: { guru_reply: string; verdict: string; passed: boolean };
      try {
        analysis = await analyzeVoiceConfidence({
          transcript: spokenText,
          node_title: nodeTitle,
          question: currentQuestionRef.current,
          stutter_detected: stutterDetected,
          silence_ratio: silenceRatio,
          word_count: wordCount,
          session_id: sessionId ?? "",
        });
      } catch {
        analysis = {
          guru_reply: "Good effort. Try to be more specific.",
          verdict: "RETRY",
          passed: false,
        };
      }

      const verdict = (
        analysis.verdict === "PASSED" ? "PASSED" : analysis.verdict === "FAILED" ? "FAILED" : "RETRY"
      ) as "PASSED" | "RETRY" | "FAILED";

      setGuruReply(analysis.guru_reply);
      setLastVerdict(verdict);
      setChatFeed((prev) => [...prev, { role: "guru", text: analysis.guru_reply, verdict }]);
      scrollToBottom();

      setPhase("responding");
      setStatusText("Guru responding...");
      await speak(analysis.guru_reply);

      if (verdict === "PASSED") {
        setStreak((s) => s + 1);
        setScore((s) => s + 100);
        setStatusText("🎉 Correct! Next question incoming...");
        setPhase("retry_pause");
        await new Promise<void>((r) => setTimeout(r, 2000));
        await advanceRound(verdict, spokenText, stutterDetected, analysis.guru_reply);
      } else if (verdict === "RETRY") {
        setStreak(0);
        setRetryCount((prev) => {
          const next = prev + 1;
          if (next < MAX_RETRIES_PER_ROUND) {
            setStatusText("Opening mic again — try once more...");
            setPhase("retry_pause");
            setTimeout(() => void openMic(), RETRY_DELAY_MS);
          } else {
            setStatusText("Moving to the next question...");
            setPhase("retry_pause");
            setTimeout(() => void advanceRound(verdict, spokenText, stutterDetected, analysis.guru_reply), RETRY_DELAY_MS);
          }
          return next;
        });
      } else {
        setStreak(0);
        setPhase("retry_pause");
        setStatusText("Noted — moving on...");
        setTimeout(() => void advanceRound(verdict, spokenText, stutterDetected, analysis.guru_reply), RETRY_DELAY_MS);
      }
    };

    recorder.start();
    mediaRecorderRef.current = recorder;
    setPhase("listening");
    setStatusText("Listening... tap mic when done");

    setTimeout(() => {
      if (mediaRecorderRef.current?.state === "recording") {
        mediaRecorderRef.current.stop();
      }
    }, 45000);
  }, [sessionId, nodeTitle, speak]); // eslint-disable-line

  const openMic = useCallback(async () => {
    setTranscript("");
    setVoiceError("");
    await startRecording();
  }, [startRecording]);

  const advanceRound = useCallback(
    async (verdict: string, lastTx: string, stutterDetected: boolean, guruText: string) => {
      setRoundSummaries((prev) => [
        ...prev,
        {
          round,
          question: currentQuestionRef.current,
          attempts: [{ transcript: lastTx, verdict, stutterDetected, guruReply: guruText }],
          finalVerdict: verdict,
        },
      ]);

      if (round >= MAX_ROUNDS) {
        try {
          const passed = (roundSummaries.filter((r) => r.finalVerdict === "PASSED").length) + (verdict === "PASSED" ? 1 : 0);
          await completeGrill({
            nodeId,
            grillSessionId: activeGrillSessionId ?? "",
            grillScore: Math.round((passed / MAX_ROUNDS) * 100),
            streakAchieved: streak,
            misconceptionDetected: roundSummaries.some((r) => r.finalVerdict === "FAILED") || verdict === "FAILED",
            roundsTaken: round,
            finalVerdict: passed >= 2 ? "passed" : "failed",
          });
        } catch { /* non-blocking */ }
        setPhase("done");
        return;
      }

      const nextRound = round + 1;
      setRound(nextRound);
      setRetryCount(0);
      setChatFeed([]);
      setGuruReply("");
      setTranscript("");
      setLastVerdict(null);
      setIsStutter(false);
      await startRound(nextRound);
    },
    [round, roundSummaries, streak, nodeId, activeGrillSessionId, completeGrill] // eslint-disable-line
  );

  const startRound = useCallback(
    async (roundNum: number) => {
      setTranscript("");
      setGuruReply("");
      setLastVerdict(null);
      setIsStutter(false);
      setVoiceError("");
      setRetryCount(0);
      setPhase("thinking");
      setStatusText("Loading question...");

      let question = `Explain ${nodeTitle} in your own words.`;
      try {
        const resp = await getQuestion({
          session_id: sessionId!,
          node_id: nodeId,
          bloom_level: Math.min(roundNum + 1, 4),
          student_interest: domain,
        });
        question = resp.question || question;
      } catch { /* fallback */ }

      setQuestionText(question);
      currentQuestionRef.current = question;
      setChatFeed([{ role: "guru", text: question }]);
      scrollToBottom();

      setPhase("asking");
      setStatusText("Listen to the question...");
      await speak(`Round ${roundNum}. ${question}`);

      await openMic();
    },
    [sessionId, nodeId, domain, nodeTitle, speak, openMic]
  );

  function handleMicTap() {
    if (phase === "listening") {
      if (mediaRecorderRef.current?.state === "recording") {
        mediaRecorderRef.current.stop();
      } else {
        void openMic();
      }
    }
  }

  const isRecording = phase === "listening" && mediaRecorderRef.current?.state === "recording";

  // ── Phase label ──────────────────────────────────────────────────────────
  const phaseLabel =
    phase === "intro" ? "Ready to grill"
    : phase === "thinking" ? "Loading question..."
    : phase === "asking" ? "Guru is speaking"
    : phase === "listening" ? isRecording ? "Listening..." : "Tap to speak"
    : phase === "processing" ? "Processing..."
    : phase === "responding" ? "Guru is responding"
    : phase === "retry_pause"
      ? lastVerdict === "PASSED" ? "Correct! ✓" : lastVerdict === "FAILED" ? "Moving on..." : "Try again..."
    : "Session complete";

  const phaseColor =
    lastVerdict === "PASSED" ? "text-emerald-400"
    : lastVerdict === "FAILED" ? "text-rose-400"
    : phase === "listening" ? "text-violet-400"
    : "text-zinc-400";

  const bgAccent =
    lastVerdict === "PASSED"
      ? "rgba(16,185,129,0.05)"
      : lastVerdict === "FAILED"
      ? "rgba(239,68,68,0.05)"
      : isStutter
      ? "rgba(244,63,94,0.04)"
      : "rgba(139,92,246,0.06)";

  // ─────────────────────────────────────────────────────────────────────────
  return (
    <div
      className="fixed inset-0 z-50 flex flex-col overflow-hidden"
      style={{ background: "#08080f" }}
    >
      {/* Ambient background gradient */}
      <div
        className="pointer-events-none absolute inset-0 transition-all duration-1000"
        style={{ background: `radial-gradient(ellipse 70% 55% at 30% 50%, ${bgAccent}, transparent)` }}
      />
      {/* Subtle grid */}
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.025]"
        style={{
          backgroundImage:
            "linear-gradient(rgba(255,255,255,1) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,1) 1px, transparent 1px)",
          backgroundSize: "60px 60px",
        }}
      />

      {/* ── TOP BAR ──────────────────────────────────────────────────────── */}
      <header className="relative z-20 flex h-14 shrink-0 items-center justify-between border-b border-white/[0.04] px-5">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/[0.06] bg-white/[0.02] text-zinc-500 transition-all hover:border-white/10 hover:bg-white/[0.05] hover:text-zinc-300"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div className="h-4 w-px bg-white/[0.06]" />
          <div>
            <p className="text-sm font-semibold text-zinc-100">{nodeTitle}</p>
            <p className="text-[10px] text-zinc-600">Voice Grill · AI Tutor Session</p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          {/* Score */}
          <div className="flex items-center gap-1.5 rounded-lg border border-white/[0.05] bg-white/[0.02] px-3 py-1.5">
            <Zap className="h-3 w-3 text-amber-400" />
            <span className="text-[11px] font-bold tabular-nums text-zinc-200">{score} XP</span>
          </div>
          {/* Streak */}
          <div className="flex items-center gap-1.5 rounded-lg border border-white/[0.05] bg-white/[0.02] px-3 py-1.5">
            <Flame className="h-3 w-3 text-orange-400" />
            <span className="text-[11px] font-bold tabular-nums text-zinc-200">{streak}</span>
          </div>
        </div>
      </header>

      {/* ── INTRO SCREEN ─────────────────────────────────────────────────── */}
      {phase === "intro" && (
        <div className="relative z-10 flex flex-1 flex-col items-center justify-center gap-8 px-4 text-center">
          <div
            className="flex h-24 w-24 items-center justify-center rounded-3xl border border-violet-500/20"
            style={{ background: "radial-gradient(circle, rgba(139,92,246,0.2), rgba(139,92,246,0.05))" }}
          >
            <Brain className="h-12 w-12 text-violet-400" />
          </div>
          <div className="max-w-sm">
            <h2 className="text-3xl font-bold tracking-tight text-white">Voice Grill</h2>
            <p className="mt-1 text-base font-medium text-violet-400">{nodeTitle}</p>
            <p className="mt-4 text-sm leading-relaxed text-zinc-500">
              {MAX_ROUNDS} spoken questions, real-time AI feedback, stutter-aware coaching. 
              The mic opens automatically — just speak naturally.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2 rounded-xl border border-white/[0.05] bg-white/[0.02] px-4 py-2.5 text-xs text-zinc-500">
              <Volume2 className="h-3.5 w-3.5 text-violet-400" /> TTS Questions
            </div>
            <div className="flex items-center gap-2 rounded-xl border border-white/[0.05] bg-white/[0.02] px-4 py-2.5 text-xs text-zinc-500">
              <Mic className="h-3.5 w-3.5 text-fuchsia-400" /> Whisper STT
            </div>
            <div className="flex items-center gap-2 rounded-xl border border-white/[0.05] bg-white/[0.02] px-4 py-2.5 text-xs text-zinc-500">
              <Brain className="h-3.5 w-3.5 text-cyan-400" /> GPT-4o-mini
            </div>
          </div>
          <button
            type="button"
            onClick={() => void startRound(1)}
            className="group flex items-center gap-3 rounded-2xl px-10 py-4 text-base font-bold text-white shadow-lg transition-all hover:scale-105"
            style={{
              background: "linear-gradient(135deg, #7c3aed, #a855f7, #06b6d4)",
              boxShadow: "0 0 40px rgba(139,92,246,0.3)",
            }}
          >
            <Mic className="h-5 w-5" />
            Start Voice Grill
          </button>
        </div>
      )}

      {/* ── ACTIVE SESSION ───────────────────────────────────────────────── */}
      {phase !== "intro" && phase !== "done" && (
        <div className="relative z-10 flex flex-1 overflow-hidden">

          {/* LEFT: Orb panel */}
          <div
            className="flex w-72 shrink-0 flex-col items-center justify-center gap-6 border-r border-white/[0.04] px-6"
            style={{ background: "rgba(255,255,255,0.008)" }}
          >
            {/* Round progress */}
            <RoundDots current={round} total={MAX_ROUNDS} summaries={roundSummaries} />

            {/* Orb */}
            <AudioOrb phase={phase} isStutter={isStutter} lastVerdict={lastVerdict} />

            {/* Phase label */}
            <div className="text-center">
              <p className={`text-sm font-semibold transition-all duration-300 ${phaseColor}`}>
                {phaseLabel}
              </p>
              {retryCount > 0 && (
                <p className="mt-1 text-[10px] text-amber-500">
                  Attempt {retryCount + 1} of {MAX_RETRIES_PER_ROUND + 1}
                </p>
              )}
            </div>

            {/* Stutter / Confidence badge */}
            {isStutter && (phase === "responding" || phase === "retry_pause") && (
              <div className="w-full rounded-xl border border-rose-500/20 bg-rose-500/8 px-3 py-2 text-center">
                <p className="text-xs font-medium text-rose-300">
                  <Heart className="mr-1 inline h-3 w-3" />
                  Take a breath — you&apos;re doing fine
                </p>
              </div>
            )}
            {lastVerdict === "PASSED" && (phase === "retry_pause") && (
              <div className="w-full rounded-xl border border-emerald-500/20 bg-emerald-500/8 px-3 py-2 text-center">
                <p className="text-xs font-medium text-emerald-300">
                  <CheckCircle2 className="mr-1 inline h-3 w-3" />
                  +100 XP · Perfect answer!
                </p>
              </div>
            )}
            {lastVerdict === "RETRY" && phase === "retry_pause" && retryCount < MAX_RETRIES_PER_ROUND && (
              <div className="w-full rounded-xl border border-amber-500/20 bg-amber-500/8 px-3 py-2 text-center">
                <p className="text-xs font-medium text-amber-300">
                  <RotateCcw className="mr-1 inline h-3 w-3" />
                  Mic reopening...
                </p>
              </div>
            )}

            {/* Voice error */}
            {voiceError && (
              <p className="w-full rounded-xl border border-rose-500/20 bg-rose-500/8 px-3 py-2 text-center text-[11px] text-rose-400">
                {voiceError}
              </p>
            )}
          </div>

          {/* RIGHT: Conversation + action */}
          <div className="flex flex-1 flex-col overflow-hidden">

            {/* Question header bar */}
            {questionText && (
              <div
                className="shrink-0 border-b border-white/[0.04] px-6 py-4"
                style={{ background: "rgba(139,92,246,0.04)" }}
              >
                <div className="mb-1.5 flex items-center gap-2">
                  <Zap className="h-3 w-3 text-violet-400" />
                  <span className="text-[10px] font-bold uppercase tracking-[0.15em] text-violet-400">
                    Round {round} Question
                  </span>
                </div>
                <p className="text-[15px] font-medium leading-snug text-zinc-200">{questionText}</p>
              </div>
            )}

            {/* Chat feed */}
            <div className="flex-1 overflow-y-auto px-6 py-4">
              <div className="space-y-3">
                {chatFeed.slice(1).map((msg, i) => (
                  <MsgBubble key={i} role={msg.role} text={msg.text} verdict={msg.verdict} />
                ))}
                <div ref={chatEndRef} />
              </div>

              {/* Processing indicator */}
              {phase === "processing" && (
                <div className="mt-3 flex items-center gap-2 rounded-xl border border-white/[0.04] bg-white/[0.02] px-4 py-3">
                  <div className="flex gap-1">
                    <div className="h-1.5 w-1.5 rounded-full bg-violet-400" style={{ animation: "dotPulse 1.2s ease-in-out 0s infinite" }} />
                    <div className="h-1.5 w-1.5 rounded-full bg-violet-400" style={{ animation: "dotPulse 1.2s ease-in-out 0.2s infinite" }} />
                    <div className="h-1.5 w-1.5 rounded-full bg-violet-400" style={{ animation: "dotPulse 1.2s ease-in-out 0.4s infinite" }} />
                  </div>
                  <span className="text-xs text-zinc-500">{statusText}</span>
                </div>
              )}
            </div>

            {/* ── Bottom action area ── */}
            <div className="shrink-0 border-t border-white/[0.04] px-6 py-5">
              {phase === "listening" ? (
                <div className="flex flex-col items-center gap-3">
                  <button
                    type="button"
                    onClick={handleMicTap}
                    className="group relative flex h-20 w-20 items-center justify-center rounded-full border-2 transition-all duration-300"
                    style={
                      isRecording
                        ? {
                            borderColor: "#f43f5e",
                            background: "rgba(244,63,94,0.15)",
                            boxShadow: "0 0 32px rgba(244,63,94,0.4)",
                            animation: "micPulse 1s ease-in-out infinite",
                          }
                        : {
                            borderColor: "rgba(139,92,246,0.4)",
                            background: "rgba(139,92,246,0.1)",
                          }
                    }
                  >
                    {isRecording
                      ? <MicOff className="h-8 w-8 text-rose-300" />
                      : <Mic className="h-8 w-8 text-violet-300" />}
                  </button>
                  <p className="text-xs text-zinc-600">
                    {isRecording ? "Tap to stop recording" : "Tap to start speaking"}
                  </p>
                </div>
              ) : (
                <div className="flex items-center justify-center">
                  <div
                    className="flex items-center gap-2 rounded-xl border border-white/[0.04] bg-white/[0.02] px-5 py-2.5"
                  >
                    <div
                      className={`h-1.5 w-1.5 rounded-full ${
                        phase === "thinking" || phase === "processing" ? "bg-violet-400" : phase === "asking" || phase === "responding" ? "bg-cyan-400" : phase === "retry_pause" && lastVerdict === "PASSED" ? "bg-emerald-400" : "bg-amber-400"
                      }`}
                      style={{ animation: "dotPulse 1.2s ease-in-out infinite" }}
                    />
                    <span className={`text-xs font-medium ${phaseColor}`}>{phaseLabel}</span>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── DONE SCREEN ──────────────────────────────────────────────────── */}
      {phase === "done" && (
        <div className="relative z-10 flex flex-1 flex-col items-center justify-center gap-8 px-4 text-center">
          <div
            className="flex h-24 w-24 items-center justify-center rounded-3xl border border-amber-500/20"
            style={{ background: "radial-gradient(circle, rgba(245,158,11,0.2), rgba(245,158,11,0.05))" }}
          >
            <Trophy className="h-12 w-12 text-amber-400" />
          </div>
          <div>
            <h2 className="text-3xl font-bold tracking-tight text-white">Session Complete</h2>
            <p className="mt-2 text-zinc-400">
              {roundSummaries.filter((r) => r.finalVerdict === "PASSED").length}/{roundSummaries.length} correct
              {streak > 0 && <span className="ml-2 text-amber-400">{streak}🔥 streak</span>}
            </p>
            <p className="mt-1 text-lg font-bold text-amber-400">{score} XP earned</p>
          </div>

          <div className="w-full max-w-xs space-y-2">
            {roundSummaries.map((r) => (
              <div
                key={r.round}
                className={`flex items-center justify-between rounded-xl border px-4 py-2.5 text-sm ${
                  r.finalVerdict === "PASSED"
                    ? "border-emerald-500/20 bg-emerald-500/5 text-emerald-300"
                    : "border-rose-500/20 bg-rose-500/5 text-rose-300"
                }`}
              >
                <span className="text-zinc-400">Round {r.round}</span>
                <div className="flex items-center gap-2">
                  {r.attempts.some((a) => a.stutterDetected) && (
                    <span className="text-[9px] text-rose-500">stutter</span>
                  )}
                  <span className="text-xs font-bold">{r.finalVerdict}</span>
                </div>
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-2xl px-10 py-4 font-bold text-white shadow-lg transition-all hover:scale-105"
            style={{
              background: "linear-gradient(135deg, #7c3aed, #a855f7)",
              boxShadow: "0 0 32px rgba(139,92,246,0.3)",
            }}
          >
            Back to Graph
          </button>
        </div>
      )}

      {/* Keyframes */}
      <style>{`
        @keyframes orbPulse {
          0%, 100% { transform: scale(1.55); opacity: 0.08; }
          50% { transform: scale(1.7); opacity: 0.13; }
        }
        @keyframes spin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
        @keyframes waveBar {
          0% { transform: scaleY(0.35); opacity: 0.45; }
          100% { transform: scaleY(1); opacity: 0.9; }
        }
        @keyframes micBounce {
          0%, 100% { transform: scale(1); }
          50% { transform: scale(1.12); }
        }
        @keyframes micPulse {
          0%, 100% { box-shadow: 0 0 32px rgba(244,63,94,0.4); }
          50% { box-shadow: 0 0 52px rgba(244,63,94,0.65); }
        }
        @keyframes dotPulse {
          0%, 100% { opacity: 0.3; transform: scale(0.85); }
          50% { opacity: 1; transform: scale(1); }
        }
      `}</style>
    </div>
  );
}

"use client";

import { ArrowLeft, CheckCircle2, Flame, Mic, MicOff, Volume2, X, Zap } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  completeGrillSession,
  getQuestion,
  getResources,
  speakText,
  startGrillSession,
  submitGrillAnswer,
  type ResourceItem,
  transcribeVoice,
} from "../lib/api";
import MisconceptionBanner from "./MisconceptionBanner";
import { getNode } from "../lib/knowledge-graph";
import { useLearnIQStore } from "../lib/store";
import { useShallow } from "zustand/react/shallow";

interface GrillMeProps {
  nodeId: string;
  onClose: () => void;
}

type GrillPhase = "confidence" | "question" | "answering" | "evaluating" | "result";

const CONFIDENCE_EMOJIS = [
  { value: 1, emoji: "😰", label: "Guessing" },
  { value: 2, emoji: "🤔", label: "Unsure" },
  { value: 3, emoji: "😐", label: "Okay" },
  { value: 4, emoji: "😊", label: "Confident" },
  { value: 5, emoji: "🧠", label: "Certain" },
];

const MAX_ROUNDS = 3;

const CONFETTI_COLORS = ["#8b5cf6", "#6366f1", "#22d3ee", "#10b981", "#f59e0b", "#ec4899", "#f43f5e", "#3b82f6"];

function getConfidenceEmoji(value: number): string {
  switch (value) {
    case 1:
      return "😰";
    case 2:
      return "🤔";
    case 3:
      return "😐";
    case 4:
      return "😊";
    case 5:
      return "🧠";
    default:
      return "😐";
  }
}

function durationToSeconds(duration: string): number {
  const parts = duration.split(":").map((part) => Number(part));
  if (parts.some((part) => Number.isNaN(part))) return 0;
  if (parts.length === 2) {
    return parts[0] * 60 + parts[1];
  }
  if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  return 0;
}

function timestampToSeconds(timestamp: string): number {
  const parts = timestamp.split(":").map((p) => Number(p));
  if (parts.some((p) => Number.isNaN(p))) return 0;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

function inferResourceTags(item: ResourceItem, topic: string, confidence: number, round: number): string[] {
  const tags: string[] = [];
  const title = item.title.toLowerCase();
  const topicLower = topic.toLowerCase();
  const seconds = durationToSeconds(item.duration_str || "0:00");

  if (seconds > 0 && seconds <= 8 * 60) tags.push("Fast recap");
  if (item.timestamps && item.timestamps.length >= 3) tags.push("Chaptered video");
  if (confidence <= 2) tags.push("Confidence boost");
  if (round >= 2) tags.push("Targeted retry");

  if (
    title.includes("intro") ||
    title.includes("beginner") ||
    title.includes("fundamental") ||
    title.includes("basic") ||
    title.includes("foundation")
  ) {
    tags.push("Foundation reset");
  }

  if (
    title.includes("example") ||
    title.includes("project") ||
    title.includes("problem") ||
    title.includes("practice")
  ) {
    tags.push("Worked examples");
  }

  if (title.includes(topicLower.split(" ")[0])) {
    tags.push("Topic match");
  }

  return [...new Set(tags)].slice(0, 3);
}

export default function GrillMe({ nodeId, onClose }: GrillMeProps) {
  const {
    sessionId,
    studentProfile,
    activeGrillSessionId,
    completeGrill,
    grillStreak,
  } = useLearnIQStore(
    useShallow((state) => ({
      sessionId: state.sessionId,
      studentProfile: state.studentProfile,
      activeGrillSessionId: state.activeGrillSessionId,
      completeGrill: state.completeGrill,
      grillStreak: state.grillStreak,
    })),
  );

  const [round, setRound] = useState<number>(1);
  const [questionText, setQuestionText] = useState<string>("");
  const [displayedQuestion, setDisplayedQuestion] = useState<string>("");
  const [options, setOptions] = useState<string[]>([]);
  const [correctAnswer, setCorrectAnswer] = useState<string>("");
  const [explanation, setExplanation] = useState<string>("");
  const [confidence, setConfidence] = useState<number>(0);
  const [userAnswer, setUserAnswer] = useState<string>("");
  const [answerRationale, setAnswerRationale] = useState<string>("");
  const [phase, setPhase] = useState<GrillPhase>("confidence");
  const [isCorrect, setIsCorrect] = useState<boolean | null>(null);
  const [guruFeedback, setGuruFeedback] = useState<string>("");
  const [displayedFeedback, setDisplayedFeedback] = useState<string>("");
  const [streak, setStreak] = useState<number>(grillStreak);
  const [showConfetti, setShowConfetti] = useState<boolean>(false);
  const [showMisconceptionBanner, setShowMisconceptionBanner] = useState<boolean>(false);
  const [lastStudentAnswer, setLastStudentAnswer] = useState<string>("");
  const [lastSubmittedRationale, setLastSubmittedRationale] = useState<string>("");
  const [resources, setResources] = useState<ResourceItem[]>([]);
  const [isLoadingResources, setIsLoadingResources] = useState<boolean>(false);
  const [isRecording, setIsRecording] = useState<boolean>(false);
  const [isPlayingAudio, setIsPlayingAudio] = useState<boolean>(false);
  const [sessionMode, setSessionMode] = useState<"text" | "voice">("text");
  const [voiceError, setVoiceError] = useState<string>("");
  const [latestTranscript, setLatestTranscript] = useState<string>("");
  const [autoSubmitTimer, setAutoSubmitTimer] = useState<number | null>(null);
  const [isPassPersisted, setIsPassPersisted] = useState<boolean>(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const node = useMemo(() => getNode(nodeId), [nodeId]);
  const nodeTitle = node?.title ?? nodeId;
  const domain = studentProfile?.domain ?? "Machine Learning";
  const isResultPhase = phase === "result";

  // ── Load question ──
  const loadQuestion = useCallback(
    async (roundNum: number) => {
      setPhase("confidence");
      setConfidence(0);
      setUserAnswer("");
      setAnswerRationale("");
      setGuruFeedback("");
      setDisplayedFeedback("");
      setIsCorrect(null);
      setResources([]);
      setShowMisconceptionBanner(false);
      setIsPassPersisted(false);
      try {
        const resp = await getQuestion({
          session_id: sessionId!,
          node_id: nodeId,
          bloom_level: 1,
          student_interest: domain,
          round_num: roundNum,
          question_mode: "mixed",
        });
        setQuestionText(resp.question || "");
        setOptions(resp.options || []);
        setCorrectAnswer(resp.answer || "");
        setExplanation(resp.explanation || "");
      } catch {
        if (node?.fallback) {
          setQuestionText(node.fallback.question);
          setOptions(node.fallback.options);
          setCorrectAnswer(node.fallback.answer);
          setExplanation(node.fallback.explanation);
        }
      }
    },
    [sessionId, nodeId, domain, node?.fallback, node?.misconceptions],
  );

  useEffect(() => {
    void loadQuestion(1);
  }, [loadQuestion]);

  // ── Word-by-word question reveal ──
  useEffect(() => {
    if (phase !== "question" || !questionText) return;
    const words = questionText.split(" ");
    let idx = 0;
    setDisplayedQuestion("");
    const timer = setInterval(() => {
      idx++;
      setDisplayedQuestion(words.slice(0, idx).join(" "));
      if (idx >= words.length) clearInterval(timer);
    }, 55);
    return () => clearInterval(timer);
  }, [phase, questionText]);

  // ── Speak current prompt in voice-only mode ──
  useEffect(() => {
    if (sessionMode !== "voice" || phase !== "question" || !questionText || !sessionId) return;
    let revokedUrl: string | null = null;
    const speakPrompt = async () => {
      try {
        const audioBlob = await speakText(questionText, sessionId);
        const url = URL.createObjectURL(audioBlob);
        revokedUrl = url;
        const audio = new Audio(url);
        setIsPlayingAudio(true);
        audio.onended = () => {
          setIsPlayingAudio(false);
          URL.revokeObjectURL(url);
        };
        void audio.play();
      } catch {
        setIsPlayingAudio(false);
      }
    };
    void speakPrompt();
    return () => {
      if (revokedUrl) URL.revokeObjectURL(revokedUrl);
    };
  }, [sessionMode, phase, questionText, sessionId]);

  // ── Guru feedback character stream ──
  useEffect(() => {
    if (!guruFeedback) return;
    let idx = 0;
    setDisplayedFeedback("");
    const timer = setInterval(() => {
      idx++;
      setDisplayedFeedback(guruFeedback.slice(0, idx));
      if (idx >= guruFeedback.length) clearInterval(timer);
    }, 22);
    return () => clearInterval(timer);
  }, [guruFeedback]);

  function handleConfidenceSelect(value: number) {
    setConfidence(value);
    setPhase("question");
    setTimeout(() => setPhase("answering"), questionText.split(" ").length * 55 + 400);
  }

  // ── Submit answer ──
  async function handleSubmit(answerOverride?: string) {
    const answerText = (answerOverride ?? userAnswer).trim();
    const isMcqQuestion = options.length > 0;
    const rationaleText = answerRationale.trim();
    if (!answerText) return;
    if (isMcqQuestion && rationaleText.length < 8) return;
    setPhase("evaluating");
    setLastStudentAnswer(answerText);
    setLastSubmittedRationale(rationaleText);

    try {
      const resp = await submitGrillAnswer({
        session_id: sessionId!,
        node_id: nodeId,
        node_title: nodeTitle,
        user_answer: answerText,
        confidence,
        round_num: round,
        previous_context: `Misconceptions: ${JSON.stringify(node?.misconceptions || [])}\nSelected Option Justification: ${rationaleText || "N/A"}`,
        question: questionText,
        options,
        correct_answer: options.length > 0 ? correctAnswer : undefined,
      });

      const passed = resp.passed === true;
      setIsCorrect(passed);
      setGuruFeedback(resp.guru_reply || "");
      setPhase("result");

      if (passed) {
        setStreak((s) => s + 1);
        setShowConfetti(true);

        // Speak
        try {
          const audioBlob = await speakText(resp.guru_reply || "Well done!", sessionId!);
          const url = URL.createObjectURL(audioBlob);
          const audio = new Audio(url);
          setIsPlayingAudio(true);
          audio.onended = () => setIsPlayingAudio(false);
          void audio.play();
        } catch {
          /* TTS optional */
        }

        setTimeout(() => {
          setShowConfetti(false);
        }, 1800);

        if (!isPassPersisted && activeGrillSessionId) {
          setIsPassPersisted(true);
          try {
            await completeGrill({
              nodeId,
              grillSessionId: activeGrillSessionId,
              grillScore: 100,
              streakAchieved: streak + 1,
              misconceptionDetected: false,
              roundsTaken: round,
              finalVerdict: "passed",
            });
          } catch {
            setIsPassPersisted(false);
          }
        }
      } else {
        setStreak(0);
        if (resources.length === 0) {
          setIsLoadingResources(true);
          try {
            const payload = await getResources(nodeId, sessionId ?? undefined);
            setResources(payload.resources || []);
          } catch {
            setResources([]);
          } finally {
            setIsLoadingResources(false);
          }
        }
        try {
          const audioBlob = await speakText(resp.guru_reply || "Let's review this.", sessionId!);
          const url = URL.createObjectURL(audioBlob);
          const audio = new Audio(url);
          setIsPlayingAudio(true);
          audio.onended = () => setIsPlayingAudio(false);
          void audio.play();
        } catch {
          /* */
        }

        if (round >= MAX_ROUNDS) {
          setShowMisconceptionBanner(true);
        }
      }
    } catch {
      setPhase("answering");
    }
  }

  // ── Voice recording ──
  async function toggleRecording() {
    setVoiceError("");
    if (isRecording) {
      mediaRecorderRef.current?.stop();
      setIsRecording(false);
      return;
    }
    try {
      if (!window.isSecureContext && window.location.hostname !== "localhost") {
        setVoiceError("Mic needs a secure context. Open the app on localhost (not LAN IP). ");
        return;
      }
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setVoiceError("This browser does not support microphone capture.");
        return;
      }
      if (typeof MediaRecorder === "undefined") {
        setVoiceError("MediaRecorder is not available in this browser.");
        return;
      }

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      let recorder: MediaRecorder;
      try {
        const preferredMimeTypes = [
          "audio/webm;codecs=opus",
          "audio/webm",
          "audio/ogg;codecs=opus",
          "audio/mp4",
        ];
        const supported = preferredMimeTypes.find((mime) => MediaRecorder.isTypeSupported(mime));
        recorder = supported ? new MediaRecorder(stream, { mimeType: supported }) : new MediaRecorder(stream);
      } catch {
        recorder = new MediaRecorder(stream);
      }
      audioChunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || "audio/webm" });
        if (blob.size === 0) {
          setVoiceError("Recorded audio was empty. Please speak louder and try again.");
          return;
        }
        try {
          const formData = new FormData();
          formData.append("audio", blob, "voice-answer.webm");
          const { transcript } = await transcribeVoice(formData);
          const cleaned = (transcript || "").trim();
          if (!cleaned) {
            setVoiceError("Could not transcribe clearly. Please try again.");
            return;
          }
          setLatestTranscript(cleaned);
          setUserAnswer(cleaned);
          // Auto-submit
          const timer = window.setTimeout(() => {
            void handleSubmit(cleaned);
          }, 1500);
          setAutoSubmitTimer(timer);
        } catch (error) {
          const message = error instanceof Error ? error.message : "Voice capture failed.";
          setVoiceError(message || "Voice capture failed.");
        }
      };
      recorder.start();
      mediaRecorderRef.current = recorder;
      setIsRecording(true);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Microphone permission blocked.";
      if (message.toLowerCase().includes("denied") || message.toLowerCase().includes("notallowed")) {
        setVoiceError("Microphone permission blocked. Allow mic access in browser settings.");
      } else {
        setVoiceError(message);
      }
    }
  }

  function handleRetry() {
    if (round >= MAX_ROUNDS) {
      void completeGrill({ nodeId, grillSessionId: activeGrillSessionId!, grillScore: 0, streakAchieved: 0, misconceptionDetected: false, roundsTaken: round, finalVerdict: "failed" });
      onClose();
      return;
    }
    const nextRound = round + 1;
    setRound(nextRound);
    void loadQuestion(nextRound);
  }

  function retryAfterMisconception() {
    setShowMisconceptionBanner(false);
    setRound(1);
    void loadQuestion(1);
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-void/95 backdrop-blur-xl">
      {/* ── Top Bar ── */}
      <div className="flex items-center justify-between border-b border-white/[0.05] px-5 py-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/[0.06] bg-white/[0.02] text-zinc-500 transition-colors hover:bg-white/[0.05] hover:text-zinc-300"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div>
            <p className="text-sm font-semibold text-zinc-100">{nodeTitle}</p>
            <p className="text-[11px] text-zinc-500">Round {round} of {MAX_ROUNDS}</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <div className="hidden items-center gap-1 rounded-lg border border-white/[0.08] bg-white/[0.02] p-1 sm:flex">
            <button
              type="button"
              onClick={() => setSessionMode("text")}
              className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                sessionMode === "text" ? "bg-violet-500/20 text-violet-200" : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              Text Q&A
            </button>
            <button
              type="button"
              onClick={() => setSessionMode("voice")}
              className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                sessionMode === "voice" ? "bg-violet-500/20 text-violet-200" : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              Voice Q&A
            </button>
          </div>
          {/* Streak */}
          <div className="flex items-center gap-1.5 rounded-full border border-white/[0.06] bg-white/[0.02] px-3 py-1">
            <Flame className="h-3.5 w-3.5 text-amber-400" />
            <span className="text-xs font-bold tabular-nums text-zinc-200">{streak}</span>
          </div>
          {/* Audio indicator */}
          {isPlayingAudio && (
            <div className="flex items-center gap-1">
              {[0, 1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="wave-bar h-3 w-[3px] rounded-full bg-gradient-to-t from-violet-600 to-cyan-400"
                  style={{ animationDelay: `${i * 120}ms` }}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      {/* ── Content ── */}
      <div className={`flex min-h-0 flex-1 flex-col overflow-y-auto px-4 ${isResultPhase ? "py-4" : "justify-center py-6"}`}>
        <div className={`mx-auto w-full space-y-6 ${isResultPhase ? "max-w-6xl" : "max-w-xl"}`}>
          {/* ── Phase: Confidence ── */}
          {phase === "confidence" && (
            <div className="animate-fade-in-up text-center">
              <p className="mb-2 text-sm font-medium text-zinc-400">Before seeing the question...</p>
              <h2 className="mb-8 text-xl font-bold text-zinc-100">
                How confident are you about{" "}
                <span className="gradient-text">{nodeTitle}</span>?
              </h2>
              <div className="flex justify-center gap-3">
                {CONFIDENCE_EMOJIS.map((c) => (
                  <button
                    key={c.value}
                    type="button"
                    onClick={() => handleConfidenceSelect(c.value)}
                    className="group flex flex-col items-center gap-2 rounded-2xl border border-white/[0.06] bg-white/[0.02] px-5 py-4 transition-all duration-200 hover:border-violet-500/30 hover:bg-violet-500/5 hover:shadow-glow-violet"
                  >
                    <span className="text-3xl transition-transform duration-200 group-hover:scale-110">{getConfidenceEmoji(c.value)}</span>
                    <span className="text-[10px] font-medium text-zinc-500 group-hover:text-violet-300">{c.label}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* ── Phase: Question reveal ── */}
          {(phase === "question" || phase === "answering" || phase === "evaluating") && (
            <div className="animate-fade-in space-y-5">
              {/* Question card */}
              <div className="glass-card p-6">
                <div className="mb-3 flex items-center gap-2">
                  <Zap className="h-4 w-4 text-violet-400" />
                  <span className="text-xs font-semibold uppercase tracking-wider text-violet-400">
                    {sessionMode === "voice" ? "Voice Prompt" : "Question"}
                  </span>
                </div>
                {sessionMode === "voice" ? (
                  <p className="text-sm leading-relaxed text-zinc-300">
                    Agent is asking a spoken question. Listen and answer with voice.
                  </p>
                ) : (
                  <p className="text-base leading-relaxed text-zinc-200">
                    {phase === "question" ? displayedQuestion : questionText}
                    {phase === "question" && <span className="ml-0.5 inline-block h-5 w-0.5 bg-violet-400 animate-blink" />}
                  </p>
                )}

                {options.length > 0 && (
                  <div className="mt-4 space-y-2">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">Options</div>
                    <div className="grid gap-2">
                      {options.map((option, idx) => {
                        const isSelected = userAnswer.trim() === option;
                        return (
                          <button
                            key={`${idx}-${option}`}
                            type="button"
                            disabled={phase === "evaluating"}
                            onClick={() => setUserAnswer(option)}
                            className={`rounded-lg border px-3 py-2 text-left text-sm transition-colors ${
                              isSelected
                                ? "border-violet-400/60 bg-violet-500/15 text-violet-100"
                                : "border-white/[0.08] bg-white/[0.02] text-zinc-300 hover:border-violet-400/35 hover:bg-violet-500/8"
                            }`}
                          >
                            <span className="mr-2 text-zinc-500">{String.fromCharCode(65 + idx)}.</span>
                            {option}
                          </button>
                        );
                      })}
                    </div>
                    <div className="mt-4 space-y-2">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">Why this option?</div>
                      <textarea
                        value={answerRationale}
                        onChange={(event) => setAnswerRationale(event.target.value)}
                        placeholder="Explain in 1-3 lines why your selected option is correct."
                        disabled={phase === "evaluating"}
                        rows={3}
                        className="input-premium w-full resize-none"
                      />
                      <p className="text-[11px] text-zinc-500">Required for MCQ submission to reduce guess-copy behavior.</p>
                    </div>
                  </div>
                )}
              </div>

              {/* Answer area */}
              {(phase === "answering" || phase === "evaluating") && (
                <div className="animate-fade-in-up space-y-3">
                  {sessionMode === "voice" ? (
                    <div className="flex flex-col items-center gap-3">
                      <button
                        type="button"
                        onClick={toggleRecording}
                        disabled={phase === "evaluating"}
                        className={`flex h-20 w-20 items-center justify-center rounded-full border transition-all ${
                          isRecording
                            ? "border-rose-400 bg-rose-500/20 text-rose-300 animate-pulse-glow"
                            : "border-violet-500/40 bg-violet-500/10 text-violet-300 hover:bg-violet-500/20"
                        }`}
                      >
                        {isRecording ? <MicOff className="h-8 w-8" /> : <Mic className="h-8 w-8" />}
                      </button>
                      <p className="text-xs text-zinc-400">
                        {isRecording ? "Listening... tap again to stop" : "Tap mic and speak your answer"}
                      </p>
                      {latestTranscript && (
                        <p className="max-w-md text-center text-xs text-zinc-500">Heard: {latestTranscript}</p>
                      )}
                      {voiceError && (
                        <p className="max-w-md text-center text-xs text-rose-400">{voiceError}</p>
                      )}
                    </div>
                  ) : (
                    <div className="relative">
                      <textarea
                        ref={textareaRef}
                        value={options.length > 0 ? answerRationale : userAnswer}
                        onChange={(e) => {
                          if (options.length > 0) {
                            setAnswerRationale(e.target.value);
                          } else {
                            setUserAnswer(e.target.value);
                          }
                        }}
                        placeholder={options.length > 0 ? "Explain why your selected option is correct..." : "Type your answer..."}
                        disabled={phase === "evaluating"}
                        rows={3}
                        className="input-premium w-full resize-none pr-14"
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && !e.shiftKey) {
                            e.preventDefault();
                            void handleSubmit();
                          }
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => void handleSubmit()}
                        disabled={
                          phase === "evaluating" ||
                          (options.length > 0
                            ? !userAnswer.trim() || answerRationale.trim().length < 8
                            : !userAnswer.trim())
                        }
                        className="btn-primary absolute bottom-2.5 right-2.5 px-3 py-1 text-xs"
                      >
                        Submit
                      </button>
                    </div>
                  )}
                  {phase === "evaluating" && (
                    <div className="flex items-center justify-center gap-2 text-sm text-zinc-500">
                      <div className="h-4 w-4 animate-spin-slow rounded-full border-2 border-violet-500/30 border-t-violet-500" />
                      Evaluating your answer...
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* ── Phase: Result ── */}
          {phase === "result" && (
            <div className="animate-fade-in-up space-y-5 text-center">
              {/* Confetti */}
              {showConfetti && (
                <div className="pointer-events-none fixed inset-0 z-[70]">
                  {Array.from({ length: 30 }).map((_, i) => (
                    <div
                      key={i}
                      className="confetti-piece"
                      style={{
                        left: `${Math.random() * 100}%`,
                        background: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
                        animationDelay: `${Math.random() * 0.8}s`,
                        animationDuration: `${1.5 + Math.random()}s`,
                      }}
                    />
                  ))}
                </div>
              )}

              {/* Status */}
              <div className="animate-scale-pop">
                {isCorrect ? (
                  <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-500/10 shadow-glow-emerald">
                    <CheckCircle2 className="h-8 w-8 text-emerald-400" />
                  </div>
                ) : (
                  <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-rose-500/10 shadow-glow-rose">
                    <X className="h-8 w-8 text-rose-400" />
                  </div>
                )}
              </div>

              <h3 className="text-lg font-bold text-zinc-100">
                {isCorrect ? "Excellent!" : "Not quite right"}
              </h3>

              {!isCorrect && !showMisconceptionBanner ? (
                <div className="mx-auto grid w-full max-w-6xl gap-4 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start">
                  <div className="space-y-5 lg:text-left">
                    {sessionMode === "voice" ? (
                      <div className="glass-card w-full p-5 text-left">
                        <div className="mb-2 flex items-center gap-2">
                          <Volume2 className="h-3.5 w-3.5 text-violet-400" />
                          <span className="text-xs font-semibold text-violet-400">Voice Mentor</span>
                        </div>
                        <p className="text-sm leading-relaxed text-zinc-300">
                          Mentor feedback is delivered by voice. Continue speaking to proceed.
                        </p>
                      </div>
                    ) : (
                      displayedFeedback && (
                        <div className="glass-card w-full p-5 text-left">
                          <div className="mb-2 flex items-center gap-2">
                            <Volume2 className="h-3.5 w-3.5 text-violet-400" />
                            <span className="text-xs font-semibold text-violet-400">Guru Feedback</span>
                          </div>
                          <p className="text-sm leading-relaxed text-zinc-300">{displayedFeedback}</p>
                        </div>
                      )
                    )}

                    {options.length > 0 && (
                      <div className="glass-card w-full p-5 text-left">
                        <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-zinc-500">Question recap</div>
                        <p className="mb-3 text-sm leading-relaxed text-zinc-300">{questionText}</p>
                        <div className="space-y-2">
                          {options.map((option, idx) => {
                            const isChosen = lastStudentAnswer.trim() === option;
                            const isCorrectOption = correctAnswer.trim() === option;
                            return (
                              <div
                                key={`result-${idx}-${option}`}
                                className={`rounded-lg border px-3 py-2 text-sm ${
                                  isCorrectOption
                                    ? "border-emerald-400/50 bg-emerald-500/12 text-emerald-100"
                                    : isChosen
                                      ? "border-rose-400/50 bg-rose-500/12 text-rose-100"
                                      : "border-white/[0.08] bg-white/[0.02] text-zinc-300"
                                }`}
                              >
                                <span className="mr-2 text-zinc-500">{String.fromCharCode(65 + idx)}.</span>
                                {option}
                              </div>
                            );
                          })}
                        </div>
                        <div className="mt-4 rounded-lg border border-white/[0.08] bg-white/[0.02] p-3">
                          <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">Your explanation</p>
                          <p className="mt-1 text-sm leading-relaxed text-zinc-300">{lastSubmittedRationale || "No explanation provided."}</p>
                        </div>
                        <div className="mt-2 rounded-lg border border-emerald-400/25 bg-emerald-500/8 p-3">
                          <p className="text-[10px] font-semibold uppercase tracking-wider text-emerald-300">Correct answer</p>
                          <p className="mt-1 text-sm text-emerald-100">{correctAnswer || "N/A"}</p>
                        </div>
                      </div>
                    )}

                    <div className="relative z-50 flex justify-center gap-3 lg:justify-start">
                      <button type="button" onClick={handleRetry} className="btn-primary">
                        {round >= MAX_ROUNDS ? "Finish" : "Next Round"}
                      </button>
                      <button type="button" onClick={onClose} className="btn-ghost">
                        Back to Map
                      </button>
                    </div>
                  </div>

                  <aside className="glass-card w-full p-4 text-left lg:sticky lg:top-4 lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto">
                    <div className="mb-2 text-sm font-semibold text-zinc-200">Recommended Resources</div>
                    {isLoadingResources && (
                      <div className="text-xs text-zinc-400">Fetching curated videos...</div>
                    )}
                    {!isLoadingResources && resources.length === 0 && (
                      <div className="text-xs text-zinc-500">No resources found right now. Try next round.</div>
                    )}
                    {!isLoadingResources && resources.length > 0 && (
                      <div className="grid gap-2">
                        {resources.slice(0, 2).map((item) => (
                          <div
                            key={item.url}
                            role="button"
                            tabIndex={0}
                            onClick={() => window.open(item.url, "_blank", "noopener,noreferrer")}
                            onKeyDown={(event) => {
                              if (event.key === "Enter" || event.key === " ") {
                                event.preventDefault();
                                window.open(item.url, "_blank", "noopener,noreferrer");
                              }
                            }}
                            className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-3 text-left transition-colors hover:border-violet-500/40 hover:bg-violet-500/5"
                          >
                            <a href={item.url} target="_blank" rel="noreferrer" className="mb-1 block text-sm font-medium text-zinc-200 line-clamp-2 hover:text-violet-200" onClick={(event) => event.stopPropagation()}>
                              {item.title}
                            </a>
                            <div className="text-[11px] text-zinc-500">{item.channel} • {item.duration_str}</div>
                            <div className="mt-2 flex flex-wrap gap-1.5">
                              {inferResourceTags(item, nodeTitle, confidence, round).map((tag) => (
                                <span
                                  key={`${item.url}-${tag}`}
                                  className="rounded-full border border-violet-500/30 bg-violet-500/10 px-2 py-0.5 text-[10px] font-medium text-violet-300"
                                >
                                  {tag}
                                </span>
                              ))}
                            </div>
                            {item.timestamps && item.timestamps.length > 0 && (
                              <div className="mt-3 space-y-1.5">
                                <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">Jump to topic</div>
                                <div className="flex flex-wrap gap-1.5">
                                  {item.timestamps.slice(0, 3).map((stamp, idx) => {
                                    const sec = timestampToSeconds(stamp.time);
                                    const jumpUrl = `${item.url}&t=${sec}s`;
                                    return (
                                      <span
                                        key={`${item.url}-${stamp.time}-${idx}`}
                                        className="inline-flex items-center gap-1 rounded-full border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 text-[10px] text-cyan-200"
                                      >
                                        <a href={jumpUrl} target="_blank" rel="noreferrer" className="font-semibold hover:text-cyan-100" onClick={(event) => event.stopPropagation()}>
                                          {stamp.time}
                                        </a>
                                        <span className="text-cyan-300/80">{stamp.topic}</span>
                                      </span>
                                    );
                                  })}
                                </div>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </aside>
                </div>
              ) : (
                (sessionMode === "voice" ? (
                  <div className="mx-auto w-full max-w-3xl space-y-4">
                    <div className="glass-card p-5 text-left">
                      <div className="mb-2 flex items-center gap-2">
                        <Volume2 className="h-3.5 w-3.5 text-violet-400" />
                        <span className="text-xs font-semibold text-violet-400">Voice Mentor</span>
                      </div>
                      <p className="text-sm leading-relaxed text-zinc-300">
                        Mentor feedback is delivered by voice. Continue speaking to proceed.
                      </p>
                    </div>
                    {explanation && (
                      <div className="glass-card p-5 text-left">
                        <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-emerald-300">Why this is correct</div>
                        <p className="text-sm leading-relaxed text-zinc-300">{explanation}</p>
                      </div>
                    )}
                    <div className="flex justify-center gap-3">
                      <button type="button" onClick={onClose} className="btn-primary">
                        Back to Map
                      </button>
                      <button type="button" onClick={() => void loadQuestion(1)} className="btn-ghost">
                        Practice Again
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="mx-auto w-full max-w-3xl space-y-4">
                    {displayedFeedback && (
                      <div className="glass-card p-5 text-left">
                        <div className="mb-2 flex items-center gap-2">
                          <Volume2 className="h-3.5 w-3.5 text-violet-400" />
                          <span className="text-xs font-semibold text-violet-400">Guru Feedback</span>
                        </div>
                        <p className="text-sm leading-relaxed text-zinc-300">{displayedFeedback}</p>
                      </div>
                    )}
                    {explanation && (
                      <div className="glass-card p-5 text-left">
                        <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-emerald-300">Why this is correct</div>
                        <p className="text-sm leading-relaxed text-zinc-300">{explanation}</p>
                      </div>
                    )}
                    <div className="flex justify-center gap-3">
                      <button type="button" onClick={onClose} className="btn-primary">
                        Back to Map
                      </button>
                      <button type="button" onClick={() => void loadQuestion(1)} className="btn-ghost">
                        Practice Again
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>

      {/* ── Misconception Banner ── */}
      {showMisconceptionBanner && (
        <MisconceptionBanner
          sessionId={sessionId!}
          nodeId={nodeId}
          nodeTitle={nodeTitle}
          studentAnswer={lastStudentAnswer}
          correctAnswer={correctAnswer}
          confidence={confidence}
          onRetry={retryAfterMisconception}
          onDismiss={() => {
            setShowMisconceptionBanner(false);
            void completeGrill({ nodeId, grillSessionId: activeGrillSessionId!, grillScore: 0, streakAchieved: 0, misconceptionDetected: true, roundsTaken: round, finalVerdict: "failed" });
            onClose();
          }}
        />
      )}

    </div>
  );
}

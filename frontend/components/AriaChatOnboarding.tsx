"use client";

import { Check, Sparkles } from "lucide-react";
import React, { useEffect, useMemo, useRef, useState } from "react";

interface OnboardingProfile {
  domain: string;
  goal: string;
  experience: number;
  style: string;
  deadline: string;
}

interface AriaChatOnboardingProps {
  onComplete: (profile: OnboardingProfile) => void;
}

interface Message {
  role: "aria" | "user";
  text: string;
}

const STEPS = [
  { key: "goal", ariaText: "Hey! I'm Aria, your learning companion ✨\nWhat's your primary learning goal right now?" },
  { key: "domain", ariaText: "Love that ambition! What topic or domain are you diving into?" },
  { key: "experience", ariaText: "Got it. How would you rate your current experience level?\nSlide to where you feel comfortable." },
  { key: "style", ariaText: "Almost there! How do you prefer to learn best?" },
  { key: "deadline", ariaText: "Last one — what's your target timeline to hit your goal?" },
] as const;

const GOALS = ["Master fundamentals", "Prepare for interview", "Build a project", "Explore curiosity"];
const DOMAINS = ["Machine Learning", "Data Science", "Deep Learning", "NLP", "Computer Vision"];
const STYLES = ["Visual diagrams", "Quick challenges", "Deep reading", "Hands-on"];
const DEADLINES = ["1 week sprint", "1 month push", "3 month plan", "No rush"];

export default function AriaChatOnboarding({ onComplete }: AriaChatOnboardingProps) {
  const [step, setStep] = useState(0);
  const [messages, setMessages] = useState<Message[]>([]);
  const [isAriaTyping, setIsAriaTyping] = useState(false);
  const [displayedAriaText, setDisplayedAriaText] = useState("");
  const [profile, setProfile] = useState<OnboardingProfile>({
    domain: "",
    goal: "",
    experience: 3,
    style: "",
    deadline: "",
  });

  const scrollRef = useRef<HTMLDivElement>(null);

  // Typewriter animation
  const fullAriaText = step < STEPS.length ? STEPS[step].ariaText : "";
  useEffect(() => {
    if (!fullAriaText) return;
    setIsAriaTyping(true);
    setDisplayedAriaText("");
    let idx = 0;
    const timer = setInterval(() => {
      idx++;
      setDisplayedAriaText(fullAriaText.slice(0, idx));
      if (idx >= fullAriaText.length) {
        clearInterval(timer);
        setIsAriaTyping(false);
      }
    }, 18);
    return () => clearInterval(timer);
  }, [fullAriaText]);

  // Scroll to bottom on message changes
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, displayedAriaText]);

  function advance(value: string) {
    const key = STEPS[step].key;
    const next = { ...profile };
    if (key === "goal") next.goal = value;
    if (key === "domain") next.domain = value;
    if (key === "style") next.style = value;
    if (key === "deadline") next.deadline = value;
    setProfile(next);

    // Push user message
    setMessages((prev) => [...prev, { role: "aria", text: fullAriaText }, { role: "user", text: value }]);

    if (step < STEPS.length - 1) {
      setStep(step + 1);
    } else {
      // Final step
      setMessages((prev) => [
        ...prev,
        { role: "aria", text: "Perfect. Building your personalized knowledge map..." },
      ]);
      setTimeout(() => onComplete(next), 1500);
    }
  }

  function advanceExperience() {
    setMessages((prev) => [
      ...prev,
      { role: "aria", text: fullAriaText },
      { role: "user", text: `Experience level: ${profile.experience}/5` },
    ]);
    setStep(step + 1);
  }

  // Chip Renderer
  const renderOptions = useMemo(() => {
    const key = STEPS[step]?.key;
    if (key === "goal") return GOALS;
    if (key === "domain") return DOMAINS;
    if (key === "style") return STYLES;
    if (key === "deadline") return DEADLINES;
    return null;
  }, [step]);

  const selectedValue =
    STEPS[step]?.key === "goal" ? profile.goal
      : STEPS[step]?.key === "domain" ? profile.domain
        : STEPS[step]?.key === "style" ? profile.style
          : STEPS[step]?.key === "deadline" ? profile.deadline
            : "";

  return (
    <div className="mx-auto flex max-w-2xl flex-col" style={{ height: "calc(100vh - 4rem)" }}>
      {/* Header */}
      <div className="mb-6 text-center">
        <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-violet-500/20 bg-violet-500/5 px-4 py-1.5 text-xs font-medium text-violet-300">
          <Sparkles className="h-3 w-3" />
          Onboarding — Step {step + 1} of {STEPS.length}
        </div>

        {/* Progress bar */}
        <div className="mx-auto mt-3 h-0.5 max-w-xs overflow-hidden rounded-full bg-white/[0.06]">
          <div
            className="h-full rounded-full bg-gradient-to-r from-violet-500 to-indigo-500 transition-all duration-500 ease-out"
            style={{ width: `${((step + 1) / STEPS.length) * 100}%` }}
          />
        </div>
      </div>

      {/* Chat Area */}
      <div ref={scrollRef} className="glass-card flex-1 overflow-y-auto p-5" style={{ minHeight: 0 }}>
        <div className="space-y-4">
          {/* Previous messages */}
          {messages.map((msg, i) => (
            <div
              key={i}
              className={`flex animate-fade-in-up ${msg.role === "user" ? "justify-end" : "justify-start"}`}
              style={{ animationDelay: `${i * 30}ms` }}
            >
              {msg.role === "aria" ? (
                <div className="flex max-w-[80%] items-start gap-3">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-violet-600 to-indigo-600 text-xs font-bold text-white shadow-glow-violet">
                    A
                  </div>
                  <div className="rounded-2xl rounded-tl-md border border-white/[0.06] bg-white/[0.03] px-4 py-2.5 text-sm leading-relaxed text-zinc-300 whitespace-pre-line">
                    {msg.text}
                  </div>
                </div>
              ) : (
                <div className="max-w-[75%] rounded-2xl rounded-tr-md bg-gradient-to-br from-violet-600/80 to-indigo-600/80 px-4 py-2.5 text-sm font-medium text-white shadow-glow-violet-md">
                  {msg.text}
                </div>
              )}
            </div>
          ))}

          {/* Active Aria message (typing) */}
          {step < STEPS.length && (
            <div className="flex justify-start">
              <div className="flex max-w-[80%] items-start gap-3">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-violet-600 to-indigo-600 text-xs font-bold text-white shadow-glow-violet">
                  A
                </div>
                <div className="rounded-2xl rounded-tl-md border border-white/[0.06] bg-white/[0.03] px-4 py-2.5 text-sm leading-relaxed text-zinc-300 whitespace-pre-line">
                  {displayedAriaText}
                  {isAriaTyping && <span className="ml-0.5 inline-block h-4 w-0.5 bg-violet-400 animate-blink" />}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Input Area */}
      <div className="mt-4 space-y-3 pb-2">
        {!isAriaTyping && step < STEPS.length && STEPS[step].key === "experience" && (
          <div className="glass-card-sm space-y-4 p-5 animate-fade-in">
            <div className="flex items-center justify-between text-xs text-zinc-500">
              <span>Beginner</span>
              <span className="font-semibold text-violet-300 text-lg">{profile.experience}/5</span>
              <span>Expert</span>
            </div>
            <input
              type="range"
              min={1}
              max={5}
              value={profile.experience}
              onChange={(e) => setProfile({ ...profile, experience: Number(e.target.value) })}
              className="w-full"
            />
            <button type="button" onClick={advanceExperience} className="btn-primary w-full">
              Continue
            </button>
          </div>
        )}

        {!isAriaTyping && renderOptions && STEPS[step]?.key !== "experience" && (
          <div className="flex flex-wrap justify-center gap-2 animate-fade-in">
            {renderOptions.map((opt) => {
              const isActive = selectedValue === opt;
              return (
                <button
                  key={opt}
                  type="button"
                  onClick={() => advance(opt)}
                  disabled={!!selectedValue && !isActive}
                  className={`chip ${isActive ? "chip-active" : ""}`}
                >
                  {isActive && <Check className="h-3.5 w-3.5" />}
                  {opt}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
    "./lib/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        void: "#030308",
        deep: "#060612",
        base: "#0a0a1a",
        surface: "#111128",
        elevated: "#181838",
        accent: {
          violet: "#8b5cf6",
          indigo: "#6366f1",
          cyan: "#22d3ee",
        },
      },
      borderRadius: {
        "2xl": "1rem",
        "3xl": "1.25rem",
        "4xl": "1.5rem",
      },
      boxShadow: {
        "glow-violet": "0 0 40px rgba(139, 92, 246, 0.15)",
        "glow-violet-md": "0 0 30px rgba(139, 92, 246, 0.2)",
        "glow-violet-lg": "0 0 60px rgba(139, 92, 246, 0.25)",
        "glow-emerald": "0 0 30px rgba(16, 185, 129, 0.2)",
        "glow-amber": "0 0 30px rgba(245, 158, 11, 0.15)",
        "glow-rose": "0 0 30px rgba(244, 63, 94, 0.15)",
        "glass": "0 8px 32px rgba(0, 0, 0, 0.4)",
      },
      backdropBlur: {
        "xs": "2px",
        "2xl": "40px",
        "3xl": "64px",
      },
      animation: {
        "fade-in-up": "fadeInUp 0.5s ease-out forwards",
        "fade-in": "fadeIn 0.4s ease-out forwards",
        "slide-up": "slideUp 0.35s ease-out forwards",
        "pulse-glow": "pulse-glow 2.5s ease-in-out infinite",
        "spin-slow": "spin-slow 3s linear infinite",
      },
    },
  },
  plugins: [],
};

export default config;

import React, { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Sparkles, X, Send, Mic, MicOff, Compass } from "lucide-react";
import { useAIControl } from "../context/AIControlContext";

const QUICK_PROMPTS = [
  "Book 2 Golden seats for OG",
  "Show action movies",
  "Open RRR details",
  "Go to my bookings",
  "Go back",
  "Go home",
];

const AIAssistant = () => {
  const { isOpen, setIsOpen, messages, thinking, sendCommand } = useAIControl();
  const [input, setInput] = useState("");
  const [listening, setListening] = useState(false);
  const bottomRef = useRef(null);
  const recognitionRef = useRef(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, thinking]);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop?.();
    };
  }, []);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!input.trim() || thinking) return;
    sendCommand(input);
    setInput("");
  };

  const toggleVoice = () => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      alert("Voice recognition is not supported in this browser. Please use Chrome or Edge.");
      return;
    }
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }
    const recognition = new SpeechRecognition();
    recognitionRef.current = recognition;
    recognition.lang = "en-IN";
    recognition.onstart = () => setListening(true);
    recognition.onend = () => setListening(false);
    recognition.onerror = () => setListening(false);
    recognition.onresult = (event) => {
      const transcript = event.results[0][0].transcript;
      setInput(transcript);
      sendCommand(transcript);
    };
    recognition.start();
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="ai-assistant-panel"
          initial={{ opacity: 0, y: 18, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 14, scale: 0.96 }}
          transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          className="fixed bottom-16 right-4 z-50 flex h-[500px] w-[355px] max-w-[92vw] flex-col overflow-hidden rounded-2xl border border-teal-500/35 bg-[#0a131b] shadow-2xl shadow-teal-950/50 md:bottom-6 md:right-6"
        >
          {/* Header */}
          <div className="flex items-center justify-between bg-gradient-to-r from-teal-600 to-emerald-700 px-4 py-3 text-white">
            <div className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-amber-300" />
              <div>
                <h3 className="text-sm font-bold">iMovies AI Concierge</h3>
                <p className="text-[11px] text-teal-100">Live Screen Control & Seat Booking</p>
              </div>
            </div>
            <button onClick={() => setIsOpen(false)} className="rounded-lg p-1 hover:bg-white/20">
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Messages */}
          <div className="flex-1 space-y-3 overflow-y-auto p-4">
            {messages.map((m, idx) => (
              <motion.div
                key={idx}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.16 }}
                className={`flex flex-col ${m.role === "user" ? "items-end" : "items-start"}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${
                    m.role === "user"
                      ? "bg-teal-500 font-medium text-slate-950"
                      : "border border-slate-700 bg-slate-800/90 text-slate-100"
                  }`}
                >
                  {m.text}
                  {m.actionType && (
                    <div className="mt-2 inline-flex items-center gap-1 rounded-full bg-amber-400/20 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-300">
                      <Compass className="h-3 w-3" />
                      Screen Action: {m.actionType}
                    </div>
                  )}
                </div>
              </motion.div>
            ))}
            {thinking && (
              <div className="text-xs italic text-slate-400">AI is checking live showtimes...</div>
            )}
            <div ref={bottomRef} />
          </div>

          {/* Quick Chips */}
          <div className="flex gap-1.5 overflow-x-auto border-t border-slate-800 px-3 py-2">
            {QUICK_PROMPTS.map((q) => (
              <button
                key={q}
                onClick={() => sendCommand(q)}
                className="whitespace-nowrap rounded-full border border-slate-700 bg-slate-800/80 px-2.5 py-1 text-[11px] text-slate-300 hover:border-teal-400 hover:text-white"
              >
                {q}
              </button>
            ))}
          </div>

          {/* Input */}
          <form onSubmit={handleSubmit} className="flex items-center gap-2 border-t border-slate-800 p-3">
            <button
              type="button"
              onClick={toggleVoice}
              title="Voice command"
              className={`rounded-xl p-2 transition ${
                listening
                  ? "animate-pulse bg-amber-400 text-slate-950"
                  : "bg-slate-800 text-slate-300 hover:text-white"
              }`}
            >
              {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            </button>
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask AI to find or book a movie..."
              className="flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white outline-none focus:border-teal-400"
            />
            <button
              type="submit"
              disabled={thinking}
              className="rounded-xl bg-teal-500 p-2 text-slate-950 transition hover:bg-teal-400 disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default AIAssistant;
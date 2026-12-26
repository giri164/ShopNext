/**
 * Microphone button for voice search, shown only where the browser supports speech recognition.
 */
import { useEffect, useRef, useState } from "react";
import { Mic } from "lucide-react";
import { useToast } from "../context/ToastContext";

const Recognition = typeof window !== "undefined" ? window.SpeechRecognition || window.webkitSpeechRecognition : null;

export default function VoiceSearchButton({ onResult }) {
  const { notify } = useToast();
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef(null);

  useEffect(() => () => recognitionRef.current?.abort?.(), []);

  if (!Recognition) return null;

  function toggle() {
    if (listening) {
      recognitionRef.current?.stop();
      return;
    }
    const recognition = new Recognition();
    recognition.lang = "en-IN";
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognition.onresult = (event) => {
      const text = event.results?.[0]?.[0]?.transcript?.trim();
      if (text) onResult(text);
    };
    recognition.onerror = (event) => {
      if (event.error === "not-allowed" || event.error === "service-not-allowed") notify("Allow microphone access to search by voice", "info");
      else if (event.error !== "aborted" && event.error !== "no-speech") notify("Voice search didn't catch that. Try again.", "info");
    };
    recognition.onend = () => setListening(false);
    recognitionRef.current = recognition;
    setListening(true);
    recognition.start();
  }

  return (
    <button type="button" onClick={toggle} aria-label={listening ? "Stop voice search" : "Search by voice"} aria-pressed={listening} className={`voice-btn ${listening ? "is-listening" : ""}`}>
      <Mic size={18} />
    </button>
  );
}

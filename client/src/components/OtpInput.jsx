/**
 * Six separate digit boxes for a one-time code. Not used at the moment; OtpStep uses a single input.
 */
import { useRef } from "react";

export default function OtpInput({ value, onChange, length = 6, disabled = false, autoFocus = true, invalid = false }) {
  const refs = useRef([]);
  const digits = Array.from({ length }, (_, i) => value[i] ?? "");

  function setDigits(next) {
    onChange(next.join("").replace(/\D/g, "").slice(0, length));
  }

  function handleChange(index, event) {
    const typed = event.target.value.replace(/\D/g, "");
    if (!typed) return;
    const next = [...digits];
    typed.split("").forEach((d, offset) => {
      if (index + offset < length) next[index + offset] = d;
    });
    setDigits(next);
    refs.current[Math.min(index + typed.length, length - 1)]?.focus();
  }

  function handleKeyDown(index, event) {
    if (event.key === "Backspace") {
      event.preventDefault();
      const next = [...digits];
      if (next[index]) next[index] = "";
      else if (index > 0) {
        next[index - 1] = "";
        refs.current[index - 1]?.focus();
      }
      setDigits(next);
    } else if (event.key === "ArrowLeft" && index > 0) refs.current[index - 1]?.focus();
    else if (event.key === "ArrowRight" && index < length - 1) refs.current[index + 1]?.focus();
  }

  function handlePaste(event) {
    const pasted = event.clipboardData.getData("text").replace(/\D/g, "").slice(0, length);
    if (!pasted) return;
    event.preventDefault();
    onChange(pasted);
    refs.current[Math.min(pasted.length, length - 1)]?.focus();
  }

  return (
    <div className="flex justify-between gap-2" role="group" aria-label="One-time code">
      {digits.map((digit, i) => (
        <input
          key={i}
          ref={(el) => { refs.current[i] = el; }}
          value={digit}
          onChange={(e) => handleChange(i, e)}
          onKeyDown={(e) => handleKeyDown(i, e)}
          onPaste={handlePaste}
          onFocus={(e) => e.target.select()}
          inputMode="numeric"
          autoComplete={i === 0 ? "one-time-code" : "off"}
          maxLength={length}
          disabled={disabled}
          autoFocus={autoFocus && i === 0}
          aria-label={`Digit ${i + 1}`}
          aria-invalid={invalid ? "true" : undefined}
          className={`otp-box h-14 w-full min-w-0 max-w-14 rounded-2xl border text-center text-2xl font-extrabold text-secondary ${invalid ? "border-danger" : ""}`}
        />
      ))}
    </div>
  );
}

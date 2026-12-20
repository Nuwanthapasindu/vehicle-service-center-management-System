import React, { useRef } from "react";
import "./OtpInput.css";

/**
 * Row of single-digit boxes for a one-time code.
 * `digits` is an array with one entry per box ("" when empty); the parent owns it.
 * Handles typing, backspace, arrow keys, paste and SMS autofill (one-time-code).
 */
function OtpInput({
  digits,
  onChange,
  disabled = false,
  hasError = false,
  autoFocus = true,
  label = "Verification code",
}) {
  const refs = useRef([]);
  const length = digits.length;

  const focusBox = (index) => {
    const box = refs.current[Math.max(0, Math.min(length - 1, index))];
    if (box) box.focus();
  };

  // Writes `chars` into the boxes starting at `start`, then moves focus on.
  const fill = (start, chars) => {
    const next = digits.slice();
    chars.forEach((char, offset) => {
      if (start + offset < length) next[start + offset] = char;
    });
    onChange(next);
    focusBox(start + chars.length);
  };

  const handleChange = (index, event) => {
    const typed = event.target.value.replace(/\D/g, "");
    if (!typed) {
      const next = digits.slice();
      next[index] = "";
      onChange(next);
      return;
    }
    // One digit when typing; several when the keyboard autofills the whole code
    fill(index, typed.length === 1 ? [typed] : typed.split(""));
  };

  const handleKeyDown = (index, event) => {
    if (event.key === "Backspace") {
      event.preventDefault();
      const next = digits.slice();
      if (next[index]) {
        next[index] = "";
      } else if (index > 0) {
        next[index - 1] = "";
        focusBox(index - 1);
      }
      onChange(next);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      focusBox(index - 1);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      focusBox(index + 1);
    }
  };

  const handlePaste = (index, event) => {
    event.preventDefault();
    const pasted = event.clipboardData.getData("text").replace(/\D/g, "");
    if (pasted) fill(index, pasted.slice(0, length - index).split(""));
  };

  return (
    <div
      className={`otp-input-row ${hasError ? "has-error" : ""}`}
      role="group"
      aria-label={label}
    >
      {digits.map((digit, index) => (
        <input
          key={index}
          ref={(element) => (refs.current[index] = element)}
          className={`otp-input-box ${digit ? "is-filled" : ""}`}
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete={index === 0 ? "one-time-code" : "off"}
          autoFocus={autoFocus && index === 0}
          aria-label={`Digit ${index + 1} of ${length}`}
          aria-invalid={hasError}
          disabled={disabled}
          value={digit}
          onChange={(event) => handleChange(index, event)}
          onKeyDown={(event) => handleKeyDown(index, event)}
          onPaste={(event) => handlePaste(index, event)}
          onFocus={(event) => event.target.select()}
        />
      ))}
    </div>
  );
}

export default OtpInput;

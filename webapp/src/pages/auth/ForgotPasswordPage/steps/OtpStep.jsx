import React, { useState } from "react";
import OtpInput from "../../../../components/OtpInput/OtpInput";

const formatCountdown = (seconds) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

function OtpStep({
  digits,
  onDigitsChange,
  error,
  cooldown,
  onResend,
  onContinue,
  onChangeNumber,
}) {
  const [isResending, setIsResending] = useState(false);
  const isComplete = digits.every(Boolean);

  const handleSubmit = (event) => {
    event.preventDefault();
    if (isComplete) onContinue();
  };

  const handleResend = async () => {
    setIsResending(true);
    try {
      await onResend();
    } finally {
      setIsResending(false);
    }
  };

  return (
    <form className="fpw-form" onSubmit={handleSubmit} noValidate>
      {/* key restarts the shake animation each time the server rejects a code */}
      <div className={error ? "fpw-shake" : ""} key={error || "ok"}>
        <OtpInput
          digits={digits}
          onChange={onDigitsChange}
          hasError={Boolean(error)}
        />
      </div>

      {error && (
        <span className="fpw-error fpw-error--center" role="alert">
          <i className="fa-solid fa-circle-exclamation"></i>
          {error}
        </span>
      )}

      <button
        type="submit"
        className="fpw-btn fpw-btn--primary"
        disabled={!isComplete}
      >
        <span>Continue</span>
        <i className="fa-solid fa-arrow-right"></i>
      </button>

      <div className="fpw-links">
        <button
          type="button"
          className="fpw-link-btn"
          onClick={handleResend}
          disabled={cooldown > 0 || isResending}
        >
          {isResending ? (
            <i className="fa-solid fa-spinner fa-spin"></i>
          ) : cooldown > 0 ? (
            `Resend code in ${formatCountdown(cooldown)}`
          ) : (
            "Resend code"
          )}
        </button>
        <button type="button" className="fpw-link-btn" onClick={onChangeNumber}>
          Wrong number?
        </button>
      </div>
    </form>
  );
}

export default OtpStep;

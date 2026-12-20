import React, { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import axios from "axios";
import { toast } from "react-toastify";
import Header from "../../../components/Header/Header";
import Footer from "../../../components/Footer/Footer";
import { enums } from "../../../constants/enum";
import { toCanonicalMobile } from "../../../util/mobile";
import MobileStep from "./steps/MobileStep";
import OtpStep from "./steps/OtpStep";
import PasswordStep from "./steps/PasswordStep";
import SuccessStep from "./steps/SuccessStep";
import "./ForgotPasswordPage.css";

const OTP_LENGTH = 6;
const RESEND_COOLDOWN_SECONDS = 60;
const LEAVE_ANIMATION_MS = 180;

const STEPS = [
  { key: "mobile", label: "Mobile", icon: "fa-mobile-screen-button" },
  { key: "verify", label: "Verify", icon: "fa-shield-halved" },
  { key: "password", label: "Password", icon: "fa-lock" },
];
const SUCCESS_STEP = STEPS.length;

const emptyDigits = () => Array(OTP_LENGTH).fill("");

const messageOf = (error) =>
  error?.response?.data?.payload?.message || enums.DEFAULT_ERROR_MESSAGE;

// 0771234567 -> "077 ••• 4567"
const maskMobile = (value) => {
  const mobile = toCanonicalMobile(value);
  return mobile ? `${mobile.slice(0, 3)} ••• ${mobile.slice(-4)}` : "";
};

const prefersReducedMotion = () =>
  typeof window !== "undefined" &&
  window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

function ForgotPasswordPage() {
  const [step, setStep] = useState(0);
  const [direction, setDirection] = useState("forward");
  const [leaving, setLeaving] = useState(false);
  const [mobile, setMobile] = useState("");
  const [digits, setDigits] = useState(emptyDigits);
  const [otpError, setOtpError] = useState("");
  const [cooldown, setCooldown] = useState(0);
  const leaveTimer = useRef(null);

  useEffect(() => () => clearTimeout(leaveTimer.current), []);

  // Count down until another code may be requested
  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const id = setTimeout(() => setCooldown((seconds) => seconds - 1), 1000);
    return () => clearTimeout(id);
  }, [cooldown]);

  // Slide the current panel out, then bring the next one in
  const goTo = useCallback((next, nextDirection) => {
    setDirection(nextDirection);
    clearTimeout(leaveTimer.current);
    if (prefersReducedMotion()) {
      setStep(next);
      return;
    }
    setLeaving(true);
    leaveTimer.current = setTimeout(() => {
      setStep(next);
      setLeaving(false);
    }, LEAVE_ANIMATION_MS);
  }, []);

  const requestCode = async (value) => {
    const response = await axios.post("/auth/forgotPassword", {
      mobile: toCanonicalMobile(value),
    });
    setCooldown(RESEND_COOLDOWN_SECONDS);
    return response?.data?.payload?.message;
  };

  const handleMobileSubmit = async (values, { setSubmitting }) => {
    try {
      const sameNumber =
        toCanonicalMobile(values.mobile) === toCanonicalMobile(mobile);
      // Coming back with the same number: the code already sent is still valid
      if (sameNumber && cooldown > 0) {
        goTo(1, "forward");
        return;
      }
      const message = await requestCode(values.mobile);
      toast.success(message || "Verification code sent.");
      setMobile(values.mobile.trim());
      setDigits(emptyDigits());
      setOtpError("");
      goTo(1, "forward");
    } catch (error) {
      toast.error(messageOf(error));
    } finally {
      setSubmitting(false);
    }
  };

  const handleResend = async () => {
    try {
      const message = await requestCode(mobile);
      toast.success(message || "Verification code sent.");
      setDigits(emptyDigits());
      setOtpError("");
    } catch (error) {
      toast.error(messageOf(error));
    }
  };

  const handleDigitsChange = (next) => {
    setDigits(next);
    if (otpError) setOtpError("");
  };

  // The code and the new password are checked together by the server (a code
  // can only be used once), so the code is held here until the last step.
  const handleReset = async (values, { setSubmitting }) => {
    try {
      await axios.put("/auth/reset-password", {
        mobile: toCanonicalMobile(mobile),
        otp: digits.join(""),
        password: values.password,
      });
      toast.success("Password updated successfully!");
      goTo(SUCCESS_STEP, "forward");
    } catch (error) {
      const message = messageOf(error);
      if (message === "Invalid OTP") {
        setDigits(emptyDigits());
        setOtpError(
          "That code is incorrect or has expired. Enter it again, or request a new one.",
        );
        goTo(1, "back");
      } else {
        toast.error(message);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const copy = [
    {
      title: "Forgot Password?",
      text: "Enter your registered mobile number. We'll text you a 6-digit code.",
    },
    {
      title: "Enter the code",
      text: `We sent a 6-digit code to ${maskMobile(mobile)}. It expires in 10 minutes.`,
    },
    {
      title: "Create a new password",
      text: "Choose a strong password that you don't use anywhere else.",
    },
    {
      title: "Password updated",
      text: "Your password has been changed. You can sign in with it now.",
    },
  ][step];

  const panelClass = [
    "fpw-panel",
    `fpw-panel--${direction}`,
    leaving ? `is-leaving is-leaving--${direction}` : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className="fpw-page">
      <Header />
      <main className="fpw-main">
        <div className="fpw-card">
          <ol className="fpw-stepper" aria-label="Password reset progress">
            {STEPS.map((item, index) => (
              <React.Fragment key={item.key}>
                {index > 0 && (
                  <li
                    className={`fpw-line ${step >= index ? "is-done" : ""}`}
                    role="presentation"
                  />
                )}
                <li
                  className={`fpw-step ${
                    step > index ? "is-done" : step === index ? "is-active" : ""
                  }`}
                  aria-current={step === index ? "step" : undefined}
                >
                  <span className="fpw-dot">
                    <i
                      className={`fa-solid ${step > index ? "fa-check" : item.icon}`}
                    ></i>
                  </span>
                  <span className="fpw-step-label">{item.label}</span>
                </li>
              </React.Fragment>
            ))}
          </ol>

          <div className="fpw-viewport">
            <div key={step} className={panelClass}>
              <h2 className="fpw-title" aria-live="polite">
                {copy.title}
              </h2>
              <p className="fpw-subtitle">{copy.text}</p>

              {step === 0 && (
                <MobileStep initialMobile={mobile} onSubmit={handleMobileSubmit} />
              )}
              {step === 1 && (
                <OtpStep
                  digits={digits}
                  onDigitsChange={handleDigitsChange}
                  error={otpError}
                  cooldown={cooldown}
                  onResend={handleResend}
                  onContinue={() => goTo(2, "forward")}
                  onChangeNumber={() => goTo(0, "back")}
                />
              )}
              {step === 2 && (
                <PasswordStep
                  onSubmit={handleReset}
                  onBack={() => goTo(1, "back")}
                />
              )}
              {step === SUCCESS_STEP && <SuccessStep />}
            </div>
          </div>

          {step < SUCCESS_STEP && (
            <div className="fpw-footer">
              <Link to="/login" className="fpw-back-link">
                <i className="fa-solid fa-arrow-left"></i>
                <span>Back to Sign In</span>
              </Link>
            </div>
          )}
        </div>
      </main>
      <Footer />
    </div>
  );
}

export default ForgotPasswordPage;

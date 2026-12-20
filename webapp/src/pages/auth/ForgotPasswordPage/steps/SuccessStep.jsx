import React from "react";
import { Link } from "react-router-dom";

function SuccessStep() {
  return (
    <div className="fpw-success">
      <svg
        className="fpw-check"
        viewBox="0 0 52 52"
        aria-hidden="true"
        focusable="false"
      >
        <circle className="fpw-check-circle" cx="26" cy="26" r="24" fill="none" />
        <path className="fpw-check-mark" fill="none" d="M14 27l8 8 16-17" />
      </svg>
      <Link to="/login" className="fpw-btn fpw-btn--primary" autoFocus>
        <span>Sign In</span>
        <i className="fa-solid fa-arrow-right"></i>
      </Link>
    </div>
  );
}

export default SuccessStep;

import React, { useState } from "react";
import { Form, Formik } from "formik";
import { newPasswordValidationSchema } from "../../../../schemas/auth";
import PasswordStrengthIndicator from "../../../../components/PasswordStrengthIndicator/PasswordStrengthIndicator";

function PasswordStep({ onSubmit, onBack }) {
  const [showPassword, setShowPassword] = useState(false);

  return (
    <Formik
      initialValues={{ password: "", confirmPassword: "" }}
      validationSchema={newPasswordValidationSchema}
      validateOnMount
      onSubmit={onSubmit}
    >
      {({
        values,
        errors,
        touched,
        handleChange,
        handleBlur,
        isSubmitting,
        isValid,
      }) => {
        const hasError = (name) => touched[name] && errors[name];
        return (
          <Form className="fpw-form" noValidate>
            <div className="fpw-field">
              <label htmlFor="fpw-password">New Password</label>
              <div
                className={`fpw-input-wrap ${hasError("password") ? "has-error" : ""}`}
              >
                <i className="fa-solid fa-lock fpw-input-icon"></i>
                <input
                  type={showPassword ? "text" : "password"}
                  id="fpw-password"
                  name="password"
                  placeholder="••••••••"
                  autoComplete="new-password"
                  autoFocus
                  value={values.password}
                  onChange={handleChange}
                  onBlur={handleBlur}
                />
                <button
                  type="button"
                  className="fpw-toggle"
                  onClick={() => setShowPassword((shown) => !shown)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  <i
                    className={`fa-regular ${showPassword ? "fa-eye-slash" : "fa-eye"}`}
                  ></i>
                </button>
              </div>
              {hasError("password") && (
                <span className="fpw-error" role="alert">
                  <i className="fa-solid fa-circle-exclamation"></i>
                  {errors.password}
                </span>
              )}
            </div>

            <PasswordStrengthIndicator password={values.password} detailed />

            <div className="fpw-field">
              <label htmlFor="fpw-confirm">Confirm Password</label>
              <div
                className={`fpw-input-wrap ${hasError("confirmPassword") ? "has-error" : ""}`}
              >
                <i className="fa-solid fa-lock fpw-input-icon"></i>
                <input
                  type={showPassword ? "text" : "password"}
                  id="fpw-confirm"
                  name="confirmPassword"
                  placeholder="••••••••"
                  autoComplete="new-password"
                  value={values.confirmPassword}
                  onChange={handleChange}
                  onBlur={handleBlur}
                />
              </div>
              {hasError("confirmPassword") && (
                <span className="fpw-error" role="alert">
                  <i className="fa-solid fa-circle-exclamation"></i>
                  {errors.confirmPassword}
                </span>
              )}
            </div>

            <button
              type="submit"
              className="fpw-btn fpw-btn--primary"
              disabled={isSubmitting || !isValid}
            >
              {isSubmitting ? (
                <>
                  <i className="fa-solid fa-spinner fa-spin"></i>
                  <span>Updating...</span>
                </>
              ) : (
                <>
                  <span>Update Password</span>
                  <i className="fa-solid fa-check"></i>
                </>
              )}
            </button>

            <div className="fpw-links fpw-links--center">
              <button
                type="button"
                className="fpw-link-btn"
                onClick={onBack}
                disabled={isSubmitting}
              >
                <i className="fa-solid fa-arrow-left"></i> Back to code
              </button>
            </div>
          </Form>
        );
      }}
    </Formik>
  );
}

export default PasswordStep;

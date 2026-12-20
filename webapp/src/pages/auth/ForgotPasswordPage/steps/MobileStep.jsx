import React from "react";
import { Form, Formik } from "formik";
import { forgotPasswordValidationSchema } from "../../../../schemas/auth";

function MobileStep({ initialMobile, onSubmit }) {
  return (
    <Formik
      initialValues={{ mobile: initialMobile }}
      validationSchema={forgotPasswordValidationSchema}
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
        const showError = touched.mobile && errors.mobile;
        return (
          <Form className="fpw-form" noValidate>
            <div className="fpw-field">
              <label htmlFor="fpw-mobile">Mobile Number</label>
              <div className={`fpw-input-wrap ${showError ? "has-error" : ""}`}>
                <i className="fa-solid fa-phone fpw-input-icon"></i>
                <input
                  type="tel"
                  id="fpw-mobile"
                  name="mobile"
                  placeholder="e.g. 0771234567"
                  autoComplete="tel"
                  autoFocus
                  value={values.mobile}
                  onChange={handleChange}
                  onBlur={handleBlur}
                />
              </div>
              {showError && (
                <span className="fpw-error" role="alert">
                  <i className="fa-solid fa-circle-exclamation"></i>
                  {errors.mobile}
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
                  <span>Sending code...</span>
                </>
              ) : (
                <>
                  <span>Send Code</span>
                  <i className="fa-solid fa-arrow-right"></i>
                </>
              )}
            </button>
          </Form>
        );
      }}
    </Formik>
  );
}

export default MobileStep;

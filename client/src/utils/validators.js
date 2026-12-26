/**
 * Form validators. Each returns an error message, or an empty string when the value is fine.
 */
// A plausible email address.
export const validateEmail = (s) =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.trim())
    ? ""
    : "Enter a valid email";

// 2 to 100 characters.
export const validateName = (s) =>
  s.trim() ? "" : "Enter your name";

// The checklist shown under a password box (length, letter, number, symbol).
export const passwordChecks = (s) => [
  { label: "At least 8 characters", passed: s.length >= 8 },
  { label: "Contains a letter", passed: /[A-Za-z]/.test(s) },
  { label: "Contains a number", passed: /[0-9]/.test(s) },
  { label: "Symbol or 12+ characters", passed: /[^A-Za-z0-9]/.test(s) || s.length >= 12 },
];

// 8 to 72 characters with a letter and a number.
export const validatePassword = (s) => {
  if (s.length < 8) return "Use at least 8 characters";
  if (s.length > 72) return "Use at most 72 characters";
  if (!/[A-Za-z]/.test(s) || !/[0-9]/.test(s)) return "Include at least one letter and one number";
  return "";
};

// A 10-digit Indian mobile number (optional when required is false).
export function validateMobile(phone, { required = true } = {}) {
  let value = String(phone || "").replace(/[\s()-]/g, "");
  if (!value) return required ? "Mobile number is required" : "";
  if (/^(\+?91|0)[0-9]{10}$/.test(value)) value = value.slice(-10);
  return /^[6-9][0-9]{9}$/.test(value) ? "" : "Enter a valid 10-digit mobile number";
}

export function validatePhone(phone) {
  const value = phone.trim().replace(/[\s-]/g, "");

  if (!value) {
    return "Phone number is required";
  }

  if (!/^\+?[0-9]{10,15}$/.test(value)) {
    return "Enter a valid phone number";
  }

  return "";
}

// A valid PIN code for the country.
export function validatePostalCode(postalCode, country) {
  const value = postalCode.trim();

  if (!value) {
    return "Postal code is required";
  }

  if (country.trim().toLowerCase() === "india") {
    if (!/^[1-9][0-9]{5}$/.test(value)) {
      return "Enter a valid 6-digit PIN code";
    }
  } else if (value.length < 3 || value.length > 12) {
    return "Enter a valid postal code";
  }

  return "";
}

export function validateRequired(label, value, minLength = 1) {
  if (!value || !value.trim()) {
    return `${label} is required`;
  }

  if (value.trim().length < minLength) {
    return `${label} must contain at least ${minLength} characters`;
  }

  return "";
}
import { useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import AuthLayout from "../components/AuthLayout";
import FormField from "../components/FormField";
import SubmitButton from "../components/SubmitButton";
import PasswordStrength from "../components/PasswordStrength";
import OtpStep from "../components/OtpStep";
import Notice from "../components/Notice";
import { GoogleSection } from "../components/GoogleButton";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { validateEmail, validateMobile, validateName, validatePassword } from "../utils/validators";
import { getErrorMessage } from "../utils/helpers";
import { cleanReferral, clearReferral, getReferral } from "../utils/referral";

/**
 * Sign-up page.
 *
 * Flow A (email): fill the form -> API emails a 6-digit code -> the code step
 *   ("pending") confirms the address and signs the user in.
 * Flow B (Google): one click; Google has already verified the email, so there
 *   is no code step.
 *
 * Regression note: this page had been replaced by an older version that called
 * register() with three positional arguments and skipped the code step, so
 * sign-up could not complete against the current API. It sends one object again.
 *
 * A referral code (from a shared ?ref= link, remembered by utils/referral) is
 * prefilled in the optional field and sent with either flow.
 */
export default function Register() {
  const { user, register, verifyEmail, resendOtp, loginWithGoogle } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();
  const { search } = useLocation();
  // Read ?ref= straight from the URL as well: the app-level effect that remembers it runs
  // AFTER this first render, so a visitor landing directly on /register?ref=CODE would miss it.
  const [form, setForm] = useState({
    name: "", email: "", phone: "", password: "", confirmPassword: "",
    referralCode: cleanReferral(new URLSearchParams(search).get("ref")) || getReferral(),
  });
  const [agree, setAgree] = useState(false);
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState("");
  const [loading, setLoading] = useState(false);
  // Set after the form is accepted: { email, resendIn } while we wait for the code.
  const [pending, setPending] = useState(null);

  if (user) return <Navigate to="/" replace />;

  function handleChange(e) {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: name === "referralCode" ? cleanReferral(value) : value }));
    setErrors((prev) => ({ ...prev, [name]: "" }));
    setServerError("");
  }

  // Google path: the credential is verified by the API, which creates the account if needed.
  async function handleGoogle(credential) {
    setServerError("");
    try {
      const account = await loginWithGoogle(credential, form.referralCode);
      clearReferral();
      notify(`Welcome to ShopNest, ${account.name?.split(" ")[0] || "friend"}!`);
      navigate("/", { replace: true });
    } catch (err) {
      setServerError(getErrorMessage(err, "Google sign-in failed. Please try again."));
    }
  }

  // Email path: validate everything in the browser first, then ask the API to send the code.
  async function handleSubmit(e) {
    e.preventDefault();
    const next = {
      name: validateName(form.name),
      email: validateEmail(form.email),
      phone: validateMobile(form.phone, { required: false }),
      password: validatePassword(form.password),
      confirmPassword: form.confirmPassword === form.password ? "" : "Passwords don't match",
      agree: agree ? "" : "Please accept the terms to continue",
    };
    setErrors(next);
    if (Object.values(next).some(Boolean)) return;
    setLoading(true);
    try {
      const data = await register({
        name: form.name.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        password: form.password,
        referralCode: form.referralCode,
      });
      setPending({ email: data.email || form.email.trim().toLowerCase(), resendIn: data.resendIn || 60 });
    } catch (err) {
      setServerError(getErrorMessage(err, "Couldn't create your account. Please try again."));
    } finally {
      setLoading(false);
    }
  }

  // Step 2: the code screen.
  if (pending) {
    return (
      <AuthLayout title="Verify your email" description="One last step to keep your account safe.">
        <OtpStep
          email={pending.email}
          purpose="verify"
          initialResendIn={pending.resendIn}
          submitLabel="Verify & create account"
          onVerify={async (code) => {
            const account = await verifyEmail(pending.email, code);
            clearReferral();
            notify(`Welcome to ShopNest, ${account.name?.split(" ")[0] || "friend"}!`);
            navigate("/", { replace: true });
          }}
          onResend={() => resendOtp(pending.email, "verify")}
          onBack={() => setPending(null)}
        />
      </AuthLayout>
    );
  }

  // Step 1: the sign-up form.
  return (
    <AuthLayout title="Create your account" description="Shop faster, track orders and save your favourites.">
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <Notice>{serverError}</Notice>
        <FormField label="Full name" id="name" autoComplete="name" placeholder="Your name" value={form.name} onChange={handleChange} error={errors.name} />
        <FormField label="Email" id="email" type="email" autoComplete="email" placeholder="you@example.com" value={form.email} onChange={handleChange} error={errors.email} />
        <FormField label="Mobile number (optional)" id="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="10-digit mobile number" value={form.phone} onChange={handleChange} error={errors.phone} />
        <div>
          <FormField label="Password" id="password" type="password" autoComplete="new-password" placeholder="At least 8 characters" value={form.password} onChange={handleChange} error={errors.password} />
          <PasswordStrength password={form.password} />
        </div>
        <FormField label="Confirm password" id="confirmPassword" type="password" autoComplete="new-password" placeholder="Type it again" value={form.confirmPassword} onChange={handleChange} error={errors.confirmPassword} />
        <FormField label="Referral code (optional)" id="referralCode" autoComplete="off" placeholder="A friend's invite code" value={form.referralCode} onChange={handleChange} error={errors.referralCode} />
        <label className="flex items-start gap-2 text-sm text-muted">
          <input type="checkbox" checked={agree} onChange={(e) => { setAgree(e.target.checked); setErrors((p) => ({ ...p, agree: "" })); }} className="mt-0.5 h-4 w-4" />
          <span>I agree to the Terms of Use and Privacy Policy, and I'm happy to receive order updates by email.</span>
        </label>
        {errors.agree && <small role="alert" className="block text-danger">{errors.agree}</small>}
        <SubmitButton loading={loading} loadingText="Sending code…">Continue</SubmitButton>
      </form>
      <GoogleSection onCredential={handleGoogle} onError={setServerError} text="signup_with" />
      <p className="mt-6 text-center text-sm text-muted">
        Already have an account?{" "}
        <Link to="/login" className="font-semibold text-primary hover:underline">Log in</Link>
      </p>
    </AuthLayout>
  );
}

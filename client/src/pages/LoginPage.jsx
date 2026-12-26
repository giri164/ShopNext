import { useState } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { KeyRound, Mail } from "lucide-react";
import AuthLayout from "../components/AuthLayout";
import { GoogleSection } from "../components/GoogleButton";
import FormField from "../components/FormField";
import SubmitButton from "../components/SubmitButton";
import OtpStep from "../components/OtpStep";
import Notice from "../components/Notice";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { validateEmail } from "../utils/validators";
import { getErrorMessage } from "../utils/helpers";
import { clearReferral, getReferral } from "../utils/referral";

/**
 * Login page. Three ways in:
 *  - password,
 *  - an emailed one-time code ("Email code" tab),
 *  - Continue with Google (button under the form).
 * A person whose email is still unverified is taken to the code step automatically.
 */
export default function Login() {
  const { user, login, verifyEmail, resendOtp, requestLoginOtp, verifyLoginOtp, loginWithGoogle, sessionNotice, clearSessionNotice } = useAuth();
  const { notify } = useToast();
  const location = useLocation();
  const redirectTo = location.state?.from?.pathname ?? "/";
  const [mode, setMode] = useState("password");
  const [form, setForm] = useState({ email: location.state?.email || "", password: "" });
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState("");
  const [loading, setLoading] = useState(false);
  const [otp, setOtp] = useState(null);

  if (user) return <Navigate to={redirectTo} replace />;

  function handleChange(e) {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
    setErrors((prev) => ({ ...prev, [name]: "" }));
    setServerError("");
    clearSessionNotice();
  }

  const welcome = (account) => notify(`Welcome back, ${account.name?.split(" ")[0] || "there"}!`);

  // Google gave us a signed credential: let the API verify it and start the session.
  // A referral code remembered from a shared link is sent too, in case this is a first visit.
  async function handleGoogle(credential) {
    setServerError("");
    try {
      welcome(await loginWithGoogle(credential, getReferral()));
      clearReferral();
    } catch (err) {
      setServerError(getErrorMessage(err, "Google sign-in failed. Please try again."));
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    const next = {
      email: validateEmail(form.email),
      password: mode === "password" && !form.password ? "Password is required" : "",
    };
    setErrors(next);
    if (next.email || next.password) return;
    setLoading(true);
    setServerError("");
    try {
      const email = form.email.trim();
      if (mode === "password") welcome(await login(email, form.password));
      else {
        const data = await requestLoginOtp(email);
        if (data.accountExists === false) {
          setServerError("This email isn't registered with ShopNest. Create an account to receive a verification code.");
          return;
        }
        setOtp({ purpose: "login", email: email.toLowerCase(), resendIn: data.resendIn || 60 });
      }
    } catch (err) {
      const data = err.response?.data;
      if (data?.needsVerification) setOtp({ purpose: "verify", email: data.email, resendIn: data.resendIn || 60 });
      else setServerError(getErrorMessage(err, "Incorrect email or password."));
    } finally {
      setLoading(false);
    }
  }

  if (otp) {
    const verifying = otp.purpose === "verify";
    return (
      <AuthLayout title={verifying ? "Verify your email" : "Enter your login code"} description={verifying ? "Your email isn't verified yet. Enter the code we just sent." : "No password needed. Just the code from your inbox."}>
        <OtpStep
          email={otp.email}
          purpose={otp.purpose}
          initialResendIn={otp.resendIn}
          submitLabel={verifying ? "Verify & log in" : "Log in"}
          onVerify={async (code) => welcome(verifying ? await verifyEmail(otp.email, code) : await verifyLoginOtp(otp.email, code))}
          onResend={() => resendOtp(otp.email, otp.purpose)}
          onBack={() => setOtp(null)}
        />
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title="Welcome back" description="Log in to track orders, use saved addresses and check out faster.">
      <div className="mb-5 grid grid-cols-2 gap-2 rounded-2xl bg-violet-50 p-1.5" role="tablist" aria-label="Login method">
        {[["password", "Password", KeyRound], ["otp", "Email code", Mail]].map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={mode === id}
            onClick={() => { setMode(id); setServerError(""); setErrors({}); }}
            className={`flex items-center justify-center gap-2 rounded-xl py-2 text-sm font-bold ${mode === id ? "bg-white text-primary shadow-[0_3px_0_#ddd6fe]" : "text-muted hover:text-primary"}`}
          >
            <Icon size={16} /> {label}
          </button>
        ))}
      </div>
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <Notice type="info">{sessionNotice}</Notice>
        <Notice>{serverError}</Notice>
        <FormField label="Email" id="email" type="email" autoComplete="email" placeholder="you@example.com" value={form.email} onChange={handleChange} error={errors.email} />
        {mode === "password" && (
          <div>
            <FormField label="Password" id="password" type="password" autoComplete="current-password" placeholder="Enter your password" value={form.password} onChange={handleChange} error={errors.password} />
            <div className="mt-2 text-right">
              <Link to="/forgot-password" state={{ email: form.email }} className="text-sm font-semibold text-primary hover:underline">Forgot password?</Link>
            </div>
          </div>
        )}
        <SubmitButton loading={loading} loadingText={mode === "password" ? "Logging in…" : "Sending code…"}>
          {mode === "password" ? "Log in" : "Send login code"}
        </SubmitButton>
      </form>
      <GoogleSection onCredential={handleGoogle} onError={setServerError} text="signin_with" />
      <p className="mt-6 text-center text-sm text-muted">
        New to ShopNest?{" "}
        <Link to="/register" className="font-semibold text-primary hover:underline">Create an account</Link>
      </p>
    </AuthLayout>
  );
}

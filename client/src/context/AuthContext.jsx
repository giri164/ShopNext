import { createContext, useCallback, useContext, useEffect, useState } from "react";
import api, { preview } from "../api/axios";

/**
 * AuthContext: who is signed in, and every way to sign in or out.
 *
 * The session lives in two localStorage keys (the JWT and a copy of the profile)
 * so a refresh keeps the user signed in. The token is also set as the default
 * Authorization header of the shared axios instance.
 */
const Auth = createContext(null);
export const useAuth = () => useContext(Auth);

const TOKEN_KEY = preview ? "shopnest_demo_token" : "shopnest_token";
const USER_KEY = preview ? "shopnest_demo_user" : "shopnest_user";

// Forget the session completely (used on logout and when the server says it expired).
function clearStorage() {
  delete api.defaults.headers.common.Authorization;
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(USER_KEY)) || null;
      const token = localStorage.getItem(TOKEN_KEY);
      if (!preview && !token) {
        localStorage.removeItem(USER_KEY);
        return null;
      }
      if (token) api.defaults.headers.common.Authorization = "Bearer " + token;
      return saved;
    } catch {
      return null;
    }
  });
  const [sessionNotice, setSessionNotice] = useState("");

  const logout = useCallback(() => {
    clearStorage();
    setUser(null);
  }, []);

  // Store a fresh session returned by login / register-verify / Google / reset-password.
  const saveSession = useCallback((data) => {
    if (!preview && !data.token) throw new Error("Missing session token");
    const token = preview ? "demo-session" : data.token;
    if (token) {
      api.defaults.headers.common.Authorization = "Bearer " + token;
      localStorage.setItem(TOKEN_KEY, token);
    }
    const next = { ...data, token };
    setUser(next);
    localStorage.setItem(USER_KEY, JSON.stringify(next));
    return next;
  }, []);

  const updateUser = useCallback((patch) => {
    setUser((prev) => {
      if (!prev) return prev;
      const next = { ...prev, ...patch, token: patch.token || prev.token };
      if (patch.token) {
        api.defaults.headers.common.Authorization = "Bearer " + patch.token;
        localStorage.setItem(TOKEN_KEY, patch.token);
      }
      localStorage.setItem(USER_KEY, JSON.stringify(next));
      return next;
    });
  }, []);

  useEffect(() => {
    const id = api.interceptors.response.use(
      (response) => response,
      (error) => {
        const url = error.config?.url || "";
        const hadToken = Boolean(error.config?.headers?.Authorization);
        // A 401 on an authenticated call means the token expired or was revoked: sign out.
        // Failed login-type calls are excluded because a wrong password is not an expired session.
        if (error.response?.status === 401 && hadToken && !/\/api\/auth\/(login|verify|reset|google)/.test(url)) {
          clearStorage();
          setUser(null);
          setSessionNotice(error.response?.data?.message || "Your session has expired. Please log in again.");
        }
        return Promise.reject(error);
      },
    );
    return () => api.interceptors.response.eject(id);
  }, []);

  useEffect(() => {
    const token = localStorage.getItem(TOKEN_KEY);
    if (!token || preview) return;
    let active = true;
    api
      .get("/api/auth/me")
      .then(({ data }) => {
        if (!active) return;
        const next = { ...data, token };
        setUser(next);
        localStorage.setItem(USER_KEY, JSON.stringify(next));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const post = async (path, body) => (await api.post("/api/auth/" + path, body)).data;

  const value = {
    user,
    sessionNotice,
    clearSessionNotice: () => setSessionNotice(""),
    logout,
    updateUser,
    login: async (email, password) => saveSession(await post("login", { email, password })),
    register: (fields) => post("register", fields),
    verifyEmail: async (email, code) => saveSession(await post("verify-email", { email, code })),
    resendOtp: (email, purpose) => post("resend-otp", { email, purpose }),
    requestLoginOtp: (email) => post("login-otp", { email }),
    verifyLoginOtp: async (email, code) => saveSession(await post("login-otp/verify", { email, code })),
    // Send the Google ID token to our API, which verifies it and returns a normal session.
    loginWithGoogle: async (credential, referralCode) => saveSession(await post("google", { credential, referralCode })),
    forgotPassword: (email) => post("forgot-password", { email }),
    resetPassword: async (email, code, password) => saveSession(await post("reset-password", { email, code, password })),
  };

  return <Auth.Provider value={value}>{children}</Auth.Provider>;
}

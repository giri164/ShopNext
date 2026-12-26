/**
 * Application entry point.
 * Picks the router (HashRouter in demo mode so a static host needs no rewrite rules,
 * BrowserRouter otherwise) and wraps the app in its providers. The order matters:
 * theme first (so the colours exist before anything paints), then toasts, sign-in,
 * the bag, the compare list and the saved-for-later list.
 */
import { createRoot } from "react-dom/client";
import { BrowserRouter, HashRouter } from "react-router-dom";
import { preview } from "./api/axios";
import { AuthProvider } from "./context/AuthContext";
import { CartProvider } from "./context/CartContext";
import { ToastProvider } from "./context/ToastContext";
import { ThemeProvider } from "./context/ThemeContext";
import { CompareProvider } from "./context/CompareContext";
import { SavedProvider } from "./context/SavedContext";
import App from "./App";
import "./index.css";
import "./features.css";
import "./themes.css";
const Router = preview ? HashRouter : BrowserRouter;
createRoot(document.getElementById("root")).render(
  <Router>
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <CartProvider>
            <CompareProvider>
              <SavedProvider>
                <App />
              </SavedProvider>
            </CompareProvider>
          </CartProvider>
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  </Router>,
);

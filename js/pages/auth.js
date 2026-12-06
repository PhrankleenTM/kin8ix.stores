import { api, errorMessage } from "../api.js";
import { clearAuthCache, loadSettings, cachedSettings } from "../store.js";
import { el, qs, param, toast, setMeta, icon } from "../ui.js";

const page = document.body.dataset.page;

function settingsLater() {
  loadSettings().catch(() => null);
}

function go(next, fallback = "/account.html") {
  window.location.href = param("next") || next || fallback;
}

async function afterAuth() {
  clearAuthCache();
  go();
}

function bindPasswordToggle(form) {
  form.querySelectorAll("[data-toggle-password]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const input = form.querySelector(`#${btn.dataset.togglePassword}`);
      if (!input) return;
      input.type = input.type === "password" ? "text" : "password";
    });
  });
}

function busy(form, on, label) {
  const btn = form.querySelector('button[type="submit"]');
  if (!btn) return;
  btn.disabled = on;
  if (label) btn.textContent = on ? label : btn.dataset.label || btn.textContent;
}

/* ----------------------------- Login -------------------------------------- */
async function login() {
  const form = qs("[data-login]");
  bindPasswordToggle(form);
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    busy(form, true, "Signing in…");
    try {
      await api.post("/api/auth/sign-in/email", {
        email: form.email.value.trim(),
        password: form.password.value,
      });
      await afterAuth();
    } catch (err) {
      toast(errorMessage(err), "error", 6000);
      busy(form, false);
    }
  });
}

/* ---------------------------- Register ------------------------------------ */
async function register() {
  const form = qs("[data-register]");
  bindPasswordToggle(form);
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const password = form.password.value;
    if (password !== form.confirm.value) {
      toast("Passwords do not match", "error");
      return;
    }
    busy(form, true, "Creating account…");
    try {
      await api.post("/api/auth/sign-up/email", {
        name: form.name.value.trim(),
        email: form.email.value.trim(),
        password,
        callbackURL: `${window.location.origin}/verify-email.html`,
      });
      clearAuthCache();
      qs("[data-register]").replaceChildren(
        el(
          "div",
          { class: "alert alert-success", style: "margin-top:16px" },
          el("strong", { text: "Almost there! " }),
          "We sent a verification link to your email. Open it to activate your account, then sign in."
        ),
        el("a", { class: "btn btn-dark btn-block", style: "margin-top:16px", href: "/login.html" }, "Go to sign in")
      );
    } catch (err) {
      toast(errorMessage(err), "error", 6000);
      busy(form, false);
    }
  });
}

/* -------------------------- Forgot password ------------------------------- */
async function forgot() {
  const form = qs("[data-forgot]");
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    busy(form, true, "Sending…");
    try {
      await api.post("/api/auth/forget-password", {
        email: form.email.value.trim(),
        redirectTo: `${window.location.origin}/reset-password.html`,
      });
      qs("[data-forgot]").replaceChildren(
        el(
          "div",
          { class: "alert alert-success" },
          "If an account exists for that email, a password reset link is on its way. Check your inbox and spam folder."
        ),
        el("a", { class: "btn btn-outline btn-block", style: "margin-top:16px", href: "/login.html" }, "Back to sign in")
      );
    } catch (err) {
      toast(errorMessage(err), "error", 6000);
      busy(form, false);
    }
  });
}

/* --------------------------- Reset password ------------------------------- */
async function reset() {
  const form = qs("[data-reset]");
  bindPasswordToggle(form);
  const token = param("token");
  if (!token) {
    form.replaceChildren(
      el("div", { class: "alert alert-danger", text: "This reset link is invalid or has expired." }),
      el("a", { class: "btn btn-dark btn-block", style: "margin-top:16px", href: "/forgot-password.html" }, "Request a new link")
    );
    return;
  }
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (form.password.value !== form.confirm.value) {
      toast("Passwords do not match", "error");
      return;
    }
    busy(form, true, "Updating…");
    try {
      await api.post("/api/auth/reset-password", { token, newPassword: form.password.value });
      toast("Password updated. Please sign in.", "success");
      setTimeout(() => go("/login.html", "/login.html"), 900);
    } catch (err) {
      toast(errorMessage(err), "error", 6000);
      busy(form, false);
    }
  });
}

/* --------------------------- Verify email --------------------------------- */
async function verify() {
  const mount = qs("[data-verify]");
  const token = param("token");
  const resendForm = qs("[data-resend]");

  if (resendForm) {
    resendForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      busy(resendForm, true, "Sending…");
      try {
        await api.post("/api/auth/send-verification-email", {
          email: resendForm.email.value.trim(),
          callbackURL: `${window.location.origin}/verify-email.html`,
        });
        toast("Verification email sent", "success");
      } catch (err) {
        toast(errorMessage(err), "error");
      } finally {
        busy(resendForm, false);
      }
    });
  }

  if (!token) {
    qs("[data-verify-result]")?.replaceChildren(
      el("p", { class: "muted", text: "Open the link from your email, or request a new verification email below." })
    );
    return;
  }

  try {
    await api.post("/api/auth/verify-email", { token });
    mount.querySelector("[data-verify-result]").replaceChildren(
      el(
        "div",
        { class: "empty", style: "padding:8px 0" },
        el("div", { class: "empty-icon", style: "color:var(--success)" }, icon("check")),
        el("h3", { text: "Email verified" }),
        el("p", { text: "Your account is active. You can now sign in and check out." }),
        el("a", { class: "btn btn-dark", href: "/login.html" }, "Sign in")
      )
    );
    resendForm?.remove();
  } catch (err) {
    mount.querySelector("[data-verify-result]").replaceChildren(
      el("div", { class: "alert alert-danger", text: errorMessage(err) }),
      el("p", { class: "muted", style: "margin-top:12px", text: "Verification links expire after 24 hours. Request a fresh one below." })
    );
  }
}

function main() {
  settingsLater();
  if (cachedSettings()?.general?.storeName) {
    document.title = document.title.replace("Kin8ix E-Commerce", cachedSettings().general.storeName);
  }
  switch (page) {
    case "login":
      setMeta({ title: "Sign in — Kin8ix E-Commerce" });
      login();
      break;
    case "register":
      setMeta({ title: "Create account — Kin8ix E-Commerce" });
      register();
      break;
    case "forgot":
      setMeta({ title: "Reset password — Kin8ix E-Commerce" });
      forgot();
      break;
    case "reset":
      setMeta({ title: "Choose a new password — Kin8ix E-Commerce" });
      reset();
      break;
    case "verify":
      setMeta({ title: "Verify email — Kin8ix E-Commerce" });
      verify();
      break;
  }
}

main();

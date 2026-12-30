/* ==========================================================================
   Admin Login (prototype)
   --------------------------------------------------------------------------
   Real authentication (password hashing, verification, session tokens) is
   performed by the backend (Stage 3). This file wires the login UI and the
   session gate. `authenticateAdmin` is the integration point.
   ========================================================================== */

const ADMIN_SESSION_KEY = "adminSession";
const ADMIN_DEV_MODE_KEY = "adminDevMode";

/* Integration point for real backend authentication. */
async function authenticateAdmin(credentials) {
    // TODO(Stage 3): POST credentials to the backend auth endpoint, e.g.:
    //   const response = await fetch(STORE.authApiUrl, {
    //       method: "POST",
    //       headers: { "Content-Type": "application/json" },
    //       body: JSON.stringify({ username: credentials.username, password: credentials.password })
    //   });
    //   const result = await response.json();
    //   return { ok: !!result.ok, reason: result.reason };
    //
    // Prototype mode: backend is not connected, so real auth cannot run.
    return { ok: false, reason: "backend-not-connected" };
}

function startAdminSession(devMode) {
    try {
        sessionStorage.setItem(ADMIN_SESSION_KEY, "true");
        if (devMode) {
            sessionStorage.setItem(ADMIN_DEV_MODE_KEY, "true");
        } else {
            sessionStorage.removeItem(ADMIN_DEV_MODE_KEY);
        }
    } catch (error) {
        // ignore
    }
}

function endAdminSession() {
    try {
        sessionStorage.removeItem(ADMIN_SESSION_KEY);
        sessionStorage.removeItem(ADMIN_DEV_MODE_KEY);
    } catch (error) {
        // ignore
    }
}

function isAdminSessionActive() {
    try {
        return sessionStorage.getItem(ADMIN_SESSION_KEY) === "true";
    } catch (error) {
        return false;
    }
}

function isAdminDevMode() {
    try {
        return sessionStorage.getItem(ADMIN_DEV_MODE_KEY) === "true";
    } catch (error) {
        return false;
    }
}

/* ---- Login page wiring (only runs on login.html) ---- */
(function setupLoginPage() {
    const form = document.getElementById("loginForm");
    const usernameInput = document.getElementById("loginUsername");
    const passwordInput = document.getElementById("loginPassword");
    const toggleBtn = document.getElementById("togglePassword");
    const errorEl = document.getElementById("loginError");
    const loginButton = document.getElementById("loginButton");
    const devEntryBtn = document.getElementById("devEntryBtn");

    if (!form) return; // not on the login page

    // If already logged in, skip the login page.
    if (isAdminSessionActive()) {
        window.location.replace("admin.html");
        return;
    }

    function showError(message) {
        if (errorEl) errorEl.textContent = message || "";
    }

    function clearError() {
        if (errorEl) errorEl.textContent = "";
    }

    if (toggleBtn && passwordInput) {
        toggleBtn.addEventListener("click", function () {
            const isHidden = passwordInput.type === "password";
            passwordInput.type = isHidden ? "text" : "password";
            toggleBtn.textContent = isHidden ? "Hide" : "Show";
            toggleBtn.setAttribute("aria-label", isHidden ? "Hide password" : "Show password");
        });
    }

    form.addEventListener("submit", async function (event) {
        event.preventDefault();
        clearError();

        const username = (usernameInput ? usernameInput.value : "").trim();
        const password = passwordInput ? passwordInput.value : "";

        if (!username || !password) {
            showError("Invalid email/username or password.");
            return;
        }

        if (loginButton) {
            loginButton.disabled = true;
            loginButton.textContent = "Logging in...";
        }

        try {
            const result = await authenticateAdmin({ username: username, password: password });

            if (result && result.ok) {
                startAdminSession(false);
                window.location.replace("admin.html");
                return;
            }

            // Backend not connected yet (prototype): offer dev entry instead of
            // pretending authentication succeeded.
            if (result && result.reason === "backend-not-connected") {
                showError("Authentication service is not connected yet (prototype mode). Use 'Enter admin (prototype mode)' below.");
            } else {
                showError("Invalid email/username or password.");
            }
        } catch (error) {
            showError("Invalid email/username or password.");
        } finally {
            if (loginButton) {
                loginButton.disabled = false;
                loginButton.textContent = "Login";
            }
        }
    });

    if (devEntryBtn) {
        devEntryBtn.addEventListener("click", function () {
            startAdminSession(true);
            window.location.replace("admin.html");
        });
    }
})();

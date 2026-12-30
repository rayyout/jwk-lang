/* ==========================================================================
   Email Templates Editor (shared)
   --------------------------------------------------------------------------
   Injects the email-template editor modal into whichever admin page loads
   this file (admin.html or orders.html) and binds the "Email Templates"
   sidebar link. Works independently of orders.js so it is available on the
   main admin page too.

   Data source: email-templates.js (getEmailTemplates / saveEmailTemplates /
   resetEmailTemplates), which must be loaded before this file.
   ========================================================================== */

(function () {
    "use strict";

    const MODAL_HTML =
        '<div class="modal email-template-modal" id="emailTemplateModal">' +
            '<div class="modal-content email-template-modal-content">' +
                '<div class="modal-header">' +
                    '<h2>Email Templates</h2>' +
                    '<button type="button" id="closeEmailTemplateModalBtn" class="close-form-btn" aria-label="Close">&times;</button>' +
                '</div>' +

                '<p class="field-help">' +
                    'These templates are used when you approve or decline an order. The customer email is ' +
                    'prepared and queued for delivery; actual sending is completed by the backend (Stage 3). ' +
                    'Edit the message below and click <strong>Save Changes</strong>. Use the placeholder tokens ' +
                    'to insert order data automatically.' +
                '</p>' +

                '<div class="email-template-tabs">' +
                    '<button type="button" class="email-template-tab active" data-email-tab="approved">Approved Order Email</button>' +
                    '<button type="button" class="email-template-tab" data-email-tab="declined">Declined Order Email</button>' +
                '</div>' +

                '<div class="email-template-tab-panel" data-email-panel="approved">' +
                    '<label for="approvedSubject">Subject</label>' +
                    '<textarea id="approvedSubject" class="email-template-input" rows="2"></textarea>' +

                    '<div class="email-template-protected">' +
                        '<strong>Formatted message (HTML) — protected.</strong>' +
                        ' This part is managed automatically to keep the email looking correct and to stop accidental edits. You don’t need to edit it.' +
                    '</div>' +
                    '<div id="approvedHtmlHost" hidden>' +
                        '<label for="approvedHtml">HTML Body</label>' +
                        '<textarea id="approvedHtml" class="email-template-input email-template-code" rows="14"></textarea>' +
                    '</div>' +

                    '<label for="approvedText">Message (plain text)</label>' +
                    '<textarea id="approvedText" class="email-template-input email-template-code" rows="8"></textarea>' +

                    '<div class="email-template-insert">' +
                        '<span class="email-template-insert-label">Insert:</span>' +
                        '<button type="button" class="email-chip" data-insert="{{storeName}}">{{storeName}}</button>' +
                        '<button type="button" class="email-chip" data-insert="{{customerName}}">{{customerName}}</button>' +
                        '<button type="button" class="email-chip" data-insert="{{customerEmail}}">{{customerEmail}}</button>' +
                        '<button type="button" class="email-chip" data-insert="{{customerPhone}}">{{customerPhone}}</button>' +
                        '<button type="button" class="email-chip" data-insert="{{address}}">{{address}}</button>' +
                        '<button type="button" class="email-chip" data-insert="{{orc}}">{{orc}}</button>' +
                        '<button type="button" class="email-chip" data-insert="{{products}}">{{products}}</button>' +
                        '<button type="button" class="email-chip" data-insert="{{amount}}">{{amount}}</button>' +
                        '<button type="button" class="email-chip" data-insert="{{reason}}">{{reason}}</button>' +
                        '<button type="button" class="email-chip" data-insert="{{decisionLabel}}">{{decisionLabel}}</button>' +
                    '</div>' +
                '</div>' +

                '<div class="email-template-tab-panel" data-email-panel="declined" hidden>' +
                    '<label for="declinedSubject">Subject</label>' +
                    '<textarea id="declinedSubject" class="email-template-input" rows="2"></textarea>' +

                    '<div class="email-template-protected">' +
                        '<strong>Formatted message (HTML) — protected.</strong>' +
                        ' This part is managed automatically to keep the email looking correct and to stop accidental edits. You don’t need to edit it.' +
                    '</div>' +
                    '<div id="declinedHtmlHost" hidden>' +
                        '<label for="declinedHtml">HTML Body</label>' +
                        '<textarea id="declinedHtml" class="email-template-input email-template-code" rows="14"></textarea>' +
                    '</div>' +

                    '<label for="declinedText">Message (plain text)</label>' +
                    '<textarea id="declinedText" class="email-template-input email-template-code" rows="8"></textarea>' +

                    '<div class="email-template-insert">' +
                        '<span class="email-template-insert-label">Insert:</span>' +
                        '<button type="button" class="email-chip" data-insert="{{storeName}}">{{storeName}}</button>' +
                        '<button type="button" class="email-chip" data-insert="{{customerName}}">{{customerName}}</button>' +
                        '<button type="button" class="email-chip" data-insert="{{customerEmail}}">{{customerEmail}}</button>' +
                        '<button type="button" class="email-chip" data-insert="{{customerPhone}}">{{customerPhone}}</button>' +
                        '<button type="button" class="email-chip" data-insert="{{address}}">{{address}}</button>' +
                        '<button type="button" class="email-chip" data-insert="{{orc}}">{{orc}}</button>' +
                        '<button type="button" class="email-chip" data-insert="{{products}}">{{products}}</button>' +
                        '<button type="button" class="email-chip" data-insert="{{amount}}">{{amount}}</button>' +
                        '<button type="button" class="email-chip" data-insert="{{reason}}">{{reason}}</button>' +
                        '<button type="button" class="email-chip" data-insert="{{decisionLabel}}">{{decisionLabel}}</button>' +
                    '</div>' +
                '</div>' +

                '<p id="emailTemplateStatus" class="email-template-status"></p>' +

                '<div class="email-template-actions">' +
                    '<button type="button" id="saveEmailTemplateBtn" class="primary-button">Save Changes</button>' +
                    '<button type="button" id="resetEmailTemplateBtn" class="secondary-button">Reset to Default</button>' +
                    '<button type="button" id="cancelEmailTemplateBtn" class="secondary-button">Cancel</button>' +
                '</div>' +
            '</div>' +
        '</div>';

    function ensureModal() {
        if (document.getElementById("emailTemplateModal")) return;
        document.body.insertAdjacentHTML("beforeend", MODAL_HTML);
    }

    function setStatus(message, type) {
        const el = document.getElementById("emailTemplateStatus");
        if (!el) return;
        el.textContent = message || "";
        el.className = "email-template-status" + (type ? " " + type : "");
    }

    function fillEditor() {
        const templates = getEmailTemplates();
        const set = function (id, value) {
            const el = document.getElementById(id);
            if (el) el.value = value == null ? "" : value;
        };

        set("approvedSubject", templates.approved.subject);
        set("approvedHtml", templates.approved.html);
        set("approvedText", templates.approved.text);

        set("declinedSubject", templates.declined.subject);
        set("declinedHtml", templates.declined.html);
        set("declinedText", templates.declined.text);

        setStatus("");
    }

    function collectForm() {
        const get = function (id) {
            const el = document.getElementById(id);
            return el ? el.value : "";
        };
        return {
            approved: {
                subject: get("approvedSubject"),
                html: get("approvedHtml"),
                text: get("approvedText")
            },
            declined: {
                subject: get("declinedSubject"),
                html: get("declinedHtml"),
                text: get("declinedText")
            }
        };
    }

    function activateTab(tabName) {
        const tabs = document.querySelectorAll(".email-template-tab");
        tabs.forEach(function (button) {
            button.classList.toggle(
                "active",
                button.getAttribute("data-email-tab") === tabName
            );
        });

        const panels = document.querySelectorAll(".email-template-tab-panel");
        panels.forEach(function (panel) {
            panel.hidden = panel.getAttribute("data-email-panel") !== tabName;
        });
    }

    function openModal() {
        ensureModal();
        const modal = document.getElementById("emailTemplateModal");
        if (!modal) return;
        fillEditor();
        activateTab("approved");
        modal.classList.add("open");
    }

    function closeModal() {
        const modal = document.getElementById("emailTemplateModal");
        if (modal) modal.classList.remove("open");
    }

    function saveFromEditor() {
        const templates = collectForm();

        if (!templates.approved.subject.trim() || !templates.declined.subject.trim()) {
            setStatus("Subject is required for both email types.", "error");
            return;
        }

        if (saveEmailTemplates(templates)) {
            setStatus("Email templates saved successfully.", "success");
            console.info("[email] Templates updated; approve/decline actions will use them.");
        } else {
            setStatus("Unable to save email templates.", "error");
        }
    }

    function resetFromEditor() {
        resetEmailTemplates();
        fillEditor();
        setStatus("Email templates reset to default.", "success");
    }

    function insertPlaceholder(chip) {
        const panel = chip.closest(".email-template-tab-panel");
        if (!panel) return;

        const panelName = panel.getAttribute("data-email-panel");
        const textareaId = panelName === "declined" ? "declinedText" : "approvedText";
        const textarea = document.getElementById(textareaId);
        if (!textarea) return;

        const token = chip.getAttribute("data-insert") || "";

        const start = typeof textarea.selectionStart === "number" ? textarea.selectionStart : textarea.value.length;
        const end = typeof textarea.selectionEnd === "number" ? textarea.selectionEnd : start;
        const value = textarea.value;

        textarea.value = value.slice(0, start) + token + value.slice(end);

        const newPos = start + token.length;
        textarea.focus();
        textarea.selectionStart = newPos;
        textarea.selectionEnd = newPos;

        setStatus("");
    }

    function setup() {
        ensureModal();

        const openTriggers = document.querySelectorAll("[data-email-template-open]");
        openTriggers.forEach(function (trigger) {
            trigger.addEventListener("click", function (event) {
                event.preventDefault();
                openModal();
            });
        });

        const modal = document.getElementById("emailTemplateModal");

        if (modal) {
            modal.addEventListener("click", function (event) {
                const chip = event.target && event.target.closest
                    ? event.target.closest(".email-chip")
                    : null;

                if (chip) {
                    insertPlaceholder(chip);
                    return;
                }

                if (event.target === modal) closeModal();
            });
        }

        const closeBtn = document.getElementById("closeEmailTemplateModalBtn");
        const cancelBtn = document.getElementById("cancelEmailTemplateBtn");
        const saveBtn = document.getElementById("saveEmailTemplateBtn");
        const resetBtn = document.getElementById("resetEmailTemplateBtn");

        if (closeBtn) closeBtn.addEventListener("click", closeModal);
        if (cancelBtn) cancelBtn.addEventListener("click", closeModal);
        if (saveBtn) saveBtn.addEventListener("click", saveFromEditor);
        if (resetBtn) resetBtn.addEventListener("click", resetFromEditor);

        const tabs = document.querySelectorAll(".email-template-tab");
        tabs.forEach(function (button) {
            button.addEventListener("click", function () {
                activateTab(button.getAttribute("data-email-tab"));
            });
        });
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", setup);
    } else {
        setup();
    }
})();

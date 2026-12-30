/* ==========================================================================
   Email Templates + Notification Triggers (Backend-Ready)

   IMPORTANT
   ---------
   This module prepares REAL email content (HTML + plain text) and the
   trigger logic that detects approval/decline and prevents duplicate
   notifications.

   It does NOT pretend to send email. There is no fake "sent" behaviour in
   the browser. Instead, each prepared email is QUEUED to the localStorage
   key "storePendingEmails" with a status of "queued", and a console warning
   is logged. Actual delivery happens in Stage 3, when the Cloudflare Worker
   / email provider consumes this queue (or when `deliverOrderEmail` is wired
   to the backend endpoint).

   No customer will receive an email until Stage 3 is implemented.
   ========================================================================== */

const PENDING_EMAILS_KEY = "storePendingEmails";

const OWNER_EMAIL_KEY = "storeOwnerEmail";

/* ------------------------------------------------------------------ */
/* Store identity (read from the same localStorage keys the admin uses) */
/* ------------------------------------------------------------------ */

function getEmailStoreName() {
    try {
        return localStorage.getItem("storeName") || "Arkeila Store";
    } catch (error) {
        return "Arkeila Store";
    }
}

function getEmailStoreOwnerEmail() {
    try {
        return localStorage.getItem(OWNER_EMAIL_KEY) || "";
    } catch (error) {
        return "";
    }
}

/* ------------------------------------------------------------------ */
/* Order field helpers                                                */
/* ------------------------------------------------------------------ */

function getOrderOrc(order) {
    return (order && (order.orc || order.orderId)) || "N/A";
}

function getOrderProductsSummary(order) {
    const products = (order && order.products) || [];
    if (products.length === 0) return "No product information";

    return products.map(function (product) {
        const qty = Number(product.quantity) || 1;
        const price = Number(product.price) || 0;
        return product.name + " x" + qty + " (₱" + price.toFixed(2) + ")";
    }).join(", ");
}

function getOrderTotal(order) {
    return "₱" + (Number(order && order.amount) || 0).toFixed(2);
}

function escapeEmailHTML(value) {
    return String(value == null ? "" : value)
        .replace(/[&<>"']/g, function (character) {
            const map = {
                "&": "&amp;",
                "<": "&lt;",
                ">": "&gt;",
                '"': "&quot;",
                "'": "&#39;"
            };
            return map[character];
        });
}

/* ------------------------------------------------------------------ */
/* Editable email templates (stored in localStorage)                   */
/* ------------------------------------------------------------------ */

const EMAIL_TEMPLATES_KEY = "storeEmailTemplates";

const EMAIL_TEMPLATE_PLACEHOLDERS = [
    "{{storeName}}",
    "{{customerName}}",
    "{{customerEmail}}",
    "{{customerPhone}}",
    "{{address}}",
    "{{orc}}",
    "{{products}}",
    "{{amount}}",
    "{{reason}}",
    "{{decisionLabel}}"
];

// Default templates use {{placeholders}} that get filled per order.
const DEFAULT_EMAIL_TEMPLATES = {
    approved: {
        subject: "Order Approved — {{orc}}",
        html:
            "<div style=\"font-family:Arial,Helvetica,sans-serif;color:#222;line-height:1.5;max-width:600px;margin:0 auto;\">" +
                "<h2 style=\"color:#1a7f37;margin:0 0 8px;\">Order Approved</h2>" +
                "<p>Hello {{customerName}},</p>" +
                "<p>Good news — your order has been approved and your payment has been verified.</p>" +
                "<table cellpadding=\"0\" cellspacing=\"0\" style=\"width:100%;border:1px solid #e6e8ee;border-radius:8px;margin:16px 0;\">" +
                    "<tr><td style=\"padding:10px 14px;border-bottom:1px solid #e6e8ee;font-weight:bold;width:160px;\">Store</td><td>{{storeName}}</td></tr>" +
                    "<tr><td style=\"padding:10px 14px;border-bottom:1px solid #e6e8ee;font-weight:bold;\">ORC</td><td>{{orc}}</td></tr>" +
                    "<tr><td style=\"padding:10px 14px;border-bottom:1px solid #e6e8ee;font-weight:bold;\">Product(s)</td><td>{{products}}</td></tr>" +
                    "<tr><td style=\"padding:10px 14px;border-bottom:1px solid #e6e8ee;font-weight:bold;\">Mobile</td><td>{{customerPhone}}</td></tr>" +
                    "<tr><td style=\"padding:10px 14px;border-bottom:1px solid #e6e8ee;font-weight:bold;\">Delivery Address</td><td>{{address}}</td></tr>" +
                    "<tr><td style=\"padding:10px 14px;font-weight:bold;\">Verified Amount</td><td>{{amount}}</td></tr>" +
                "</table>" +
                "<p><strong>Order approval confirmation:</strong> Your order {{orc}} is now marked PAID.</p>" +
                "<p><strong>Next steps:</strong> We will prepare your order for delivery. If you need to make any changes, please contact us promptly.</p>" +
            "</div>",
        text:
            "Order Approved\n" +
            "----------------\n" +
            "Hello {{customerName}},\n\n" +
            "Good news — your order has been approved and your payment has been verified.\n\n" +
            "Store: {{storeName}}\n" +
            "ORC: {{orc}}\n" +
            "Product(s): {{products}}\n" +
            "Mobile: {{customerPhone}}\n" +
            "Delivery Address: {{address}}\n" +
            "Verified Amount: {{amount}}\n\n" +
            "Order approval confirmation: Order {{orc}} is now marked PAID.\n" +
            "Next steps: We will prepare your order for delivery.\n"
    },
    declined: {
        subject: "Order Not Processed — {{orc}}",
        html:
            "<div style=\"font-family:Arial,Helvetica,sans-serif;color:#222;line-height:1.5;max-width:600px;margin:0 auto;\">" +
                "<h2 style=\"color:#c62828;margin:0 0 8px;\">Order Not Processed</h2>" +
                "<p>Hello {{customerName}},</p>" +
                "<p>Unfortunately, your order could not be processed. This means it was not approved and will not be fulfilled.</p>" +
                "<table cellpadding=\"0\" cellspacing=\"0\" style=\"width:100%;border:1px solid #e6e8ee;border-radius:8px;margin:16px 0;\">" +
                    "<tr><td style=\"padding:10px 14px;border-bottom:1px solid #e6e8ee;font-weight:bold;width:160px;\">Store</td><td>{{storeName}}</td></tr>" +
                    "<tr><td style=\"padding:10px 14px;border-bottom:1px solid #e6e8ee;font-weight:bold;\">ORC</td><td>{{orc}}</td></tr>" +
                    "<tr><td style=\"padding:10px 14px;border-bottom:1px solid #e6e8ee;font-weight:bold;\">Product(s)</td><td>{{products}}</td></tr>" +
                    "<tr><td style=\"padding:10px 14px;border-bottom:1px solid #e6e8ee;font-weight:bold;\">Mobile</td><td>{{customerPhone}}</td></tr>" +
                    "<tr><td style=\"padding:10px 14px;border-bottom:1px solid #e6e8ee;font-weight:bold;\">Delivery Address</td><td>{{address}}</td></tr>" +
                    "{{reasonRow}}" +
                "</table>" +
                "<p><strong>Notice:</strong> This order was not processed.</p>" +
                "{{reasonParagraph}}" +
            "</div>",
        text:
            "Order Not Processed\n" +
            "-------------------\n" +
            "Hello {{customerName}},\n\n" +
            "Unfortunately, your order could not be processed. This means it was not approved and will not be fulfilled.\n\n" +
            "Store: {{storeName}}\n" +
            "ORC: {{orc}}\n" +
            "Product(s): {{products}}\n" +
            "Mobile: {{customerPhone}}\n" +
            "Delivery Address: {{address}}\n" +
            "Notice: This order was not processed.\n" +
            "{{reasonLine}}\n"
    }
};

function getEmailTemplates() {
    const defaults = JSON.parse(JSON.stringify(DEFAULT_EMAIL_TEMPLATES));
    try {
        const saved = JSON.parse(
            localStorage.getItem(EMAIL_TEMPLATES_KEY) || "null"
        );
        if (saved && typeof saved === "object") {
            return {
                approved: (saved.approved && typeof saved.approved === "object")
                    ? Object.assign({}, defaults.approved, saved.approved)
                    : defaults.approved,
                declined: (saved.declined && typeof saved.declined === "object")
                    ? Object.assign({}, defaults.declined, saved.declined)
                    : defaults.declined
            };
        }
    } catch (error) {
        // fall through to defaults
    }
    return defaults;
}

function saveEmailTemplates(templates) {
    try {
        localStorage.setItem(EMAIL_TEMPLATES_KEY, JSON.stringify(templates));
        return true;
    } catch (error) {
        console.error("Unable to save email templates:", error);
        return false;
    }
}

function resetEmailTemplates() {
    try {
        localStorage.removeItem(EMAIL_TEMPLATES_KEY);
    } catch (error) {
        // ignore
    }
    return JSON.parse(JSON.stringify(DEFAULT_EMAIL_TEMPLATES));
}

function buildTemplateValues(order, decision, reason) {
    const isApproved = decision === "APPROVED";
    return {
        "{{storeName}}": getEmailStoreName(),
        "{{customerName}}": order ? order.name : "",
        "{{customerEmail}}": order ? (order.email || "") : "",
        "{{customerPhone}}": order ? (order.phone || "") : "",
        "{{address}}": order ? (order.address || "") : "",
        "{{orc}}": getOrderOrc(order),
        "{{products}}": order ? getOrderProductsSummary(order) : "",
        "{{amount}}": order ? getOrderTotal(order) : "",
        "{{reason}}": reason && String(reason).trim() ? String(reason).trim() : "",
        "{{decisionLabel}}": isApproved ? "Approved" : "Declined",
        // Convenience rows/snippets used by the declined template:
        "{{reasonRow}}": (reason && String(reason).trim())
            ? "<tr><td style=\"padding:10px 14px;font-weight:bold;\">Reason</td><td>" +
                escapeEmailHTML(String(reason).trim()) + "</td></tr>"
            : "",
        "{{reasonParagraph}}": (reason && String(reason).trim())
            ? "<p><strong>Reason for declining:</strong> " +
                escapeEmailHTML(String(reason).trim()) + "</p>"
            : "",
        "{{reasonLine}}": (reason && String(reason).trim())
            ? "Reason for declining: " + String(reason).trim() + "\n"
            : ""
    };
}

function renderEmailTemplate(template, values) {
    if (!template) return "";

    let output = String(template);

    EMAIL_TEMPLATE_PLACEHOLDERS.forEach(function (placeholder) {
        output = output.split(placeholder).join(values[placeholder] || "");
    });

    // Render the conditional snippets that the default templates reference.
    Object.keys(values).forEach(function (key) {
        output = output.split(key).join(values[key]);
    });

    return output;
}

/* ------------------------------------------------------------------ */
/* Template builders                                                  */
/* ------------------------------------------------------------------ */

function buildApprovedOrderEmail(order) {
    const templates = getEmailTemplates();
    const template = templates.approved || DEFAULT_EMAIL_TEMPLATES.approved;
    const values = buildTemplateValues(order, "APPROVED", "");

    return {
        subject: renderEmailTemplate(template.subject, values),
        html: renderEmailTemplate(template.html, values),
        text: renderEmailTemplate(template.text, values)
    };
}

function buildDeclinedOrderEmail(order, reason) {
    const templates = getEmailTemplates();
    const template = templates.declined || DEFAULT_EMAIL_TEMPLATES.declined;
    const values = buildTemplateValues(order, "DECLINED", reason);

    return {
        subject: renderEmailTemplate(template.subject, values),
        html: renderEmailTemplate(template.html, values),
        text: renderEmailTemplate(template.text, values)
    };
}

function buildOwnerOrderNotificationEmail(order, decision, reason) {
    const storeName = getEmailStoreName();
    const orc = getOrderOrc(order);
    const decisionLabel = decision === "APPROVED" ? "Approved" : "Declined";

    const subject = "Admin " + decisionLabel + " — Order " + orc;

    const html =
        "<div style=\"font-family:Arial,Helvetica,sans-serif;color:#222;line-height:1.5;max-width:600px;margin:0 auto;\">" +
            "<h2 style=\"margin:0 0 8px;\">Order " + decisionLabel + "</h2>" +
            "<p>Store: " + escapeEmailHTML(storeName) + "</p>" +
            "<p>Customer: " + escapeEmailHTML(order.name) + " (" + escapeEmailHTML(order.email || "no email") + ")</p>" +
            "<p>ORC: " + escapeEmailHTML(orc) + "</p>" +
            "<p>Product(s): " + escapeEmailHTML(getOrderProductsSummary(order)) + "</p>" +
            "<p>Amount: " + escapeEmailHTML(getOrderTotal(order)) + "</p>" +
            (reason && String(reason).trim()
                ? "<p>Reason: " + escapeEmailHTML(reason) + "</p>"
                : "") +
        "</div>";

    const text =
        "Order " + decisionLabel + "\n" +
        "Store: " + storeName + "\n" +
        "Customer: " + order.name + " (" + (order.email || "no email") + ")\n" +
        "ORC: " + orc + "\n" +
        "Product(s): " + getOrderProductsSummary(order) + "\n" +
        "Amount: " + getOrderTotal(order) + "\n" +
        (reason && String(reason).trim() ? "Reason: " + String(reason).trim() + "\n" : "") +
        "\n";

    return { subject: subject, html: html, text: text };
}

/* ------------------------------------------------------------------ */
/* Pending email queue (replaces fake sending)                         */
/* ------------------------------------------------------------------ */

function getPendingEmails() {
    try {
        const saved = JSON.parse(
            localStorage.getItem(PENDING_EMAILS_KEY) || "[]"
        );
        return Array.isArray(saved) ? saved : [];
    } catch (error) {
        return [];
    }
}

function savePendingEmails(emails) {
    try {
        localStorage.setItem(PENDING_EMAILS_KEY, JSON.stringify(emails));
        return true;
    } catch (error) {
        console.error("Unable to queue email:", error);
        return false;
    }
}

function hasNotificationForOrder(order, decision) {
    const key = decision === "APPROVED" ? "APPROVED" : "DECLINED";
    const orc = getOrderOrc(order);

    return getPendingEmails().some(function (email) {
        return email.orderOrc === orc && email.decision === key;
    });
}

function hasNotificationBeenSent(order, decision) {
    try {
        const state = JSON.parse(
            localStorage.getItem("storeNotificationState") || "{}"
        );
        const orc = getOrderOrc(order);
        const entry = state[orc];
        const key = decision === "APPROVED" ? "APPROVED" : "DECLINED";
        return !!(entry && entry[key]);
    } catch (error) {
        return false;
    }
}

function markNotificationSent(order, decision) {
    try {
        const state = JSON.parse(
            localStorage.getItem("storeNotificationState") || "{}"
        );
        const orc = getOrderOrc(order);
        const key = decision === "APPROVED" ? "APPROVED" : "DECLINED";
        state[orc] = state[orc] || {};
        state[orc][key] = true;
        localStorage.setItem("storeNotificationState", JSON.stringify(state));
    } catch (error) {
        console.error("Unable to record notification state:", error);
    }
}

/* ------------------------------------------------------------------ */
/* Prepare + queue notification (NO fake sending)                      */
/* ------------------------------------------------------------------ */

/**
 * Builds the customer/owner emails for a decision and queues them.
 * This does NOT send email. Actual delivery happens in Stage 3 via the
 * Cloudflare Worker / email provider consuming `storePendingEmails`.
 *
 * Returns true if an email was prepared and queued.
 */
function prepareAndQueueOrderEmail(order, decision, reason) {
    if (!order || !order.internalId) return false;

    // Duplicate prevention: skip if already queued/sent for this decision.
    if (hasNotificationBeenSent(order, decision)) return false;
    if (hasNotificationForOrder(order, decision)) return false;

    const customerEmail = decision === "APPROVED"
        ? buildApprovedOrderEmail(order)
        : buildDeclinedOrderEmail(order, reason);

    const emails = [{
        type: "customer",
        decision: decision,
        orderOrc: getOrderOrc(order),
        orderId: order.internalId,
        recipient: order.email || "",
        subject: customerEmail.subject,
        html: customerEmail.html,
        text: customerEmail.text,
        status: "queued",
        createdAt: new Date().toISOString()
    }];

    // Optional owner notification, only if an owner email is configured.
    const ownerEmail = getEmailStoreOwnerEmail();
    if (ownerEmail) {
        const ownerContent = buildOwnerOrderNotificationEmail(
            order, decision, reason
        );
        emails.push({
            type: "owner",
            decision: decision,
            orderOrc: getOrderOrc(order),
            orderId: order.internalId,
            recipient: ownerEmail,
            subject: ownerContent.subject,
            html: ownerContent.html,
            text: ownerContent.text,
            status: "queued",
            createdAt: new Date().toISOString()
        });
    }

    const pending = getPendingEmails();
    pending.push.apply(pending, emails);
    savePendingEmails(pending);

    markNotificationSent(order, decision);

    console.info(
        "[email] Prepared and queued",
        decision,
        "email for ORC",
        getOrderOrc(order),
        "— delivery will occur in Stage 3 (backend integration)."
    );

    return true;
}

/**
 * Stage 3 integration point.
 *
 * Replace this with a real backend call (e.g. fetch to the Cloudflare Worker
 * endpoint that sends the email). Until then it stays a no-op so we never
 * fake delivery.
 */
async function deliverOrderEmail(pendingEmail) {
    // TODO(Stage 3): call the backend/email provider here, e.g.:
    //   const response = await fetch(STORE.emailApiUrl, {
    //       method: "POST",
    //       headers: { "Content-Type": "application/json" },
    //       body: JSON.stringify({ to: pendingEmail.recipient, subject: pendingEmail.subject, html: pendingEmail.html })
    //   });
    // Only mark as sent after the backend confirms delivery.

    console.warn(
        "[email] Not sent (Stage 3 pending):",
        pendingEmail && pendingEmail.recipient,
        pendingEmail && pendingEmail.subject
    );

    return { sent: false, reason: "backend-not-connected" };
}

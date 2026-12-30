
/* &&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&
   CUSTOMER ORDER MANAGEMENT
   &&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&& */

const ORDERS_STORAGE_KEY = "storeOrders";
const ADMIN_PRODUCTS_KEY = "storeAdminProducts";

/* ADMIN PRODUCT HELPERS */

function getAdminProducts() {
    try {
        const saved = JSON.parse(
            localStorage.getItem(ADMIN_PRODUCTS_KEY) || "[]"
        );
        return Array.isArray(saved) ? saved : [];
    } catch (error) {
        return [];
    }
}

function saveAdminProducts(products) {
    try {
        localStorage.setItem(
            ADMIN_PRODUCTS_KEY,
            JSON.stringify(products)
        );
        return true;
    } catch (error) {
        return false;
    }
}

function adjustProductStock(productId, delta) {
    const adminProducts = getAdminProducts();
    const index = adminProducts.findIndex(
        product => product.id === productId
    );

    if (index === -1) return false;

    const product = adminProducts[index];

    const newStock = Math.max(
        0, (Number(product.stock) || 0) + delta
    );

    product.stock = newStock;

    if (newStock <= 0) {
        product.stockStatus = "out";
    } else if (product.stockStatus === "out") {
        product.stockStatus = "available";
    }

    saveAdminProducts(adminProducts);
    return true;
}

function updateOrder(internalId, patch) {
    const orders = getCustomerOrders();
    const index = orders.findIndex(
        order => order.internalId === internalId
    );

    if (index === -1) return false;

    orders[index] = { ...orders[index], ...patch };

    localStorage.setItem(
        ORDERS_STORAGE_KEY,
        JSON.stringify(orders)
    );

    return true;
}

/* INDEXEDDB — PAYMENT SCREENSHOT DATABASE */

const DB_NAME = "ArkeilaStoreDB";
const DB_VERSION = 2;
const SCREENSHOT_STORE = "paymentScreenshots";
const PRODUCT_IMAGE_STORE = "productImages";

function openStoreDatabase() {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, DB_VERSION);

        request.onupgradeneeded = function(event) {
            const db = event.target.result;

            if (!db.objectStoreNames.contains(SCREENSHOT_STORE)) {
                db.createObjectStore(SCREENSHOT_STORE, {
                    keyPath: "internalId"
                });
            }

            if (!db.objectStoreNames.contains(PRODUCT_IMAGE_STORE)) {
                db.createObjectStore(PRODUCT_IMAGE_STORE, {
                    keyPath: "imageId"
                });
            }
        };

        request.onsuccess = function() {
            resolve(request.result);
        };

        request.onerror = function() {
            reject(request.error);
        };
    });
}

const ordersList = document.getElementById("ordersList");


/* HTML SECURITY HELPER */
function escapeOrderHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[char]);
}


/* LOAD CUSTOMER ORDERS */
function getCustomerOrders() {
    try {
        const savedOrders = JSON.parse(
            localStorage.getItem(ORDERS_STORAGE_KEY) || "[]"
        );

        return Array.isArray(savedOrders) ? savedOrders : [];

    } catch (error) {
        console.error("Unable to load customer orders:", error);
        return [];
    }
}


/* DISPLAY CUSTOMER ORDERS — COMPACT LAYOUT */

async function displayOrders() {
    const orders = getCustomerOrders();

    if (orders.length === 0) {
        ordersList.innerHTML = `
            <p class="empty-message">No customer orders yet.</p>
        `;
        return;
    }

    const orderCards = await Promise.all(orders.map(async order => {
        let screenshotHTML = `
            <p class="no-screenshot">No screenshot available.</p>
        `;

        try {
            const screenshot = await getPaymentScreenshot(order.internalId);

            if (screenshot && screenshot.file) {
                const imageURL = URL.createObjectURL(screenshot.file);

                screenshotHTML = `
                    <img
                        src="${imageURL}"
                        class="payment-screenshot-preview"
                        alt="Payment screenshot"
                        data-full-image="${imageURL}"
                    >
                    <p class="screenshot-hint">Click to enlarge</p>
                `;
            }
        } catch (error) {
            console.error("Unable to load payment screenshot:", error);
        }

        const products = order.products || [];

        const productNames = products.map(product =>
            escapeOrderHTML(product.name)
        ).join(", ") || "No product information";

        const productsHTML = products.map(product => `
            <p>
                ${escapeOrderHTML(product.name)}
                <span>₱${(Number(product.price) || 0).toFixed(2)}</span>
            </p>
        `).join("");

        const status = order.paymentStatus || "Awaiting Verification";
        const isFinalStatus = status === "PAID" || status === "DECLINED";

        return `
            <div class="order-card">

                <!-- COMPACT ORDER SUMMARY -->

                <div class="compact-order-top">

                    <input
                        type="checkbox"
                        class="order-checkbox"
                        value="${escapeOrderHTML(order.internalId)}"
                        aria-label="Select this order"
                    >

                    <strong class="compact-orc">
                        ${escapeOrderHTML(order.orc || order.orderId)}
                    </strong>

                    <span class="order-status">
                        ${escapeOrderHTML(status)}
                    </span>

                    <strong class="compact-order-total">
                        ₱${(Number(order.amount) || 0).toFixed(2)}
                    </strong>

                </div>

                <div class="compact-order-middle">
                    <strong class="order-customer-name">
                        ${escapeOrderHTML(order.name)}
                    </strong>

                    <span>
                        ${escapeOrderHTML(order.paymentMethod)}
                    </span>

                    <span>
                        ${escapeOrderHTML(order.date)}
                    </span>

                    <span class="compact-delivery-address">
                        📍 ${escapeOrderHTML(order.address || "No address")}
                    </span>
                </div>

                <div class="compact-order-bottom">

                    <span class="compact-product-name">
                        ${productNames}
                    </span>

                    <button
                        type="button"
                        class="approve-order-btn"
                        data-order-id="${escapeOrderHTML(order.internalId)}"
                        ${isFinalStatus ? "disabled" : ""}
                    >
                        ${status === "PAID" ? "Approved" : "Approve"}
                    </button>

                    <button
                        type="button"
                        class="decline-order-btn"
                        data-order-id="${escapeOrderHTML(order.internalId)}"
                        ${isFinalStatus ? "disabled" : ""}
                    >
                        ${status === "DECLINED" ? "Declined" : "Decline / Cancel"}
                    </button>

                    <button
                        type="button"
                        class="delete-order-btn"
                        data-order-id="${escapeOrderHTML(order.internalId)}"
                    >
                        Delete
                    </button>

                    <details class="order-details">
                        <summary>Details</summary>

                        <div class="order-details-content">

                            <!-- CUSTOMER -->

                            <div class="order-detail-column">
                                <h4>Customer</h4>

                                <p><strong>Email:</strong> ${escapeOrderHTML(order.email)}</p>
                                <p><strong>Phone:</strong> ${escapeOrderHTML(order.phone)}</p>
                                <p><strong>Delivery Address:</strong> ${escapeOrderHTML(order.address)}</p>
                            </div>

                            <!-- ORDER -->

                            <div class="order-detail-column">
                                <h4>Order</h4>

                                ${productsHTML}

                                <p class="detail-total">
                                    Total:
                                    <strong>
                                        ₱${(Number(order.amount) || 0).toFixed(2)}
                                    </strong>
                                </p>
                            </div>

                            <!-- PAYMENT -->

                            <div class="order-detail-column">
                                <h4>Payment</h4>

                                ${screenshotHTML}
                            </div>

                        </div>
                    </details>

                </div>

            </div>
        `;
    }));

    ordersList.innerHTML = orderCards.join("");

    /* SCREENSHOT ENLARGEMENT */

    let imageModal = document.getElementById("screenshotModal");

    if (!imageModal) {
        imageModal = document.createElement("div");
        imageModal.id = "screenshotModal";

        imageModal.style.cssText = `
            display:none;
            position:fixed;
            z-index:9999;
            inset:0;
            background:rgba(0,0,0,0.85);
            justify-content:center;
            align-items:center;
            padding:20px;
        `;

        imageModal.innerHTML = `
            <span id="closeScreenshotModal"
                style="position:absolute;top:20px;right:30px;
                color:white;font-size:35px;cursor:pointer;">
                &times;
            </span>

            <img id="enlargedScreenshot"
                style="max-width:90%;max-height:85%;object-fit:contain;">
        `;

        document.body.appendChild(imageModal);

        imageModal.addEventListener("click", function(event) {
            if (
                event.target === imageModal ||
                event.target.id === "closeScreenshotModal"
            ) {
                imageModal.style.display = "none";
            }
        });
    }

    ordersList.querySelectorAll(".payment-screenshot-preview").forEach(image => {
        image.addEventListener("click", function() {
            document.getElementById("enlargedScreenshot").src =
                this.dataset.fullImage;

            imageModal.style.display = "flex";
        });
    });

    /* APPROVE BUTTONS */

    ordersList.querySelectorAll(".approve-order-btn").forEach(button => {
        button.addEventListener("click", function() {
            approveOrder(this.dataset.orderId);
        });
    });

    /* DECLINE BUTTONS */

    ordersList.querySelectorAll(".decline-order-btn").forEach(button => {
        button.addEventListener("click", function() {
            declineOrder(this.dataset.orderId);
        });
    });

    /* DELETE BUTTONS */

    ordersList.querySelectorAll(".delete-order-btn").forEach(button => {
        button.addEventListener("click", function() {
            deleteSingleOrder(this.dataset.orderId);
        });
    });
}

/* SAVE ORDER STATUS */

function saveOrderStatus(internalId, newStatus) {

    const orders = getCustomerOrders();

    const orderIndex = orders.findIndex(
        order => order.internalId === internalId
    );

    if (orderIndex === -1) return false;

    orders[orderIndex].paymentStatus = newStatus;

    localStorage.setItem(
        ORDERS_STORAGE_KEY,
        JSON.stringify(orders)
    );

    return true;
}


/* &&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&
   DAILY SALES COUNTER
   &&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&& */

const DAILY_SALES_KEY = "storeDailySales";
const DAILY_SALES_HISTORY_KEY = "storeDailySalesHistory";

function getTodayKey() {
    const date = new Date();
    return (
        date.getFullYear() + "-" +
        String(date.getMonth() + 1).padStart(2, "0") + "-" +
        String(date.getDate()).padStart(2, "0")
    );
}

function getDailySales() {
    let data = null;

    try {
        data = JSON.parse(
            localStorage.getItem(DAILY_SALES_KEY) || "null"
        );
    } catch (error) {
        data = null;
    }

    const today = getTodayKey();

    if (!data || data.date !== today) {

        if (data && data.date) {
            let history = [];

            try {
                history = JSON.parse(
                    localStorage.getItem(DAILY_SALES_HISTORY_KEY) || "[]"
                );
            } catch (error) {
                history = [];
            }

            history.unshift({
                date: data.date,
                count: Number(data.count) || 0
            });

            if (history.length > 365) {
                history.length = 365;
            }

            try {
                localStorage.setItem(
                    DAILY_SALES_HISTORY_KEY,
                    JSON.stringify(history)
                );
            } catch (error) {
                // ignore
            }
        }

        data = {
            date: today,
            count: 0,
            approvedIds: []
        };

        try {
            localStorage.setItem(
                DAILY_SALES_KEY,
                JSON.stringify(data)
            );
        } catch (error) {
            // ignore
        }
    }

    if (!Array.isArray(data.approvedIds)) {
        data.approvedIds = [];
    }

    return data;
}

function saveDailySales(data) {
    try {
        localStorage.setItem(
            DAILY_SALES_KEY,
            JSON.stringify(data)
        );
    } catch (error) {
        // ignore
    }
}

function recordApprovedSale(order) {
    if (!order || !order.internalId) return;

    const data = getDailySales();

    if (data.approvedIds.includes(order.internalId)) {
        return;
    }

    data.count += 1;
    data.approvedIds.push(order.internalId);

    saveDailySales(data);
}

const PRODUCT_SALES_KEY = "storeProductSales";

function getProductSales() {
    try {
        const saved = JSON.parse(
            localStorage.getItem(PRODUCT_SALES_KEY) || "{}"
        );
        return (saved && typeof saved === "object") ? saved : {};
    } catch (error) {
        return {};
    }
}

function saveProductSales(data) {
    try {
        localStorage.setItem(
            PRODUCT_SALES_KEY,
            JSON.stringify(data)
        );
    } catch (error) {
        // ignore
    }
}

function recordProductSale(productId, quantity) {
    if (!productId) return;

    const data = getProductSales();
    const current = Number(data[productId]) || 0;
    data[productId] = current + (Number(quantity) || 1);

    saveProductSales(data);
}

/* APPROVE ORDER */

function approveOrder(internalId) {

    const confirmed = confirm(
        "Have you manually verified the customer's payment? Approve this order?"
    );

    if (!confirmed) return;

    const order = getCustomerOrders().find(
        item => item.internalId === internalId
    );

    if (!order) return;

    // Legacy orders placed before stock reservation: decrement now
    if (!order.stockReserved) {
        (order.products || []).forEach(product => {
            adjustProductStock(
                product.id, -(Number(product.quantity) || 1)
            );
        });
    }

    if (saveOrderStatus(internalId, "PAID")) {
        updateOrder(internalId, { stockReserved: true });
        recordApprovedSale(order);
        updateDailySalesSummary();

        (order.products || []).forEach(product => {
            recordProductSale(
                product.id, Number(product.quantity) || 1
            );
        });

        // Prepare + queue the customer (and owner) approved email.
        // No fake sending; Stage 3 backend integration delivers it.
        prepareAndQueueOrderEmail(order, "APPROVED", "");

        alert("Order approved. Payment status is now PAID.");
        displayOrders();
    }
}

/* DECLINE / CANCEL ORDER */

function declineOrder(internalId) {

    const confirmed = confirm(
        "Are you sure you want to decline/cancel this order?"
    );

    if (!confirmed) return;

    const order = getCustomerOrders().find(
        item => item.internalId === internalId
    );

    if (order && order.stockReserved) {
        (order.products || []).forEach(product => {
            adjustProductStock(
                product.id, Number(product.quantity) || 1
            );
        });
    }

    const reason = prompt(
        "Reason for declining (optional — will be included in the customer email):"
    );

    if (saveOrderStatus(internalId, "DECLINED")) {
        updateOrder(internalId, {
            declineReason: reason ? String(reason).trim() : "",
            stockReserved: false
        });

        // Prepare + queue the customer (and owner) declined email.
        // No fake sending; Stage 3 backend integration delivers it.
        prepareAndQueueOrderEmail(order, "DECLINED", reason);

        alert("Order declined. Stock has been restored.");
        displayOrders();
    }
}

/* DELETE SINGLE ORDER */

async function deleteSingleOrder(internalId) {

    const confirmed = confirm(
        "Are you sure you want to permanently delete this order?"
    );

    if (!confirmed) return;

    const order = getCustomerOrders().find(
        item => item.internalId === internalId
    );

    try {
        await deletePaymentScreenshot(internalId);

        if (order && order.stockReserved && order.paymentStatus !== "PAID") {
            (order.products || []).forEach(product => {
                adjustProductStock(
                    product.id, Number(product.quantity) || 1
                );
            });
        }

        const orders = getCustomerOrders();

        const remainingOrders = orders.filter(
            order => order.internalId !== internalId
        );

        localStorage.setItem(
            ORDERS_STORAGE_KEY,
            JSON.stringify(remainingOrders)
        );

        alert("Order deleted successfully. Stock restored if applicable.");
        displayOrders();
    } catch (error) {
        console.error("Unable to delete order:", error);
        alert("Unable to delete the order. Please try again.");
    }
}

/* DELETE PAYMENT SCREENSHOT FROM INDEXEDDB */

async function deletePaymentScreenshot(internalId) {
    const db = await openStoreDatabase();

    return new Promise((resolve, reject) => {
        const transaction = db.transaction(SCREENSHOT_STORE, "readwrite");
        const store = transaction.objectStore(SCREENSHOT_STORE);

        store.delete(internalId);

        transaction.oncomplete = function() {
            db.close();
            resolve(true);
        };

        transaction.onerror = function() {
            db.close();
            reject(transaction.error);
        };
    });
}


/* SELECT ALL ORDERS */

const selectAllOrders = document.getElementById("selectAllOrders");

selectAllOrders.addEventListener("change", function() {
    document.querySelectorAll(".order-checkbox").forEach(checkbox => {
        checkbox.checked = this.checked;
    });
});


/* DELETE SELECTED ORDERS */

document.getElementById("deleteSelectedOrders").addEventListener("click", async function() {

    const selectedOrders = Array.from(
        document.querySelectorAll(".order-checkbox:checked")
    ).map(checkbox => checkbox.value);

    if (selectedOrders.length === 0) {
        alert("Please select at least one order.");
        return;
    }

    const confirmed = confirm(
        `Are you sure you want to permanently delete ${selectedOrders.length} selected order(s)?`
    );

    if (!confirmed) return;

    const orders = getCustomerOrders();

    try {
        for (const internalId of selectedOrders) {
            await deletePaymentScreenshot(internalId);

            const order = orders.find(
                item => item.internalId === internalId
            );

            if (order && order.stockReserved && order.paymentStatus !== "PAID") {
                (order.products || []).forEach(product => {
                    adjustProductStock(
                        product.id, Number(product.quantity) || 1
                    );
                });
            }
        }

        const remainingOrders = orders.filter(
            order => !selectedOrders.includes(order.internalId)
        );

        localStorage.setItem(
            ORDERS_STORAGE_KEY,
            JSON.stringify(remainingOrders)
        );

        selectAllOrders.checked = false;

        alert("Selected orders deleted successfully.");

        displayOrders();

    } catch (error) {
        console.error("Unable to delete selected orders:", error);
        alert("Unable to delete the selected orders. Please try again.");
    }
});

/* LOAD PAYMENT SCREENSHOT FROM INDEXEDDB */

async function getPaymentScreenshot(internalId) {
    const db = await openStoreDatabase();

    return new Promise((resolve, reject) => {
        const transaction = db.transaction(SCREENSHOT_STORE, "readonly");
        const store = transaction.objectStore(SCREENSHOT_STORE);
        const request = store.get(internalId);

        request.onsuccess = function() {
            db.close();
            resolve(request.result || null);
        };

        request.onerror = function() {
            db.close();
            reject(request.error);
        };
    });
}

function updateDailySalesSummary() {
    const el = document.getElementById("dailySalesSummary");
    if (!el) return;
    const data = getDailySales();
    el.textContent = "Today's Approved Sales: " + data.count + " orders";
}

/* ADMIN LOGOUT */
(function setupOrdersAuth() {
    const logoutLink = document.getElementById("logoutLink");
    if (logoutLink) {
        logoutLink.addEventListener("click", function (event) {
            event.preventDefault();
            try {
                sessionStorage.removeItem("adminSession");
                sessionStorage.removeItem("adminDevMode");
            } catch (e) {
                // ignore
            }
            window.location.replace("login.html");
        });
    }
})();

/* INITIALIZE ORDERS */
displayOrders();
updateDailySalesSummary();

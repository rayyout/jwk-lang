
/* &&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&
   PRODUCT MANAGEMENT
   &&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&& */

const STORAGE_KEY = "storeAdminProducts";

let products = JSON.parse(
    localStorage.getItem(STORAGE_KEY) || "[]"
);

let resolvedProducts = [];

function dedupeProductsById(list) {
    const seen = {};
    const result = [];
    for (const product of list) {
        if (seen[product.id]) continue;
        seen[product.id] = true;
        result.push(product);
    }
    return result;
}

let selectedImage = "";
let editingImage = "";

// MULTIPLE PRODUCT IMAGES
let selectedImages = [];
let editingImages = [];

// ADMIN PRODUCT IMAGE GALLERY
let adminGalleryIndexes = {};

/* &&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&
   PRODUCT IMAGE STORAGE (IndexedDB)
   &&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&& */

const ADMIN_DB_NAME = "ArkeilaStoreDB";
const ADMIN_DB_VERSION = 2;
const ADMIN_SCREENSHOT_STORE = "paymentScreenshots";
const ADMIN_IMAGE_STORE = "productImages";

function openAdminDatabase() {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open(ADMIN_DB_NAME, ADMIN_DB_VERSION);

        request.onupgradeneeded = function(event) {
            const db = event.target.result;

            if (!db.objectStoreNames.contains(ADMIN_SCREENSHOT_STORE)) {
                db.createObjectStore(ADMIN_SCREENSHOT_STORE, {
                    keyPath: "internalId"
                });
            }

            if (!db.objectStoreNames.contains(ADMIN_IMAGE_STORE)) {
                db.createObjectStore(ADMIN_IMAGE_STORE, {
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

function putAdminImageDataUrl(dataUrl) {
    return new Promise((resolve, reject) => {
        openAdminDatabase().then(db => {
            try {
                const transaction = db.transaction(ADMIN_IMAGE_STORE, "readwrite");
                const store = transaction.objectStore(ADMIN_IMAGE_STORE);
                const imageId = "img-" + Date.now() + "-" + Math.random().toString(36).slice(2, 8);

                store.put({
                    imageId: imageId,
                    dataUrl: dataUrl,
                    uploadedAt: new Date().toISOString()
                });

                transaction.oncomplete = function() {
                    db.close();
                    resolve(imageId);
                };
                transaction.onerror = function() {
                    db.close();
                    reject(transaction.error);
                };
            } catch (error) {
                db.close();
                reject(error);
            }
        }).catch(reject);
    });
}

function getAdminImageDataUrl(imageId) {
    return new Promise((resolve, reject) => {
        openAdminDatabase().then(db => {
            try {
                const transaction = db.transaction(ADMIN_IMAGE_STORE, "readonly");
                const store = transaction.objectStore(ADMIN_IMAGE_STORE);
                const request = store.get(imageId);

                request.onsuccess = function() {
                    db.close();
                    resolve(request.result ? request.result.dataUrl : null);
                };
                request.onerror = function() {
                    db.close();
                    reject(request.error);
                };
            } catch (error) {
                db.close();
                reject(error);
            }
        }).catch(reject);
    });
}

function isDataUrl(value) {
    return typeof value === "string" && value.indexOf("data:") === 0;
}

function migrateAdminProductImages() {
    return new Promise((resolve, reject) => {
        let products;

        try {
            products = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
        } catch (error) {
            products = [];
        }

        if (!Array.isArray(products)) {
            resolve(false);
            return;
        }

        const hasDataImages = products.some(function (product) {
            const imgs = (product.images && product.images.length)
                ? product.images
                : (product.image ? [product.image] : []);
            return imgs.some(isDataUrl);
        });

        const flag = "storeAdminImageMigrationDone";

        if (!hasDataImages || localStorage.getItem(flag) === "done") {
            resolve(true);
            return;
        }

        openAdminDatabase().then(db => {
            return new Promise((resolveMigrate, rejectMigrate) => {
                const transaction = db.transaction(ADMIN_IMAGE_STORE, "readwrite");
                const store = transaction.objectStore(ADMIN_IMAGE_STORE);
                let nextId = 0;

                products.forEach(function (product) {
                    const imgs = (product.images && product.images.length)
                        ? product.images
                        : (product.image ? [product.image] : []);
                    const ids = [];

                    imgs.forEach(function (img) {
                        if (isDataUrl(img)) {
                            const id = "img-" + Date.now() + "-" + (nextId++);
store.put({
                                imageId: id,
                                dataUrl: img,
                                uploadedAt: new Date().toISOString()
                            });
                            ids.push(id);
                        } else {
                            ids.push(img);
                        }
                    });

                    product.imageIds = ids;
                    delete product.images;
                    delete product.image;
                });

                transaction.oncomplete = function() {
                    try {
                        localStorage.setItem(STORAGE_KEY, JSON.stringify(products));
                        localStorage.setItem(flag, "done");
                    } catch (error) {
                        // ignore
                    }
                    db.close();
                    resolveMigrate(true);
                };
                transaction.onerror = function() {
                    db.close();
                    rejectMigrate(transaction.error);
                };
            });
        }).then(function () { resolve(true); }).catch(reject);
    });
}

async function resolveAdminProducts(products) {
    const resolved = [];

    for (const product of products) {
        let urls = [];

        if (product.images && product.images.length) {
            // legacy data-URL images already in memory
            urls = product.images.filter(isDataUrl);
        } else if (product.image && isDataUrl(product.image)) {
            urls = [product.image];
        } else {
            const ids = product.imageIds || [];
            for (const id of ids) {
                try {
                    const dataUrl = await getAdminImageDataUrl(id);
                    if (dataUrl) urls.push(dataUrl);
                } catch (error) {
                    // skip missing image
                }
            }
        }

        resolved.push({
            id: product.id,
            name: product.name,
            description: product.description,
            price: Number(product.price),
            stock: Number(product.stock) || 0,
            stockStatus: product.stockStatus || "available",
            visibility: product.visibility || "visible",
            imageIds: product.imageIds || [],
            images: urls,
            saleEnabled: product.saleEnabled || false,
            discountType: product.discountType || "percentage",
            discountValue: Number(product.discountValue) || 0
        });
    }

    return resolved;
}

/* PRODUCT FILTER */
function getProductFilterState() {
    const searchEl = document.getElementById("productFilterSearch");
    const statusEl = document.getElementById("productFilterStatus");
    return {
        query: (searchEl ? searchEl.value : "").trim().toLowerCase(),
        status: statusEl ? statusEl.value : "all"
    };
}

function matchesProductFilter(product, state) {
    if (state.status === "visible" && product.visibility !== "visible") return false;
    if (state.status === "hidden" && product.visibility !== "hidden") return false;
    if (state.status === "available" && (product.stockStatus === "out" || Number(product.stock) <= 0)) return false;
    if (state.status === "out" && !(product.stockStatus === "out" || Number(product.stock) <= 0)) return false;

    if (state.query) {
        const haystack = ((product.name || "") + " " + (product.description || "")).toLowerCase();
        if (!haystack.includes(state.query)) return false;
    }

    return true;
}

function applyProductFilter(sourceProducts) {
    const state = getProductFilterState();
    return sourceProducts.filter(product => matchesProductFilter(product, state));
}

/* DISPLAY PRODUCTS */
async function displayProducts() {
    updateDashboard();

    let sourceProducts = products;

    if (products.some(p => p.imageIds && p.imageIds.length && (!p.images || !p.images.length))) {
        try {
            sourceProducts = await resolveAdminProducts(products);
        } catch (error) {
            sourceProducts = products;
        }
    }

    resolvedProducts = sourceProducts;

    sourceProducts = applyProductFilter(sourceProducts);

    if (sourceProducts.length === 0) {
        const state = getProductFilterState();
        const hasFilter = state.query !== "" || state.status !== "all";
        productList.innerHTML =
            '<div class="empty-message">' +
                (hasFilter
                    ? "No products match the current filter."
                    : "No products added yet.") +
            '</div>';
        return;
    }

    productList.innerHTML = sourceProducts.map(product => {
        const productImages = product.images || (
            product.image ? [product.image] : []
        );

        const imageCount = productImages.length;

        const index = adminGalleryIndexes[product.id] || 0;

        const currentImage = productImages[index] || "";

        const image = imageCount > 0
            ? `
                <div class="admin-product-gallery">
                    <img
                        src="${escapeHTML(currentImage)}"
                        alt="${escapeHTML(product.name)}"
                    >

                    ${imageCount > 1 ? `
                        <button type="button"
                            class="admin-gallery-arrow left"
                            data-gallery-step="-1"
                            data-id="${escapeHTML(product.id)}">
                            &#10094;
                        </button>

                        <button type="button"
                            class="admin-gallery-arrow right"
                            data-gallery-step="1"
                            data-id="${escapeHTML(product.id)}">
                            &#10095;
                        </button>

                        <small class="admin-gallery-count">
                            ${index + 1} / ${imageCount}
                        </small>
                    ` : ""}
                </div>
            `
            : `<div class="empty-message admin-no-image">
                No product image
               </div>`;

        const visibility = product.visibility === "visible"
            ? "Visible"
            : "Hidden";

        const stockStatus = product.stockStatus === "out"
            ? "Out of Stock"
            : "Available";

        return `
            <div class="product-card">
                ${image}

                <h3>${escapeHTML(product.name)}</h3>

                <p class="product-description">${escapeHTML(product.description)}</p>

                ${product.saleEnabled ? `
                    <p class="product-price">
                        <del>₱${Number(product.price).toFixed(2)}</del>
                        <strong>₱${getSalePrice(product).toFixed(2)}</strong>
                    </p>
                    <small class="sale-label">ON SALE</small>
                ` : `
                    <p class="product-price">
                        ₱${Number(product.price).toFixed(2)}
                    </p>
                    <small class="sale-label">&nbsp;</small>
                `}

                <p>Stock: ${Number(product.stock)}</p>

                <p class="product-status">
                    Stock Status: ${escapeHTML(stockStatus)}
                </p>

                <p class="product-status ${
                    product.visibility === "hidden" ? "hidden-status" : ""
                }">
                    Store Visibility: ${visibility}
                </p>

                <div class="product-actions">
                    <button class="edit-btn"
                        data-action="edit"
                        data-id="${escapeHTML(product.id)}">
                        Edit
                    </button>

                    <button class="hide-btn"
                        data-action="toggle"
                        data-id="${escapeHTML(product.id)}">
                        ${product.visibility === "visible" ? "Hide" : "Show"}
                    </button>

                    <button class="delete-btn"
                        data-action="delete"
                        data-id="${escapeHTML(product.id)}">
                        Delete
                    </button>
                </div>
            </div>
        `;
    }).join("");
}

const form = document.getElementById("productForm");
const formCard = document.getElementById("productFormCard");
const productList = document.getElementById("productList");
const productFilterSearch = document.getElementById("productFilterSearch");
const productFilterStatus = document.getElementById("productFilterStatus");

// PRODUCT FILTER: re-render the list when the filter changes
if (productFilterSearch) {
    productFilterSearch.addEventListener("input", function () {
        displayProducts();
    });
}
if (productFilterStatus) {
    productFilterStatus.addEventListener("change", function () {
        displayProducts();
    });
}

const imageInput = document.getElementById("productImage");
const imagePreviewContainer =
    document.getElementById("imagePreviewContainer");

// DISCOUNT ELEMENTS
const saleEnabledInput =
    document.getElementById("productSaleEnabled");

const saleFields =
    document.getElementById("saleFields");

const discountTypeInput =
    document.getElementById("productDiscountType");

const discountValueInput =
    document.getElementById("productDiscountValue");

saleEnabledInput.addEventListener("change", () => {
    saleFields.hidden = !saleEnabledInput.checked;
});

/* DESCRIPTION CHARACTER LIMIT */
const productDescriptionInput = document.getElementById("productDescription");
const descriptionCount = document.getElementById("descriptionCount");
const MAX_DESCRIPTION_CHARS = 200;

function updateDescriptionCount() {
    if (!descriptionCount) return;
    descriptionCount.textContent =
        productDescriptionInput.value.length + " / " + MAX_DESCRIPTION_CHARS;
}

if (productDescriptionInput) {
    productDescriptionInput.addEventListener("input", function() {
        if (this.value.length > MAX_DESCRIPTION_CHARS) {
            this.value = this.value.slice(0, MAX_DESCRIPTION_CHARS);
        }
        updateDescriptionCount();
    });
    updateDescriptionCount();
}

/* SALE PRICE CALCULATOR */
function getSalePrice(product) {
    const originalPrice = Number(product.price) || 0;

    if (!product.saleEnabled) {
        return originalPrice;
    }

    const discountValue = Number(product.discountValue) || 0;

    const discount = product.discountType === "fixed"
        ? discountValue
        : originalPrice * (discountValue / 100);

    return Math.max(0, originalPrice - discount);
}

/* ESCAPE HTML */
function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[char]);
}

/* SAVE PRODUCTS */
function saveProducts() {
    try {
        const slim = products.map(item => {
            const copy = Object.assign({}, item);
            delete copy.images;
            delete copy.image;
            return copy;
        });
        localStorage.setItem(
            STORAGE_KEY,
            JSON.stringify(slim)
        );
        return true;
    } catch (error) {
        alert("Unable to save products. The browser storage may be full.");
        return false;
    }
}

/* UPDATE DASHBOARD */
function updateDashboard() {
    document.getElementById("totalProducts").textContent =
        products.length;

    document.getElementById("visibleProducts").textContent =
        products.filter(p => p.visibility === "visible").length;

    document.getElementById("hiddenProducts").textContent =
        products.filter(p => p.visibility === "hidden").length;

    updateDailySalesDisplay();
    updatePopularProductDisplay();
}

/* OPEN EMPTY FORM */
function openAddForm() {
    form.reset();

    document.getElementById("productId").value = "";
    document.getElementById("formTitle").textContent =
        "Add New Product";

    document.getElementById("productStock").value = 0;
    document.getElementById("productStatus").value = "available";
    document.getElementById("productVisibility").value = "visible";

    selectedImage = "";
    editingImage = "";

    selectedImages = [];
    editingImages = [];

    imageInput.value = "";
    imagePreviewContainer.innerHTML = "";

    saleFields.hidden = true;

    formCard.hidden = false;
    formCard.scrollIntoView({ behavior: "smooth" });
}

/* ADD PRODUCT BUTTON */
document.getElementById("addProductBtn")
    .addEventListener("click", openAddForm);

/* CLOSE PRODUCT FORM BUTTON */
const closeProductFormBtn =
    document.getElementById("closeProductFormBtn");

if (closeProductFormBtn) {
    closeProductFormBtn.addEventListener("click", () => {
        formCard.hidden = true;
        form.reset();
        selectedImages = [];
        editingImages = [];
        imagePreviewContainer.innerHTML = "";
        imageInput.value = "";
    });
}

/* MULTIPLE IMAGE UPLOAD */

imageInput.addEventListener("change", async () => {
    const files = Array.from(imageInput.files);

    if (files.length === 0) return;

    // Validate image files
    for (const file of files) {
        if (!file.type.startsWith("image/")) {
            alert("Please select valid image files.");
            imageInput.value = "";
            return;
        }

        if (file.size > 3 * 1024 * 1024) {
            alert(`"${file.name}" is larger than 3 MB.`);
            imageInput.value = "";
            return;
        }
    }

    // Convert images into data URLs
    const readImage = file => new Promise((resolve, reject) => {
        const reader = new FileReader();

        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(reader.error);

        reader.readAsDataURL(file);
    });

    try {
        const newImages = await Promise.all(
            files.map(readImage)
        );

        selectedImages = selectedImages.concat(newImages);

        imageInput.value = "";

        displayImagePreviews();

    } catch (error) {
        alert("Unable to load one or more images.");
        selectedImages = [];
    }
});


/* DISPLAY IMAGE PREVIEWS */

function displayImagePreviews() {
    imagePreviewContainer.innerHTML = "";

    const allImages = [
        ...editingImages.map((image, index) => ({
            image,
            type: "editing",
            index
        })),
        ...selectedImages.map((image, index) => ({
            image,
            type: "selected",
            index
        }))
    ];

    allImages.forEach(item => {
        const preview = document.createElement("div");
        preview.className = "image-preview-item";

        const img = document.createElement("img");
        img.src = item.image;
        img.alt = "Product image";

        const removeButton = document.createElement("button");
        removeButton.type = "button";
        removeButton.textContent = "Remove";
        removeButton.dataset.removeImage = item.index;
        removeButton.dataset.imageType = item.type;

        preview.appendChild(img);
        preview.appendChild(removeButton);

        imagePreviewContainer.appendChild(preview);
    });
}

/* REMOVE INDIVIDUAL IMAGE */

imagePreviewContainer.addEventListener("click", event => {
    const button = event.target.closest("[data-remove-image]");

    if (!button) return;

    const index = Number(button.dataset.removeImage);
    const imageType = button.dataset.imageType;

    if (imageType === "editing") {
        editingImages.splice(index, 1);
    } else {
        selectedImages.splice(index, 1);
    }

    displayImagePreviews();
});

/* SAVE OR UPDATE PRODUCT */
form.addEventListener("submit", async event => {
    event.preventDefault();

    const id = document.getElementById("productId").value;

    const existingProduct = products.find(
        product => product.id === id
    );

    const product = {
        id: id || (
            Date.now().toString(36) +
            Math.random().toString(36).slice(2, 8)
        ),

        name: document.getElementById("productName").value.trim(),

        description:
            document
                .getElementById("productDescription")
                .value
                .trim()
                .slice(0, MAX_DESCRIPTION_CHARS),

        price: Number(document.getElementById("productPrice").value),

        stock: Number(document.getElementById("productStock").value),

        stockStatus:
            Number(document.getElementById("productStock").value) <= 0
                ? "out"
                : (document.getElementById("productStatus").value === "out"
                    ? "available"
                    : document.getElementById("productStatus").value),

        visibility:
            document.getElementById("productVisibility").value,

            saleEnabled: saleEnabledInput.checked,
            discountType: discountTypeInput.value,
            discountValue: Number(discountValueInput.value) || 0,
    };

    if (!existingProduct) {
        product.createdAt = Date.now();
    }

    if (!product.name || !Number.isFinite(product.price) ||
        product.price < 0 || !Number.isInteger(product.stock) ||
        product.stock < 0) {
        alert("Please enter valid product information.");
        return;
    }

// VALIDATE DISCOUNT
if (product.saleEnabled) {

    if (product.discountValue <= 0) {
        alert("Please enter a discount greater than zero.");
        return;
    }

    if (
        product.discountType === "percentage" &&
        product.discountValue > 100
    ) {
        alert("Percentage discount cannot exceed 100%.");
        return;
    }

    if (
        product.discountType === "fixed" &&
        product.discountValue >= product.price
    ) {
        alert("Fixed discount must be less than the original price.");
        return;
    }
}


    const finalImageDataUrls = [...editingImages, ...selectedImages];

    let imageIds = [];
    try {
        for (const dataUrl of finalImageDataUrls) {
            if (isDataUrl(dataUrl)) {
                const id = await putAdminImageDataUrl(dataUrl);
                imageIds.push(id);
            } else {
                imageIds.push(dataUrl);
            }
        }
    } catch (error) {
        alert("Unable to save product images. Please try again.");
        return;
    }

    const slimProduct = Object.assign({}, product, {
        imageIds: imageIds
    });
    delete slimProduct.images;
    delete slimProduct.image;

    let resolvedProduct;
    try {
        const resolved = await resolveAdminProducts([slimProduct]);
        resolvedProduct = resolved.length > 0 ? resolved[0] : slimProduct;
    } catch (error) {
        resolvedProduct = slimProduct;
    }

    try {
        if (existingProduct) {
            products = products.map(item =>
                item.id === product.id ? resolvedProduct : item
            );
        } else {
            products.push(resolvedProduct);
        }
    } catch (error) {
        alert("Unable to save product. Please try again.");
        return;
    }

    if (!saveProducts()) return;

    formCard.hidden = true;
    form.reset();

    if (document.activeElement) {
        document.activeElement.blur();
    }

    selectedImages = [];
    editingImages = [];
    imagePreviewContainer.innerHTML = "";
    imageInput.value = "";

    displayProducts();

    window.scrollTo({ top: 0, behavior: "auto" });

    alert("Product saved successfully!");
});


/* PRODUCT BUTTON ACTIONS */
productList.addEventListener("click", event => {

    // ADMIN IMAGE GALLERY ARROWS
    const galleryButton = event.target.closest(
        "button[data-gallery-step]"
    );

    if (galleryButton) {
        const id = galleryButton.dataset.id;

        const product = resolvedProducts.find(item => item.id === id)
            || products.find(item => item.id === id);

        if (!product) return;

        const images = product.images || (
            product.image ? [product.image] : []
        );

        if (images.length < 2) return;

        const currentIndex = adminGalleryIndexes[id] || 0;
        const step = Number(galleryButton.dataset.galleryStep);

        adminGalleryIndexes[id] =
            (currentIndex + step + images.length) % images.length;

        displayProducts();
        return;
    }

    // EXISTING PRODUCT BUTTONS
    const button = event.target.closest("button[data-action]");

    if (!button) return;

    const id = button.dataset.id;
    const action = button.dataset.action;

    const product = resolvedProducts.find(item => item.id === id)
        || products.find(item => item.id === id);

    if (!product) return;

    /* EDIT */
    if (action === "edit") {
        document.getElementById("productId").value = product.id;
        document.getElementById("productName").value = product.name;
        document.getElementById("productDescription").value =
            String(product.description || "").slice(0, MAX_DESCRIPTION_CHARS);
        document.getElementById("productPrice").value = product.price;
        document.getElementById("productStock").value = product.stock;
        document.getElementById("productStatus").value =
            product.stockStatus;
        document.getElementById("productVisibility").value =
            product.visibility;

        // RESTORE DISCOUNT SETTINGS
        saleEnabledInput.checked = product.saleEnabled || false;
        discountTypeInput.value = product.discountType || "percentage";
        discountValueInput.value = product.discountValue ?? "";
        saleFields.hidden = !saleEnabledInput.checked;

        document.getElementById("formTitle").textContent =
            "Edit Product";

        selectedImage = "";
        editingImage = "";

        selectedImages = [];

        editingImages = product.images
            ? [...product.images]
            : product.image
                ? [product.image]
                : [];

        imageInput.value = "";

        displayImagePreviews();

        formCard.hidden = false;
        formCard.scrollIntoView({ behavior: "smooth" });
    }

    /* SHOW OR HIDE */
    if (action === "toggle") {
        product.visibility =
            product.visibility === "visible"
                ? "hidden"
                : "visible";

        if (!saveProducts()) return;

        displayProducts();
    }

    /* DELETE */
    if (action === "delete") {
        if (!confirm(`Delete "${product.name}"?`)) return;

        products = products.filter(item => item.id !== id);

        if (!saveProducts()) return;

        displayProducts();
    }
});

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

        // Archive previous day before reset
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
                // ignore storage errors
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
            // ignore storage errors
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
        // ignore storage errors
    }
}

function recordApprovedSale(order) {
    if (!order || !order.internalId) return;

    const data = getDailySales();

    if (data.approvedIds.includes(order.internalId)) {
        return; // already counted
    }

    data.count += 1;
    data.approvedIds.push(order.internalId);

    saveDailySales(data);

    updateDailySalesDisplay();
}

function updateDailySalesDisplay() {
    const countEl = document.getElementById("dailySalesCount");

    if (!countEl) return;

    const data = getDailySales();

    countEl.textContent = data.count;
}

/* &&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&
   PRODUCT SALES TRACKING
   &&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&& */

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

function getMostPopularProduct() {
    const sales = getProductSales();
    const productsList = products;

    let bestId = null;
    let bestCount = 0;

    Object.keys(sales).forEach(id => {
        const count = Number(sales[id]) || 0;
        if (count > bestCount) {
            bestCount = count;
            bestId = id;
        }
    });

    if (!bestId) return null;

    const product = productsList.find(item => item.id === bestId);

    return {
        id: bestId,
        name: product ? product.name : "Deleted product",
        count: bestCount,
        exists: !!product
    };
}

function updatePopularProductDisplay() {
    const nameEl = document.getElementById("popularProductName");
    const countEl = document.getElementById("popularProductCount");

    if (!nameEl) return;

    const popular = getMostPopularProduct();

    if (!popular) {
        nameEl.textContent = "None yet";
        if (countEl) countEl.textContent = "";
        return;
    }

    nameEl.textContent = popular.name;
    if (countEl) {
        countEl.textContent = popular.count + " sold";
    }
}

function openProductSalesModal() {
    const modal = document.getElementById("productSalesModal");
    const list = document.getElementById("productSalesList");

    if (!modal || !list) return;

    const sales = getProductSales();

    const rows = products.map(product => {
        const count = Number(sales[product.id]) || 0;
        return `
            <div class="product-sales-row">
                <span class="product-sales-name">
                    ${escapeHTML(product.name)}
                </span>
                <span class="product-sales-count">
                    ${count} sold
                </span>
            </div>
        `;
    }).join("");

    list.innerHTML = rows || `
        <p class="empty-message">No products yet.</p>
    `;

    modal.style.display = "block";
}

function closeProductSalesModal() {
    const modal = document.getElementById("productSalesModal");
    if (modal) modal.style.display = "none";
}

/* &&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&
   STORE LOGO / BRANDING
   &&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&& */

const STORE_LOGO_KEY = "storeLogo";
const STORE_NAME_KEY = "storeName";

const STORE_CONTACT_EMAIL_KEY = "storeContactEmail";
const STORE_CONTACT_PHONE_KEY = "storeContactPhone";
const STORE_SOCIAL_KEY = "storeSocialMedia";

const storeContactEmailInput = document.getElementById("storeContactEmail");
const storeContactPhoneInput = document.getElementById("storeContactPhone");
const storeSocialMediaInput = document.getElementById("storeSocialMedia");

const storeLogoInput = document.getElementById("storeLogoInput");
const storeLogoPreview = document.getElementById("storeLogoPreview");

function getStoreLogo() {
    try {
        return localStorage.getItem(STORE_LOGO_KEY) || "";
    } catch (error) {
        return "";
    }
}

function getStoreName() {
    try {
        return localStorage.getItem(STORE_NAME_KEY) ||
            "Arkeila Store";
    } catch (error) {
        return "Arkeila Store";
    }
}

function getStoreContactInfo() {
    try {
        return {
            email: localStorage.getItem(STORE_CONTACT_EMAIL_KEY) || "",
            phone: localStorage.getItem(STORE_CONTACT_PHONE_KEY) || "",
            social: localStorage.getItem(STORE_SOCIAL_KEY) || ""
        };
    } catch (error) {
        return { email: "", phone: "", social: "" };
    }
}

function saveStoreContactInfo(info) {
    try {
        if (info.email !== undefined) localStorage.setItem(STORE_CONTACT_EMAIL_KEY, info.email || "");
        if (info.phone !== undefined) localStorage.setItem(STORE_CONTACT_PHONE_KEY, info.phone || "");
        if (info.social !== undefined) localStorage.setItem(STORE_SOCIAL_KEY, info.social || "");
        return true;
    } catch (error) {
        return false;
    }
}

function saveStoreLogo(dataUrl) {
    try {
        localStorage.setItem(STORE_LOGO_KEY, dataUrl);
        return true;
    } catch (error) {
        return false;
    }
}

function renderStoreLogoPreview(dataUrl) {
    if (!storeLogoPreview) return;

    if (dataUrl) {
        storeLogoPreview.innerHTML =
            '<img src="' + dataUrl + '" alt="Store logo">';
    } else {
        storeLogoPreview.innerHTML =
            '<span class="no-logo">No logo set — showing default "A".</span>';
    }
}

if (storeLogoInput) {
    storeLogoInput.addEventListener("change", function() {
        const file = this.files && this.files[0];
        if (!file) return;

        if (!file.type.startsWith("image/")) {
            alert("Please select a valid image file.");
            this.value = "";
            return;
        }

        if (file.size > 1024 * 1024) {
            alert("Logo image must not exceed 1 MB.");
            this.value = "";
            return;
        }

        const reader = new FileReader();
        reader.onload = function() {
            renderStoreLogoPreview(reader.result);
        };
        reader.onerror = function() {
            alert("Unable to load logo image.");
        };
        reader.readAsDataURL(file);
    });
}

const saveStoreBtn = document.getElementById("saveStoreBtn");
const storeNameInput = document.getElementById("storeNameInput");

if (storeNameInput) {
    storeNameInput.value = getStoreName();
}

const storeSearchEnabledInput = document.getElementById("storeSearchEnabled");

if (storeSearchEnabledInput) {
    storeSearchEnabledInput.checked =
        localStorage.getItem("storeSearchEnabled") === "true";

    storeSearchEnabledInput.addEventListener("change", function() {
        try {
            localStorage.setItem(
                "storeSearchEnabled",
                storeSearchEnabledInput.checked ? "true" : "false"
            );
        } catch (error) {
            // ignore
        }
    });

    const toggleTrack = storeSearchEnabledInput.closest(".toggle");
    if (toggleTrack) {
        toggleTrack.addEventListener("click", function(e) {
            e.preventDefault();
            storeSearchEnabledInput.checked = !storeSearchEnabledInput.checked;
            storeSearchEnabledInput.dispatchEvent(new Event("change"));
        });
    }
}

if (saveStoreBtn) {
    saveStoreBtn.addEventListener("click", function() {
        const name = storeNameInput &&
            storeNameInput.value.trim();

        if (!name) {
            alert("Please enter a store name.");
            return;
        }

        const previewImg = storeLogoPreview &&
            storeLogoPreview.querySelector("img");

        const currentLogo = getStoreLogo();
        const logoToSave = previewImg ? previewImg.src : currentLogo;

        try {
            localStorage.setItem(STORE_NAME_KEY, name);
            if (logoToSave) {
                localStorage.setItem(STORE_LOGO_KEY, logoToSave);
            }
            saveStoreContactInfo({
                email: storeContactEmailInput ? storeContactEmailInput.value.trim() : "",
                phone: storeContactPhoneInput ? storeContactPhoneInput.value.trim() : "",
                social: storeSocialMediaInput ? storeSocialMediaInput.value.trim() : ""
            });
        } catch (error) {
            alert("Unable to save branding. Browser storage may be full.");
            return;
        }

        alert("Store name, logo, and contact information saved successfully!");
    });
}

const deleteStoreLogoBtn = document.getElementById("deleteStoreLogoBtn");

if (deleteStoreLogoBtn) {
    deleteStoreLogoBtn.addEventListener("click", function() {
        if (!confirm("Remove the store logo? The store will show the default 'A' mark.")) {
            return;
        }

        try {
            localStorage.removeItem(STORE_LOGO_KEY);
        } catch (error) {
            // ignore
        }

        if (storeLogoInput) {
            storeLogoInput.value = "";
        }

        renderStoreLogoPreview("");

        alert("Store logo removed.");
    });
}

if (storeLogoPreview) {
    renderStoreLogoPreview(getStoreLogo());
}

/* POPULATE CONTACT INPUTS ON LOAD */
(function populateStoreContactInputs() {
    const info = getStoreContactInfo();
    if (storeContactEmailInput) storeContactEmailInput.value = info.email;
    if (storeContactPhoneInput) storeContactPhoneInput.value = info.phone;
    if (storeSocialMediaInput) storeSocialMediaInput.value = info.social;
})();

/* =================== FAQ =================== */

const FAQ_KEY = "storeFAQ";
const FAQ_ENABLED_KEY = "storeFAQEnabled";

const DEFAULT_FAQ = [
    {
        q: "How do I place an order?",
        a: "Browse the products, click 'Buy Now', fill in your name, email, phone, and delivery address, choose a payment method, upload your payment screenshot, then submit. You will receive an order reference code (ORC)."
    },
    {
        q: "What payment methods are accepted?",
        a: "The store accepts the payment methods shown at checkout (for example GCash and bank transfer). Available methods are configured by the store owner in Payment Settings."
    },
    {
        q: "How do I submit my payment screenshot?",
        a: "After selecting a payment method, click 'Choose File' under the payment screenshot section, pick your payment proof image (JPG/PNG, max 5MB), then submit your order."
    },
    {
        q: "How long does payment verification take?",
        a: "Verification typically takes within 2 business days. You will receive an email update once your payment is verified."
    },
    {
        q: "How do I know if my order is approved?",
        a: "You will receive an email notification once your order is approved and marked PAID. You can also contact the store using your ORC."
    },
    {
        q: "How can I track my order?",
        a: "Keep your ORC (order reference code). Contact the store through the Contact Us section with your ORC to check the status."
    },
    {
        q: "What happens if my payment cannot be verified?",
        a: "If payment cannot be verified, the order is declined and you will receive an email. Stock is returned to availability. You may re-place the order or contact the store."
    }
];

function getFAQItems() {
    try {
        const saved = JSON.parse(localStorage.getItem(FAQ_KEY) || "null");
        if (Array.isArray(saved) && saved.length > 0) {
            return saved.map(function (item) {
                return {
                    q: (item && item.q) ? String(item.q) : "",
                    a: (item && item.a) ? String(item.a) : ""
                };
            });
        }
    } catch (error) {
        // fall through to defaults
    }
    return JSON.parse(JSON.stringify(DEFAULT_FAQ));
}

function saveFAQItems(items) {
    try {
        localStorage.setItem(FAQ_KEY, JSON.stringify(items || []));
        return true;
    } catch (error) {
        console.error("Unable to save FAQ:", error);
        return false;
    }
}

function isFAQEnabled() {
    try {
        return localStorage.getItem(FAQ_ENABLED_KEY) === "true";
    } catch (error) {
        return false;
    }
}

function setFAQEnabled(value) {
    try {
        localStorage.setItem(FAQ_ENABLED_KEY, value ? "true" : "false");
    } catch (error) {
        // ignore
    }
}

function renderFAQEditor() {
    const list = document.getElementById("faqList");
    if (!list) return;

    const items = getFAQItems();

    list.innerHTML = items.map(function (item, index) {
        return (
            '<div class="faq-editor-item" data-faq-index="' + index + '">' +
                '<label>Question</label>' +
                '<input type="text" class="faq-q" value="' + escapeHTML(item.q) + '" placeholder="Question">' +
                '<label>Answer</label>' +
                '<textarea class="faq-a" rows="3" placeholder="Answer">' + escapeHTML(item.a) + '</textarea>' +
                '<button type="button" class="delete-btn compact-btn faq-remove-btn" data-faq-remove="' + index + '">Remove</button>' +
            '</div>'
        );
    }).join("");

    // Wire remove buttons
    list.querySelectorAll("[data-faq-remove]").forEach(function (btn) {
        btn.addEventListener("click", function () {
            const idx = Number(btn.getAttribute("data-faq-remove"));
            const current = getFAQItems();
            current.splice(idx, 1);
            saveFAQItems(current);
            renderFAQEditor();
        });
    });
}

/* Wire up FAQ section (safe if elements missing) */
(function setupFAQ() {
    const enabledToggle = document.getElementById("faqEnabled");
    const addBtn = document.getElementById("addFaqBtn");
    const saveBtn = document.getElementById("saveFaqBtn");
    const list = document.getElementById("faqList");

    if (enabledToggle) {
        enabledToggle.checked = isFAQEnabled();
        enabledToggle.addEventListener("change", function () {
            setFAQEnabled(enabledToggle.checked);
        });

        const toggleTrack = enabledToggle.closest(".toggle");
        if (toggleTrack) {
            toggleTrack.addEventListener("click", function (e) {
                e.preventDefault();
                enabledToggle.checked = !enabledToggle.checked;
                enabledToggle.dispatchEvent(new Event("change"));
            });
        }
    }

    if (list) {
        renderFAQEditor();
    }

    if (addBtn) {
        addBtn.addEventListener("click", function () {
            const current = getFAQItems();
            current.push({ q: "", a: "" });
            saveFAQItems(current);
            renderFAQEditor();
            // focus the new question input
            const inputs = document.querySelectorAll(".faq-q");
            if (inputs.length > 0) {
                inputs[inputs.length - 1].focus();
            }
        });
    }

    if (saveBtn) {
        saveBtn.addEventListener("click", function () {
            const qInputs = document.querySelectorAll(".faq-q");
            const aInputs = document.querySelectorAll(".faq-a");
            const items = [];

            for (let i = 0; i < qInputs.length; i++) {
                const q = qInputs[i].value.trim();
                const a = (aInputs[i] ? aInputs[i].value : "").trim();
                if (q === "" && a === "") continue;
                items.push({ q: q, a: a });
            }

            if (saveFAQItems(items)) {
                alert("FAQ saved successfully!");
                renderFAQEditor();
            } else {
                alert("Unable to save FAQ. Browser storage may be full.");
            }
        });
    }
})();

/* ADMIN LOGOUT + DEV MODE BANNER */
(function setupAdminAuth() {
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

    // Dev-mode banner so it is obvious real auth is not connected.
    try {
        if (sessionStorage.getItem("adminDevMode") === "true") {
            const banner = document.createElement("div");
            banner.textContent = "PROTOTYPE MODE — real authentication will be connected with the backend.";
            banner.style.cssText = "position:fixed;top:0;left:0;right:0;z-index:9999;background:#7357d8;color:#fff;text-align:center;padding:6px 10px;font-size:12px;font-weight:bold;";
            document.body.appendChild(banner);
        }
    } catch (e) {
        // ignore
    }
})();

/* INITIAL DISPLAY */

const popularProductCard = document.getElementById("popularProductCard");

if (popularProductCard) {
    popularProductCard.addEventListener("click", openProductSalesModal);
}

const closeProductSalesModalBtn = document.getElementById("closeProductSalesModal");

if (closeProductSalesModalBtn) {
    closeProductSalesModalBtn.addEventListener("click", closeProductSalesModal);
}

const productSalesModal = document.getElementById("productSalesModal");

if (productSalesModal) {
    productSalesModal.addEventListener("click", event => {
        if (event.target === productSalesModal) {
            closeProductSalesModal();
        }
    });
}

async function bootstrapAdminProducts() {
    try {
        await migrateAdminProductImages();

        const stored = JSON.parse(
            localStorage.getItem(STORAGE_KEY) || "[]"
        );

        const deduped = dedupeProductsById(stored);

        if (deduped.length !== stored.length) {
            try {
                localStorage.setItem(STORAGE_KEY, JSON.stringify(deduped));
            } catch (error) {
                // ignore
            }
        }

        if (deduped.length > 0) {
            products = await resolveAdminProducts(deduped);
        } else {
            products = [];
        }

        resolvedProducts = products;
    } catch (error) {
        // keep whatever products are currently loaded
    }

    displayProducts();
    updatePopularProductDisplay();
}

bootstrapAdminProducts();

/* SIDEBAR: highlight the section you are currently viewing */
function highlightActiveSection() {
    const navLinks = document.querySelectorAll(
        ".sidebar nav a[href^='#']"
    );

    if (!navLinks.length) return;

    let activeId = null;
    let activeTop = -Infinity;

    navLinks.forEach(link => {
        const id = link.getAttribute("href").slice(1);
        const section = document.getElementById(id);
        if (!section) return;

        const rect = section.getBoundingClientRect();

        if (rect.top <= 120 && rect.bottom > 0 && rect.top > activeTop) {
            activeId = id;
            activeTop = rect.top;
        }
    });

    navLinks.forEach(link => link.classList.remove("active"));

    if (activeId) {
        const match = document.querySelector(
            '.sidebar nav a[href="#' + activeId + '"]'
        );
        if (match) match.classList.add("active");
    }
}

let adminScrollTicking = false;

window.addEventListener("scroll", function() {
    if (adminScrollTicking) return;
    adminScrollTicking = true;
    requestAnimationFrame(function() {
        highlightActiveSection();
        adminScrollTicking = false;
    });
}, { passive: true });

window.addEventListener("hashchange", highlightActiveSection);
window.addEventListener("load", highlightActiveSection);
setTimeout(highlightActiveSection, 200);

/* WHITE SIDE: click a section header to collapse/expand it */
document.addEventListener("click", function(event) {
    const header = event.target.closest(".collapse-header");
    if (!header) return;

    const section = header.closest("section.collapsible");
    if (!section) return;

    section.classList.toggle("collapsed");
});

/* REFRESH ON STORAGE CHANGES (e.g. order reservations) */
window.addEventListener("storage", event => {
    if (event.key === STORAGE_KEY) {
        resolveAdminProducts(
            dedupeProductsById(JSON.parse(event.newValue || "[]"))
        ).then(function (resolved) {
            products = resolved;
            resolvedProducts = resolved;
            displayProducts();
        }).catch(function () {
            displayProducts();
        });
    }

    if (event.key === DAILY_SALES_KEY) {
        updateDailySalesDisplay();
    }

    if (event.key === PRODUCT_SALES_KEY) {
        updatePopularProductDisplay();
        const modal = document.getElementById("productSalesModal");
        if (modal && modal.style.display === "block") {
            openProductSalesModal();
        }
    }
});


/* &&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&
   PAYMENT SETTINGS
   &&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&& */

const PAYMENT_STORAGE_KEY = "storePaymentSettings";

const paymentMethodsContainer =
    document.getElementById("paymentMethodsContainer");

const addPaymentMethodBtn =
    document.getElementById("addPaymentMethodBtn");

const savePaymentSettingsBtn =
    document.getElementById("savePaymentSettingsBtn");

// DEFAULT PAYMENT METHODS
const defaultPaymentMethods = [
    {
        id: "gcash",
        name: "GCash",
        enabled: false,
        accountName: "",
        accountNumber: "",
        instructions: "",
        qrImage: ""
    },
    {
        id: "maya",
        name: "Maya",
        enabled: false,
        accountName: "",
        accountNumber: "",
        instructions: "",
        qrImage: ""
    }
];

// LOAD SAVED SETTINGS
let paymentMethods;

try {
    const savedPayments = localStorage.getItem(
        PAYMENT_STORAGE_KEY
    );

    paymentMethods = savedPayments
        ? JSON.parse(savedPayments)
        : null;

    if (!Array.isArray(paymentMethods)) {
        paymentMethods = null;
    }
} catch (error) {
    paymentMethods = null;
}

if (!paymentMethods) {
    paymentMethods = defaultPaymentMethods.map(method => ({
        ...method
    }));
}

/* DISPLAY PAYMENT METHODS */

function displayPaymentMethods() {

    paymentMethodsContainer.innerHTML =
        paymentMethods.map(method => `
            <div class="form-card payment-method-card"
                data-payment-id="${escapeHTML(method.id)}">
                
     <div class="section-heading">
           <h3>${escapeHTML(method.name)}</h3>

                ${method.id !== "gcash" &&
                method.id !== "maya" ? `
                <button type="button"
                data-remove-payment="${escapeHTML(method.id)}">
                Remove
           </button>
         ` : ""}
      </div>

         <label class="payment-enable-label">
              <input type="checkbox"
              data-payment-field="enabled"
              ${method.enabled ? "checked" : ""}>
              Accept ${escapeHTML(method.name)} Payments
         </label>

                <label>Account Name</label>
                <input type="text"
                    data-payment-field="accountName"
                    value="${escapeHTML(method.accountName)}"
                    placeholder="Enter account name">

                <label>Account Number / ID</label>
                <input type="text"
                    data-payment-field="accountNumber"
                    value="${escapeHTML(method.accountNumber)}"
                    placeholder="Enter account number or ID">

                <label>Payment Instructions</label>
                <textarea rows="3"
                    data-payment-field="instructions"
                    placeholder="Enter payment instructions">${escapeHTML(method.instructions)}</textarea>

                <label>QR Code Image (Optional)</label>

                <input type="file"
                    accept="image/*"
                    data-payment-qr>

                ${method.qrImage ? `
                    <div class="image-preview-container">
                        <div class="image-preview-item">
                            <img src="${escapeHTML(method.qrImage)}"
                                alt="${escapeHTML(method.name)} QR Code">

                            <button type="button"
                                data-remove-qr>
                                Remove QR
                            </button>
                        </div>
                    </div>
                ` : ""}

            </div>
        `).join("");
}

/* UPDATE PAYMENT DETAILS */

paymentMethodsContainer.addEventListener("input", event => {

    const field = event.target.dataset.paymentField;

    if (!field) return;

    const card = event.target.closest("[data-payment-id]");

    if (!card) return;

    const method = paymentMethods.find(
        item => item.id === card.dataset.paymentId
    );

    if (!method) return;

    method[field] = field === "enabled"
        ? event.target.checked
        : event.target.value;
});

/* UPLOAD PAYMENT QR CODE */

paymentMethodsContainer.addEventListener("change", event => {

    if (!event.target.matches("[data-payment-qr]")) return;

    const card = event.target.closest("[data-payment-id]");

    const method = paymentMethods.find(
        item => item.id === card.dataset.paymentId
    );

    const file = event.target.files[0];

    if (!file || !method) return;

    if (!file.type.startsWith("image/")) {
        alert("Please select a valid image.");
        event.target.value = "";
        return;
    }

    if (file.size > 1024 * 1024) {
        alert("QR image must not exceed 1 MB.");
        event.target.value = "";
        return;
    }

    const reader = new FileReader();

    reader.onload = () => {
        method.qrImage = reader.result;
        displayPaymentMethods();
    };

    reader.onerror = () => {
        alert("Unable to load QR image.");
    };

    reader.readAsDataURL(file);
});

/* REMOVE PAYMENT METHOD OR QR */

paymentMethodsContainer.addEventListener("click", event => {

    const removePayment = event.target.closest(
        "[data-remove-payment]"
    );

    if (removePayment) {

        const id = removePayment.dataset.removePayment;

        if (!confirm("Remove this payment method?")) return;

        paymentMethods = paymentMethods.filter(
            method => method.id !== id
        );

        displayPaymentMethods();
        return;
    }

    const removeQR = event.target.closest("[data-remove-qr]");

    if (removeQR) {

        const card = removeQR.closest("[data-payment-id]");

        const method = paymentMethods.find(
            item => item.id === card.dataset.paymentId
        );

        if (!method) return;

        method.qrImage = "";

        displayPaymentMethods();
    }
});

/* ADD NEW PAYMENT METHOD */

addPaymentMethodBtn.addEventListener("click", () => {

    const name = prompt("Enter the payment method name:");

    if (!name || !name.trim()) return;

    paymentMethods.push({
        id: "payment-" + Date.now(),
        name: name.trim(),
        enabled: false,
        accountName: "",
        accountNumber: "",
        instructions: "",
        qrImage: ""
    });

    displayPaymentMethods();
});

/* SAVE PAYMENT SETTINGS */

savePaymentSettingsBtn.addEventListener("click", () => {

    try {
        localStorage.setItem(
            PAYMENT_STORAGE_KEY,
            JSON.stringify(paymentMethods)
        );

        alert("Payment settings saved successfully!");

    } catch (error) {
        alert(
            "Unable to save payment settings. " +
            "Browser storage may be full."
        );
    }
});

/* INITIALIZE PAYMENT SETTINGS */

displayPaymentMethods();


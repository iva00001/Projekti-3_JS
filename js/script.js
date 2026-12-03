const form = document.querySelector("#todoForm");
const taskInput = document.querySelector("#taskInput");
const taskError = document.querySelector("#taskError");
const formatSelect = document.querySelector("#formatSelect");
const mediaUrlGroup = document.querySelector("#mediaUrlGroup");
const mediaUrlLabel = document.querySelector("#mediaUrlLabel");
const mediaUrlInput = document.querySelector("#mediaUrlInput");
const mediaHelp = document.querySelector("#mediaHelp");
const mediaFileGroup = document.querySelector("#mediaFileGroup");
const mediaFileInput = document.querySelector("#mediaFileInput");
const appError = document.querySelector("#appError");
const todoList = document.querySelector("#todoList");
const activeCount = document.querySelector("#activeCount");
const emptyMessage = document.querySelector("#emptyMessage");
const clearDoneBtn = document.querySelector("#clearDoneBtn");
const filterBtns = document.querySelectorAll(".filter-btn");

let todos = JSON.parse(localStorage.getItem("todos") || "[]");
let currentFilter = "all";
let mediaDatabasePromise;
let renderGeneration = 0;
let activeMediaUrls = [];

const legacyAudioTodos = todos.filter(todo => todo.format === "audio");
if (legacyAudioTodos.length) {
    todos = todos.filter(todo => todo.format !== "audio");
    save();
    legacyAudioTodos.forEach(todo => {
        if (todo.mediaId !== undefined) {
            deleteMedia(todo.mediaId).catch(error => {
                showAppError(`Poistetun median tiedoston poisto epäonnistui: ${error.message}`);
            });
        }
    });
}

updateMediaInputs();
render();

formatSelect.addEventListener("change", updateMediaInputs);

form.addEventListener("submit", async event => {
    event.preventDefault();
    taskError.textContent = "";
    appError.hidden = true;

    const text = taskInput.value.trim();
    const format = formatSelect.value;
    const mediaUrl = mediaUrlInput.value.trim();
    const mediaFile = mediaFileInput.files[0];
    const mediaType = format === "photo" ? "image" : format;

    if (text.length < 2) {
        taskError.textContent = "Anna idealle vähintään kaksi merkkiä.";
        taskInput.focus();
        return;
    }

    if (format !== "text" && !mediaUrl && !mediaFile) {
        taskError.textContent = "Lisää median URL tai lataa tiedosto.";
        return;
    }

    if (mediaUrl && mediaFile) {
        taskError.textContent = "Valitse joko URL tai tiedosto, älä molempia.";
        return;
    }

    if (mediaUrl && !isHttpUrl(mediaUrl)) {
        taskError.textContent = "Käytä kelvollista http- tai https-osoitetta.";
        return;
    }

    if (mediaFile && !mediaFile.type.startsWith(`${mediaType}/`)) {
        taskError.textContent = `Valitse ${mediaType}-tiedosto.`;
        return;
    }

    let id = Date.now();
    while (todos.some(todo => todo.id === id)) id++;

    const todo = { id, text, format, done: false };
    if (mediaUrl) todo.mediaUrl = mediaUrl;
    if (mediaFile) {
        try {
            await storeMedia(id, mediaFile);
            todo.mediaId = id;
        } catch (error) {
            showAppError(`Tiedoston tallennus epäonnistui: ${error.message}`);
            return;
        }
    }

    todos.push(todo);
    if (!save()) {
        todos.pop();
        if (mediaFile) {
            try {
                await deleteMedia(id);
            } catch (error) {
                showAppError(`Idean tallennus epäonnistui, ja ladatun tiedoston siivous epäonnistui: ${error.message}`);
            }
        }
        return;
    }

    render();
    form.reset();
    updateMediaInputs();
    taskInput.focus();
});

function updateMediaInputs() {
    const format = formatSelect.value;
    const hasMedia = format !== "text";
    const acceptsUpload = ["photo", "video"].includes(format);

    mediaUrlGroup.hidden = !hasMedia;
    mediaFileGroup.hidden = !acceptsUpload;
    mediaUrlLabel.textContent = format === "link" ? "Linkin URL:" : "Median URL:";
    mediaUrlInput.placeholder = format === "video"
        ? "YouTube- tai suora videotiedoston URL"
        : "https://...";
    mediaHelp.textContent = format === "video"
        ? "YouTube-linkit upotetaan; suoran URL:n tulee osoittaa videotiedostoon."
        : "";
    mediaFileInput.accept = format === "photo"
        ? "image/*"
        : format === "video"
            ? "video/*"
            : "";
    mediaUrlInput.value = "";
    mediaFileInput.value = "";
    taskError.textContent = "";
}

function isHttpUrl(value) {
    try {
        const url = new URL(value);
        return url.protocol === "http:" || url.protocol === "https:";
    } catch {
        return false;
    }
}

function render() {
    const generation = ++renderGeneration;
    activeMediaUrls.forEach(url => URL.revokeObjectURL(url));
    activeMediaUrls = [];
    todoList.innerHTML = "";

    const filtered = todos.filter(todo => {
        return currentFilter === "all" || (todo.format || "text") === currentFilter;
    });

    emptyMessage.style.display = filtered.length ? "none" : "block";
    filterBtns.forEach(button => {
        button.classList.toggle("active", button.dataset.filter === currentFilter);
    });

    filtered.forEach(todo => {
        const li = document.createElement("li");
        li.style.cssText = "display:flex;flex-direction:column;gap:8px;padding:8px;border:1px solid #ccc;margin:4px 0;";
        if (todo.done) li.style.opacity = "0.5";

        const cb = document.createElement("input");
        cb.type = "checkbox";
        cb.checked = todo.done;
        cb.setAttribute("aria-label", `Merkitse idea valmiiksi: ${todo.text}`);
        cb.addEventListener("change", () => {
            todo.done = cb.checked;
            if (!save()) todo.done = !cb.checked;
            render();
        });

        const span = document.createElement("span");
        if (todo.format === "link" && !todo.mediaUrl && isHttpUrl(todo.text)) {
            const link = document.createElement("a");
            link.href = todo.text;
            link.textContent = todo.text;
            link.target = "_blank";
            link.rel = "noopener noreferrer";
            span.appendChild(link);
        } else {
            span.textContent = `${todo.text} (${formatLabel(todo.format || "text")})`;
        }
        if (todo.done) span.style.textDecoration = "line-through";

        const del = document.createElement("button");
        del.type = "button";
        del.textContent = "🗑️";
        del.setAttribute("aria-label", `Poista idea: ${todo.text}`);
        del.addEventListener("click", async () => {
            const previousTodos = todos;
            todos = todos.filter(item => item.id !== todo.id);
            if (!save()) {
                todos = previousTodos;
                return;
            }
            if (todo.mediaId !== undefined) {
                try {
                    await deleteMedia(todo.mediaId);
                } catch (error) {
                    showAppError(`Idea poistettiin, mutta tiedoston poisto epäonnistui: ${error.message}`);
                }
            }
            render();
        });

        li.appendChild(cb);
        li.appendChild(span);

        if (todo.mediaUrl || todo.mediaId !== undefined) {
            const mediaContainer = document.createElement("div");
            mediaContainer.className = "idea-media";
            li.appendChild(mediaContainer);
            loadMediaInto(todo, mediaContainer, generation).catch(error => {
                if (generation === renderGeneration) {
                    mediaContainer.textContent = `Mediaa ei voitu ladata: ${error.message}`;
                }
            });
        }

        li.appendChild(del);
        todoList.appendChild(li);
    });

    activeCount.textContent = todos.filter(todo => !todo.done).length;
}

async function loadMediaInto(todo, container, generation) {
    let source = todo.mediaUrl;

    if (todo.mediaId !== undefined) {
        const file = await getMedia(todo.mediaId);
        if (!file) throw new Error("Tallennettua tiedostoa ei löytynyt.");
        source = URL.createObjectURL(file);
        if (generation !== renderGeneration) {
            URL.revokeObjectURL(source);
            return;
        }
        activeMediaUrls.push(source);
    }

    if (generation !== renderGeneration) return;

    let element;
    if (todo.format === "photo") {
        element = document.createElement("img");
        element.alt = todo.text;
    } else if (todo.format === "video") {
        const embedUrl = getYouTubeEmbedUrl(source);
        if (embedUrl) {
            element = document.createElement("iframe");
            element.src = embedUrl;
            element.title = todo.text;
            element.allow = "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share";
            element.allowFullscreen = true;
        } else {
            element = document.createElement("video");
            element.controls = true;
        }
    } else {
        element = document.createElement("a");
        element.href = source;
        element.textContent = source;
        element.target = "_blank";
        element.rel = "noopener noreferrer";
    }

    if (element instanceof HTMLImageElement || element instanceof HTMLVideoElement) {
        element.src = source;
        element.addEventListener("error", () => {
            container.textContent = "Mediaa ei voitu ladata. Tarkista tiedoston URL tai muoto.";
        }, { once: true });
    }
    container.appendChild(element);
}

function getYouTubeEmbedUrl(value) {
    if (!value || value.startsWith("blob:")) return null;

    let url;
    try {
        url = new URL(value);
    } catch {
        return null;
    }

    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    let videoId = "";
    if (host === "youtu.be") {
        videoId = url.pathname.split("/").filter(Boolean)[0] || "";
    } else if (host === "youtube.com" || host.endsWith(".youtube.com")) {
        videoId = url.searchParams.get("v") || url.pathname.match(/^\/(?:embed|shorts)\/([^/]+)/)?.[1] || "";
    }

    return videoId
        ? `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}`
        : null;
}

function formatLabel(format) {
    const labels = {
        text: "Teksti",
        photo: "Kuva",
        video: "Video",
        link: "Linkki"
    };
    return labels[format] || labels.text;
}

function save() {
    try {
        localStorage.setItem("todos", JSON.stringify(todos));
        appError.hidden = true;
        return true;
    } catch (error) {
        showAppError(`Ideoiden tallennus epäonnistui: ${error.message}`);
        return false;
    }
}

function showAppError(message) {
    appError.textContent = message;
    appError.hidden = false;
}

function openMediaDatabase() {
    if (!("indexedDB" in window)) {
        return Promise.reject(new Error("Tämä selain ei tue tiedostojen pysyvää tallennusta."));
    }

    if (!mediaDatabasePromise) {
        mediaDatabasePromise = new Promise((resolve, reject) => {
            const request = indexedDB.open("ideaBoardMedia", 1);
            request.onupgradeneeded = () => {
                if (!request.result.objectStoreNames.contains("media")) {
                    request.result.createObjectStore("media");
                }
            };
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error || new Error("Tietokantaa ei voitu avata."));
        });
    }

    return mediaDatabasePromise;
}

async function mediaTransaction(mode, action) {
    const database = await openMediaDatabase();
    return new Promise((resolve, reject) => {
        let result;
        let transaction;

        try {
            transaction = database.transaction("media", mode);
            const request = action(transaction.objectStore("media"));
            if (request) request.onsuccess = () => { result = request.result; };
        } catch (error) {
            reject(error);
            return;
        }

        transaction.oncomplete = () => resolve(result);
        transaction.onerror = () => reject(transaction.error || new Error("Tiedostotietokannan toiminto epäonnistui."));
        transaction.onabort = () => reject(transaction.error || new Error("Tiedostotietokannan toiminto keskeytyi."));
    });
}

function storeMedia(id, file) {
    return mediaTransaction("readwrite", store => store.put(file, id));
}

function getMedia(id) {
    return mediaTransaction("readonly", store => store.get(id));
}

function deleteMedia(id) {
    return mediaTransaction("readwrite", store => store.delete(id));
}

function clearMedia() {
    return mediaTransaction("readwrite", store => store.clear());
}

filterBtns.forEach(button => {
    button.addEventListener("click", () => {
        currentFilter = button.dataset.filter;
        render();
    });
});

clearDoneBtn.addEventListener("click", async () => {
    if (!confirm("Haluatko varmasti poistaa kaikki ideat?")) return;

    const previousTodos = todos;
    todos = [];
    if (!save()) {
        todos = previousTodos;
        return;
    }

    try {
        await clearMedia();
    } catch (error) {
        showAppError(`Ideat poistettiin, mutta tiedostojen poisto epäonnistui: ${error.message}`);
    }
    render();
});

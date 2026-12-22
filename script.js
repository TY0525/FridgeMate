function el(id) { return document.getElementById(id); }

const PRESET_AVATARS = ["🙂", "🐶", "🐱", "🐻", "🦊", "🐸", "🐧", "🍓"];
const DEFAULT_AVATAR = PRESET_AVATARS[0];
const MAGNET_EMOJIS = ["🧲", "⭐", "🍓", "🥛", "🍀", "💛", "🧸", "🍡"];
const CATEGORY_LABELS = {
    dairy: "🥛 乳製品/飲料",
    veggie: "🥬 蔬果",
    meal: "🍱 熟食/便當",
    dessert: "🍮 點心/冷凍",
    other: "📦 其他"
};

let userName = localStorage.getItem("fridgeName") || "";
let userAvatar = localStorage.getItem("fridgeAvatar") || DEFAULT_AVATAR;
let uid = "";
let opened = false;
let foods = {};
let messages = {};
let magnets = JSON.parse(localStorage.getItem("fridgeMagnets") || "{}");
let noteOffsets = JSON.parse(localStorage.getItem("fridgeNoteOffsets") || "{}");
let presence = {};
let requests = {};
let database;

let activeFilter = "all";
let searchQuery = "";
let categoryFilter = "all";
let sortBy = "expiry";
let clearedCount = Number(localStorage.getItem("fridgeCleared") || 0);

let editorMode = "create";
let editingKey = null;
let activeNoteKey = null;
let pendingMagnetKey = null;
let pendingAsk = null;
let notifiedRequestIds = new Set();
let noteSyncTimers = {};

el("status").textContent = "正在準備冰箱…";

function saveNoteOffsetsLocal() {
    localStorage.setItem("fridgeNoteOffsets", JSON.stringify(noteOffsets));
}

function getNotePosition(key, note, idx) {
    const local = noteOffsets[key];
    if (local && typeof local.xPct === "number" && typeof local.yPct === "number") {
        return {
            xPct: local.xPct,
            yPct: local.yPct,
            rot: typeof local.rot === "number" ? local.rot : (typeof note.rot === "number" ? note.rot : (idx % 2 === 0 ? -3 : 3))
        };
    }
    return {
        xPct: typeof note.xPct === "number" ? note.xPct : (14 + (idx * 19) % 68),
        yPct: typeof note.yPct === "number" ? note.yPct : (24 + (idx * 17) % 52),
        rot: typeof note.rot === "number" ? note.rot : (idx % 2 === 0 ? -3 : 3)
    };
}

function syncNotePosition(key, xPct, yPct, rot) {
    noteOffsets[key] = { xPct, yPct, rot };
    saveNoteOffsetsLocal();
    if (messages[key]) {
        messages[key].xPct = xPct;
        messages[key].yPct = yPct;
        messages[key].rot = rot;
    }
    clearTimeout(noteSyncTimers[key]);
    noteSyncTimers[key] = setTimeout(() => {
        if (database?.moveNote) database.moveNote(key, xPct, yPct, rot).catch(() => {});
    }, 120);
}

function isImageAvatar(val) {
    return typeof val === "string" && (val.startsWith("data:image/") || val.startsWith("https://") || val.startsWith("http://"));
}

function renderAvatarInto(target, avatarVal) {
    target.textContent = "";
    const val = avatarVal || DEFAULT_AVATAR;
    if (isImageAvatar(val)) {
        const img = document.createElement("img");
        img.src = val;
        img.alt = "頭像";
        target.appendChild(img);
    } else {
        target.textContent = val;
    }
}

function renderPresetAvatars() {
    const box = el("presetAvatars");
    box.textContent = "";
    PRESET_AVATARS.forEach(emo => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "preset-btn" + (!isImageAvatar(userAvatar) && userAvatar === emo ? " selected" : "");
        btn.textContent = emo;
        btn.onclick = () => {
            userAvatar = emo;
            el("avatarFile").value = "";
            renderAvatarInto(el("loginAvatarPreview"), userAvatar);
            renderPresetAvatars();
        };
        box.appendChild(btn);
    });
}

function setAuthorLine(container, prefix, name, avatarVal) {
    container.textContent = "";
    const badge = document.createElement("span");
    badge.className = "avatar-badge";
    renderAvatarInto(badge, avatarVal);
    const txt = document.createElement("span");
    txt.textContent = prefix + name;
    container.append(badge, txt);
}

function compressAvatarFile(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
            const img = new Image();
            img.onload = () => {
                const size = 128;
                const canvas = document.createElement("canvas");
                canvas.width = size;
                canvas.height = size;
                const ctx = canvas.getContext("2d");
                const side = Math.min(img.width, img.height);
                const sx = (img.width - side) / 2;
                const sy = (img.height - side) / 2;
                ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
                resolve(canvas.toDataURL("image/jpeg", 0.72));
            };
            img.onerror = reject;
            img.src = reader.result;
        };
        reader.onerror = reject;
        reader.readAsDataURL(file);
    });
}

el("avatarFile").onchange = async e => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) return alert("請選擇圖片檔案");
    try {
        userAvatar = await compressAvatarFile(file);
        renderAvatarInto(el("loginAvatarPreview"), userAvatar);
        renderPresetAvatars();
    } catch {
        alert("圖片處理失敗，請換一張圖片。");
    }
};

el("clearAvatar").onclick = () => {
    userAvatar = DEFAULT_AVATAR;
    el("avatarFile").value = "";
    renderAvatarInto(el("loginAvatarPreview"), userAvatar);
    renderPresetAvatars();
};

renderAvatarInto(el("loginAvatarPreview"), userAvatar);
renderPresetAvatars();

function isFoodOwner(food) { return Boolean(uid && food.ownerUid && food.ownerUid === uid); }
function isNoteOwner(note) { return Boolean(uid && note.uid && note.uid === uid); }
function isUserOnline(targetUid) {
    if (!targetUid) return false;
    if (uid === "preview") return true;
    const p = presence[targetUid];
    return Boolean(p && p.online && Date.now() - (p.lastSeen || 0) < 45000);
}

function showBoard() {
    el("login").hidden = true;
    el("notes").hidden = false;
    el("magnetLayer").hidden = false;
    el("rename").hidden = false;
    el("rename").textContent = `${userName} · 修改設定`;
    el("actions").hidden = false;
    el("summaryBar").hidden = false;
    ensureDefaultMagnets();
    switchView();
}

function ensureDefaultMagnets() {
    if (Object.keys(magnets).length) return;
    magnets = {
        m1: { emoji: "🍓", xPct: 18, yPct: 10 },
        m2: { emoji: "🥛", xPct: 82, yPct: 14 },
        m3: { emoji: "⭐", xPct: 52, yPct: 8 }
    };
    localStorage.setItem("fridgeMagnets", JSON.stringify(magnets));
}

function switchView() {
    const stage = el("fridgeStage");
    stage.classList.add("is-opening");
    setTimeout(() => {
        el("outside").hidden = opened;
        el("inside").hidden = !opened;
        el("addMagnet").hidden = opened;
        el("toggle").textContent = opened ? "關閉冰箱" : "打開冰箱";
        el("add").textContent = opened ? "＋ 新增食物" : "＋ 新增留言";
        if (!opened) { drawNotes(); drawMagnets(); }
        else { drawFoods(); }
        stage.classList.remove("is-opening");
    }, 180);
}

if (userName) showBoard();

el("login").onsubmit = function(event) {
    event.preventDefault();
    const name = el("nickname").value.trim();
    if (!name) return alert("請輸入名字");
    userName = name;
    localStorage.setItem("fridgeName", name);
    localStorage.setItem("fridgeAvatar", userAvatar);
    if (database?.setPresence) database.setPresence(userName, userAvatar);
    showBoard();
};

el("rename").onclick = function() {
    el("inside").hidden = el("notes").hidden = el("magnetLayer").hidden = el("actions").hidden = el("rename").hidden = el("summaryBar").hidden = true;
    el("outside").hidden = el("login").hidden = el("back").hidden = false;
    el("nickname").value = userName;
    el("avatarFile").value = "";
    renderAvatarInto(el("loginAvatarPreview"), userAvatar);
    renderPresetAvatars();
    el("nickname").focus();
};

el("back").onclick = showBoard;
el("toggle").onclick = () => { opened = !opened; switchView(); };

el("addMagnet").onclick = async () => {
    const emoji = MAGNET_EMOJIS[Math.floor(Math.random() * MAGNET_EMOJIS.length)];
    const data = { emoji, xPct: 12 + Math.random() * 76, yPct: 8 + Math.random() * 78 };
    if (database?.addMagnet) await database.addMagnet(data).catch(showError);
    else {
        magnets["m_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6)] = data;
        localStorage.setItem("fridgeMagnets", JSON.stringify(magnets));
        drawMagnets();
    }
};

document.querySelectorAll("#summaryBar .chip").forEach(btn => {
    btn.onclick = () => {
        activeFilter = btn.dataset.filter;
        document.querySelectorAll("#summaryBar .chip").forEach(b => b.classList.toggle("active", b === btn));
        if (!opened && activeFilter !== "all") { opened = true; switchView(); }
        else drawFoods();
    };
});

el("searchFood").oninput = e => { searchQuery = e.target.value.trim().toLowerCase(); drawFoods(); };
el("categoryFilter").onchange = e => { categoryFilter = e.target.value; drawFoods(); };
el("sortFood").onchange = e => { sortBy = e.target.value; drawFoods(); };

function openFoodEditor(key = null) {
    el("editor").reset();
    el("foodFields").hidden = false;
    el("messageFields").hidden = true;
    ["food", "qty", "expiry", "category", "shareable"].forEach(id => el(id).disabled = false);
    el("message").disabled = true;

    if (key && foods[key]) {
        const f = foods[key];
        if (!isFoodOwner(f)) return alert("只有食物擁有者可以編輯這項食物。");
        editorMode = "edit-food";
        editingKey = key;
        el("heading").textContent = "編輯食物";
        el("food").value = f.name;
        el("qty").value = f.count;
        el("expiry").value = f.date;
        el("category").value = f.category || "other";
        el("shareable").checked = Boolean(f.shareable);
        el("save").textContent = "儲存變更";
    } else {
        editorMode = "create";
        editingKey = null;
        el("heading").textContent = "新增食物";
        el("save").textContent = "確認新增";
    }
    setAuthorLine(el("author"), "購買者：", userName, userAvatar);
    el("popup").showModal();
}

function openNoteEditor(key = null) {
    el("editor").reset();
    el("foodFields").hidden = true;
    el("messageFields").hidden = false;
    ["food", "qty", "expiry", "category", "shareable"].forEach(id => el(id).disabled = true);
    el("message").disabled = false;

    if (key && messages[key]) {
        const n = messages[key];
        if (!isNoteOwner(n)) return alert("只有留言本人可以編輯這張便利貼。");
        editorMode = "edit-note";
        editingKey = key;
        el("heading").textContent = "編輯留言";
        el("message").value = n.content;
        el("color").value = n.color || "yellow";
        el("save").textContent = "儲存變更";
    } else {
        editorMode = "create";
        editingKey = null;
        el("heading").textContent = "新增留言";
        el("save").textContent = "發布";
    }
    setAuthorLine(el("author"), "留言者：", userName, userAvatar);
    el("popup").showModal();
}

el("add").onclick = () => opened ? openFoodEditor(null) : openNoteEditor(null);
el("cancel").onclick = () => el("popup").close();

el("editor").onsubmit = async function(event) {
    event.preventDefault();
    el("save").disabled = true;
    try {
        if (editorMode === "edit-food" && editingKey) {
            const orig = foods[editingKey];
            if (!orig || !isFoodOwner(orig)) throw new Error("NOT_OWNER");
            await database.updateFood(editingKey, {
                name: el("food").value.trim(),
                count: Number(el("qty").value),
                date: el("expiry").value,
                category: el("category").value,
                shareable: el("shareable").checked
            });
        } else if (editorMode === "edit-note" && editingKey) {
            const orig = messages[editingKey];
            if (!orig || !isNoteOwner(orig)) throw new Error("NOT_OWNER");
            await database.updateNote(editingKey, {
                content: el("message").value.trim(),
                color: el("color").value
            });
        } else if (opened) {
            const name = el("food").value.trim();
            const count = Number(el("qty").value);
            const date = el("expiry").value;
            const category = el("category").value;
            const shareable = el("shareable").checked;
            if (!name || !Number.isInteger(count) || count < 1 || !date) return alert("請完整填寫食物資料");
            await database.add("foods", { name, buyer: userName, avatar: userAvatar, ownerUid: uid, count, date, category, shareable });
        } else {
            const content = el("message").value.trim();
            if (!content) return alert("請輸入留言");
            const keys = Object.keys(messages);
            const xPct = 14 + ((keys.length * 19) % 68);
            const yPct = 24 + ((keys.length * 17) % 52);
            const rot = keys.length % 2 === 0 ? -3 : 3;
            await database.add("messages", { author: userName, avatar: userAvatar, content, color: el("color").value, uid, time: Date.now(), xPct, yPct, rot });
        }
        el("popup").close();
    } catch (error) {
        showError(error);
    }
    el("save").disabled = false;
};

function showError(error) {
    console.error(error);
    alert(error?.message === "NOT_OWNER" ? "你沒有權限修改這筆資料。" : "操作失敗，請檢查網路、Firebase 規則或權限。");
}

function append(box, tag, text) {
    const item = document.createElement(tag);
    item.textContent = text;
    box.appendChild(item);
    return item;
}

function getDaysLeft(dateStr) {
    const now = new Date();
    const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    return (Date.parse(dateStr) - today) / 86400000;
}

function drawNotes() {
    const board = el("notes");
    board.textContent = "";
    const keys = Object.keys(messages);
    if (!keys.length) {
        append(board, "div", "還沒有留言，貼上第一張便利貼吧！").className = "empty-notes";
        return;
    }

    keys.forEach(key => {
        const note = messages[key];
        if (typeof note?.xPct === "number" && typeof note?.yPct === "number" && !noteOffsets[key]) {
            noteOffsets[key] = { xPct: note.xPct, yPct: note.yPct, rot: typeof note.rot === "number" ? note.rot : 0 };
        }
    });
    saveNoteOffsetsLocal();

    keys.forEach((key, idx) => {
        const note = messages[key];
        const card = document.createElement("div");
        card.className = "sticky-mini " + (note.color || "yellow");
        const { xPct, yPct, rot } = getNotePosition(key, note, idx);
        card.style.left = xPct + "%";
        card.style.top = yPct + "%";
        card.style.transform = `translate3d(-50%, -50%, 0) rotate(${rot}deg)`;

        const topRow = document.createElement("div");
        topRow.className = "sticky-top";
        const av = document.createElement("span");
        av.className = "avatar-badge";
        renderAvatarInto(av, note.avatar);
        const au = document.createElement("span");
        au.className = "sticky-author";
        au.textContent = note.author;
        topRow.append(av, au);

        const pv = document.createElement("div");
        pv.className = "sticky-preview";
        pv.textContent = note.content;
        card.append(topRow, pv);

        attachDoorDrag(card, rot, (nx, ny) => {
            syncNotePosition(key, nx, ny, rot);
        }, () => openNoteModal(key));

        board.appendChild(card);
    });
}

function drawMagnets() {
    const layer = el("magnetLayer");
    layer.textContent = "";
    Object.entries(magnets).forEach(([key, m]) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "magnet-item";
        btn.textContent = m.emoji || "🧲";
        btn.style.left = (m.xPct ?? 50) + "%";
        btn.style.top = (m.yPct ?? 12) + "%";
        btn.style.transform = "translate3d(-50%, -50%, 0)";

        attachDoorDrag(
            btn,
            0,
            (nx, ny) => {
                magnets[key].xPct = nx;
                magnets[key].yPct = ny;
                localStorage.setItem("fridgeMagnets", JSON.stringify(magnets));
                if (database?.moveMagnet) database.moveMagnet(key, nx, ny).catch(() => {});
            },
            () => {
                pendingMagnetKey = key;
                el("magnetModalIcon").textContent = m.emoji || "🧲";
                el("magnetModal").showModal();
            }
        );

        layer.appendChild(btn);
    });
}

el("magnetRemoveCancel").onclick = () => {
    pendingMagnetKey = null;
    el("magnetModal").close();
};

el("magnetRemoveConfirm").onclick = async () => {
    if (!pendingMagnetKey) return;
    const key = pendingMagnetKey;
    pendingMagnetKey = null;
    el("magnetModal").close();
    if (database?.removeMagnet) await database.removeMagnet(key).catch(showError);
    else {
        delete magnets[key];
        localStorage.setItem("fridgeMagnets", JSON.stringify(magnets));
        drawMagnets();
    }
};

// 直接黏著游標拖曳：以初始 pointer 與元素中心的差值（dx/dy）計算，避免跳動
function attachDoorDrag(elem, rot, onDrop, onClick) {
    let moved = false;
    let startClientX = 0, startClientY = 0;
    let offsetX = 0, offsetY = 0;
    let finalXPct = null, finalYPct = null;

    elem.onpointerdown = e => {
        if (e.button !== 0 && e.pointerType === "mouse") return;
        moved = false;
        startClientX = e.clientX;
        startClientY = e.clientY;

        const elemRect = elem.getBoundingClientRect();
        const centerX = elemRect.left + elemRect.width / 2;
        const centerY = elemRect.top + elemRect.height / 2;
        offsetX = e.clientX - centerX;
        offsetY = e.clientY - centerY;
        finalXPct = null;
        finalYPct = null;

        elem.setPointerCapture(e.pointerId);
        elem.classList.add("dragging");
    };

    elem.onpointermove = e => {
        if (!elem.classList.contains("dragging")) return;
        if (Math.hypot(e.clientX - startClientX, e.clientY - startClientY) > 4) moved = true;

        const containerRect = el("outside").getBoundingClientRect();
        const targetCenterX = e.clientX - offsetX;
        const targetCenterY = e.clientY - offsetY;

        const clampedX = Math.max(containerRect.left + 20, Math.min(containerRect.right - 20, targetCenterX));
        const clampedY = Math.max(containerRect.top + 20, Math.min(containerRect.bottom - 20, targetCenterY));

        finalXPct = ((clampedX - containerRect.left) / containerRect.width) * 100;
        finalYPct = ((clampedY - containerRect.top) / containerRect.height) * 100;

        elem.style.left = finalXPct + "%";
        elem.style.top = finalYPct + "%";
        elem.style.transform = `translate3d(-50%, -50%, 0) rotate(${rot}deg)`;
    };

    const finishDrag = () => {
        if (!elem.classList.contains("dragging")) return;
        elem.classList.remove("dragging");
        if (!moved && onClick) { onClick(); return; }
        if (finalXPct !== null && finalYPct !== null) onDrop(finalXPct, finalYPct);
    };

    elem.onpointerup = finishDrag;
    elem.onpointercancel = finishDrag;
}

function openNoteModal(key) {
    const note = messages[key];
    if (!note) return;
    activeNoteKey = key;
    el("noteModalCard").className = "note-modal-card " + (note.color || "yellow");
    renderAvatarInto(el("noteModalAvatar"), note.avatar);
    el("noteModalAuthor").textContent = note.author;
    const d = new Date(note.time || Date.now());
    el("noteModalTime").textContent = `${d.getMonth() + 1}/${d.getDate()} ${d.toTimeString().slice(0, 5)}`;
    el("noteModalContent").textContent = note.content;
    const mine = isNoteOwner(note);
    el("noteModalEdit").hidden = !mine;
    el("noteModalDelete").hidden = !mine;
    el("noteModal").showModal();
}

el("noteModalClose").onclick = () => el("noteModal").close();
el("noteModalEdit").onclick = () => { const k = activeNoteKey; el("noteModal").close(); openNoteEditor(k); };
el("noteModalDelete").onclick = async () => {
    if (!activeNoteKey || !isNoteOwner(messages[activeNoteKey])) return;
    try {
        await database.remove("messages", activeNoteKey);
        delete noteOffsets[activeNoteKey];
        saveNoteOffsetsLocal();
        el("noteModal").close();
    } catch (error) { showError(error); }
};

function handleRequestsUpdate() {
    if (!uid) return;
    if (!el("askModal").open) {
        for (const [foodKey, foodRequests] of Object.entries(requests)) {
            const food = foods[foodKey];
            if (!food || !isFoodOwner(food)) continue;
            for (const [reqId, req] of Object.entries(foodRequests || {})) {
                if (req.status === "pending") {
                    pendingAsk = { foodKey, reqId, req };
                    renderAvatarInto(el("askModalAvatar"), req.requesterAvatar);
                    el("askModalText").textContent = `${req.requesterName} 詢問是否可以吃你的「${food.name}」（剩餘 ${food.count} 份）。若同意，食物編輯權限將轉移給對方。`;
                    el("askModal").showModal();
                    return;
                }
            }
        }
    }
    for (const [foodKey, foodRequests] of Object.entries(requests)) {
        for (const [reqId, req] of Object.entries(foodRequests || {})) {
            if (req.requesterUid !== uid) continue;
            if ((req.status === "approved" || req.status === "rejected") && !notifiedRequestIds.has(reqId)) {
                notifiedRequestIds.add(reqId);
                alert(req.status === "approved"
                    ? `${req.ownerName} 同意了！你現在已取得「${req.foodName}」的編輯權限。`
                    : `${req.ownerName} 不同意分享「${req.foodName}」。`);
            }
        }
    }
}

el("askApprove").onclick = async () => {
    if (!pendingAsk) return;
    const { foodKey, reqId, req } = pendingAsk;
    try {
        await database.approveAsk(foodKey, reqId, req);
        pendingAsk = null;
        el("askModal").close();
    } catch (error) { showError(error); }
};

el("askReject").onclick = async () => {
    if (!pendingAsk) return;
    const { foodKey, reqId } = pendingAsk;
    try {
        await database.rejectAsk(foodKey, reqId);
        pendingAsk = null;
        el("askModal").close();
    } catch (error) { showError(error); }
};

function drawFoods() {
    const entries = Object.entries(foods).map(([key, food]) => ({
        key, ...food, category: food.category || "other", days: getDaysLeft(food.date)
    }));

    el("statTotal").textContent = entries.length;
    el("statSoon").textContent = entries.filter(f => f.days > 0 && f.days <= 3).length;
    el("statLate").textContent = entries.filter(f => f.days <= 0).length;
    el("statShare").textContent = entries.filter(f => !!f.shareable).length;
    el("statMine").textContent = entries.filter(f => isFoodOwner(f)).length;
    el("statCleared").textContent = "本機已消耗 " + clearedCount + " 份";

    const cleanupList = el("cleanupList");
    cleanupList.textContent = "";
    const urgent = entries.filter(f => f.days <= 3).sort((a, b) => a.days - b.days);
    if (!urgent.length) append(cleanupList, "li", "目前沒有即期或已過期食物，冰箱很健康！");
    else urgent.forEach(f => append(cleanupList, "li", `${f.name}（${f.buyer} · ${f.days < 0 ? `已過期 ${Math.abs(f.days)} 天` : f.days === 0 ? "今天到期" : `剩 ${f.days} 天`}）`));

    let filtered = entries.filter(f => {
        if (activeFilter === "soon" && !(f.days > 0 && f.days <= 3)) return false;
        if (activeFilter === "late" && !(f.days <= 0)) return false;
        if (activeFilter === "share" && !f.shareable) return false;
        if (activeFilter === "mine" && !isFoodOwner(f)) return false;
        if (categoryFilter !== "all" && f.category !== categoryFilter) return false;
        if (searchQuery && !`${f.name} ${f.buyer}`.toLowerCase().includes(searchQuery)) return false;
        return true;
    });

    filtered.sort((a, b) => sortBy === "qty" ? b.count - a.count : sortBy === "name" ? a.name.localeCompare(b.name, "zh-Hant") : a.days - b.days);

    const list = el("foodList");
    list.textContent = "";
    if (!filtered.length) { append(list, "div", "目前沒有符合條件的食物").className = "food-meta"; return; }

    filtered.forEach((f, index) => {
        const card = document.createElement("div");
        card.className = "food-card" + (f.days <= 0 ? " late" : f.days <= 3 ? " soon" : "");
        card.style.animationDelay = Math.min(index * 35, 240) + "ms";

        const main = document.createElement("div");
        main.className = "food-main";
        const av = document.createElement("span");
        av.className = "avatar-badge";
        renderAvatarInto(av, f.avatar);
        main.appendChild(av);

        const info = document.createElement("div");
        const title = document.createElement("strong");
        title.textContent = `${CATEGORY_LABELS[f.category]?.split(" ")[0] || "📦"} ${f.name}`;
        info.appendChild(title);

        const ownerBadge = document.createElement("span");
        ownerBadge.className = "badge owner";
        ownerBadge.textContent = f.buyer;
        info.appendChild(ownerBadge);

        if (f.shareable) {
            const sb = document.createElement("span");
            sb.className = "badge share";
            sb.textContent = "自由取用";
            info.appendChild(sb);
        }

        const hint = f.days < 0 ? "已過期" : f.days === 0 ? "今天到期" : f.days === 1 ? "明天到期" : f.days <= 3 ? `剩 ${f.days} 天` : "新鮮";
        const db = document.createElement("span");
        db.className = "badge " + (f.days <= 0 ? "late" : f.days <= 3 ? "soon" : "owner");
        db.textContent = `${f.date} · ${hint}`;
        info.appendChild(db);

        const meta = document.createElement("div");
        meta.className = "food-meta";
        meta.textContent = `剩餘數量：${f.count} ｜ ${CATEGORY_LABELS[f.category] || "其他"}`;
        info.appendChild(meta);
        main.appendChild(info);

        const actions = document.createElement("div");
        actions.className = "food-actions";

        if (isFoodOwner(f)) {
            const minusBtn = document.createElement("button");
            minusBtn.textContent = "－1";
            minusBtn.onclick = () => {
                clearedCount++;
                localStorage.setItem("fridgeCleared", String(clearedCount));
                database.less(f.key).catch(showError);
            };
            const editBtn = document.createElement("button");
            editBtn.textContent = "編輯";
            editBtn.onclick = () => openFoodEditor(f.key);
            const delBtn = document.createElement("button");
            delBtn.textContent = "刪除";
            delBtn.onclick = () => { if (confirm("確定要刪除這項食物嗎？")) database.remove("foods", f.key).catch(showError); };
            actions.append(minusBtn, editBtn, delBtn);
        } else {
            const askBtn = document.createElement("button");
            askBtn.textContent = "我可以吃嗎？";
            askBtn.onclick = async () => {
                if (!isUserOnline(f.ownerUid)) {
                    return alert(`${f.buyer} 目前不在伺服器上，無法即時跳出詢問彈窗，請改用外門便利貼留言。`);
                }
                try {
                    await database.sendAsk(f.key, f);
                    alert(`已向 ${f.buyer} 發出詢問，等待對方回覆中。`);
                } catch (error) { showError(error); }
            };
            actions.appendChild(askBtn);
        }

        card.append(main, actions);
        list.appendChild(card);
    });
}

setInterval(drawFoods, 60000);
el("add").disabled = true;
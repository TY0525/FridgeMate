function el(id) {
    return document.getElementById(id);
}

const AVATARS = ["🐶", "🐱", "🐻", "🦊", "🐸", "🐧", "🍓", "🥛"];
const MAGNET_EMOJIS = ["🧲", "⭐", "🍓", "🥛", "🍀", "💛"];
const CATEGORY_LABELS = {
    dairy: "🥛 乳製品/飲料",
    veggie: "🥬 蔬果",
    meal: "🍱 熟食/便當",
    dessert: "🍮 點心/冷凍",
    other: "📦 其他"
};

let userName = localStorage.getItem("fridgeName") || "";
let userAvatar = localStorage.getItem("fridgeAvatar") || AVATARS[0];
let uid = "";
let opened = false;
let foods = {};
let messages = {};
let magnets = JSON.parse(localStorage.getItem("fridgeMagnets") || "{}");
let database;

let activeFilter = "all";
let searchQuery = "";
let categoryFilter = "all";
let sortBy = "expiry";
let clearedCount = Number(localStorage.getItem("fridgeCleared") || 0);
let activeNoteKey = null;

el("status").textContent = "正在準備冰箱…";

// 頭像選擇器
function renderAvatarPicker() {
    const box = el("loginAvatars");
    box.textContent = "";
    AVATARS.forEach(emo => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "avatar-option" + (emo === userAvatar ? " selected" : "");
        btn.textContent = emo;
        btn.onclick = () => {
            userAvatar = emo;
            renderAvatarPicker();
        };
        box.appendChild(btn);
    });
}
renderAvatarPicker();

function showBoard() {
    el("login").hidden = true;
    el("notes").hidden = false;
    el("magnetLayer").hidden = false;
    el("rename").hidden = false;
    el("rename").textContent = `${userAvatar} ${userName} · 修改設定`;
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
        if (!opened) {
            drawNotes();
            drawMagnets();
        } else {
            drawFoods();
        }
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
    showBoard();
};

el("rename").onclick = function() {
    el("inside").hidden = el("notes").hidden = el("magnetLayer").hidden = el("actions").hidden = el("rename").hidden = el("summaryBar").hidden = true;
    el("outside").hidden = el("login").hidden = el("back").hidden = false;
    el("nickname").value = userName;
    renderAvatarPicker();
    el("nickname").focus();
};

el("back").onclick = showBoard;
el("toggle").onclick = () => { opened = !opened; switchView(); };

// 新增磁鐵
el("addMagnet").onclick = async () => {
    const emoji = MAGNET_EMOJIS[Math.floor(Math.random() * MAGNET_EMOJIS.length)];
    const data = {
        emoji,
        xPct: 20 + Math.random() * 60,
        yPct: 12 + Math.random() * 65
    };
    if (database?.addMagnet) {
        await database.addMagnet(data).catch(showError);
    } else {
        magnets["m_" + Date.now()] = data;
        localStorage.setItem("fridgeMagnets", JSON.stringify(magnets));
        drawMagnets();
    }
};

// 摘要列篩選
document.querySelectorAll("#summaryBar .chip").forEach(btn => {
    btn.onclick = () => {
        activeFilter = btn.dataset.filter;
        document.querySelectorAll("#summaryBar .chip").forEach(b => b.classList.toggle("active", b === btn));
        if (!opened && activeFilter !== "all") {
            opened = true;
            switchView();
        } else {
            drawFoods();
        }
    };
});

el("searchFood").oninput = e => { searchQuery = e.target.value.trim().toLowerCase(); drawFoods(); };
el("categoryFilter").onchange = e => { categoryFilter = e.target.value; drawFoods(); };
el("sortFood").onchange = e => { sortBy = e.target.value; drawFoods(); };

// 新增表單
el("add").onclick = function() {
    el("editor").reset();
    el("foodFields").hidden = !opened;
    el("messageFields").hidden = opened;
    ["food", "qty", "expiry", "category", "shareable"].forEach(id => el(id).disabled = !opened);
    el("message").disabled = opened;
    el("heading").textContent = opened ? "新增食物" : "新增留言";
    el("author").textContent = `${userAvatar} ` + (opened ? "購買者：" : "留言者：") + userName;
    el("save").textContent = opened ? "確認新增" : "發布";
    el("popup").showModal();
};

el("cancel").onclick = () => el("popup").close();

el("editor").onsubmit = async function(event) {
    event.preventDefault();
    let data;
    if (opened) {
        const name = el("food").value.trim();
        const count = Number(el("qty").value);
        const date = el("expiry").value;
        const category = el("category").value;
        const shareable = el("shareable").checked;
        if (!name || !Number.isInteger(count) || count < 1 || !date) return alert("請完整填寫食物資料");
        data = { name, buyer: userName, avatar: userAvatar, ownerUid: uid, count, date, category, shareable };
    } else {
        const content = el("message").value.trim();
        if (!content) return alert("請輸入留言");
        const keys = Object.keys(messages);
        const xPct = 14 + ((keys.length * 19) % 68);
        const yPct = 24 + ((keys.length * 17) % 52);
        const rot = keys.length % 2 === 0 ? -3 : 3;
        data = { author: userName, avatar: userAvatar, content, color: el("color").value, uid, time: Date.now(), xPct, yPct, rot };
    }
    el("save").disabled = true;
    try {
        await database.add(opened ? "foods" : "messages", data);
        el("popup").close();
    } catch (error) {
        showError(error);
    }
    el("save").disabled = false;
};

function showError(error) {
    console.error(error);
    alert("操作失敗，請檢查網路、Firebase 規則或權限。");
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

// 便利貼：迷你卡片 + 整扇冰箱門自由拖曳 + 點開看詳情
function drawNotes() {
    const board = el("notes");
    board.textContent = "";
    const keys = Object.keys(messages);
    if (!keys.length) {
        append(board, "div", "還沒有留言，貼上第一張便利貼吧！").className = "empty-notes";
        return;
    }

    keys.forEach((key, idx) => {
        const note = messages[key];
        const card = document.createElement("div");
        card.className = "sticky-mini " + (note.color || "yellow");

        const xPct = typeof note.xPct === "number" ? note.xPct : (14 + (idx * 19) % 68);
        const yPct = typeof note.yPct === "number" ? note.yPct : (24 + (idx * 17) % 52);
        const rot = typeof note.rot === "number" ? note.rot : (idx % 2 === 0 ? -3 : 3);

        card.style.left = xPct + "%";
        card.style.top = yPct + "%";
        card.style.transform = `translate(-50%, -50%) rotate(${rot}deg)`;

        const topRow = document.createElement("div");
        topRow.className = "sticky-top";
        const av = document.createElement("span");
        av.className = "avatar-badge";
        av.textContent = note.avatar || "🙂";
        const au = document.createElement("span");
        au.className = "sticky-author";
        au.textContent = note.author;
        topRow.append(av, au);

        const pv = document.createElement("div");
        pv.className = "sticky-preview";
        pv.textContent = note.content;
        card.append(topRow, pv);

        attachDoorDrag(card, rot, (nx, ny) => {
            messages[key].xPct = nx;
            messages[key].yPct = ny;
            if (database?.moveNote) database.moveNote(key, nx, ny).catch(() => {});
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
        btn.style.transform = "translate(-50%, -50%)";

        attachDoorDrag(btn, 0, (nx, ny) => {
            magnets[key].xPct = nx;
            magnets[key].yPct = ny;
            localStorage.setItem("fridgeMagnets", JSON.stringify(magnets));
            if (database?.moveMagnet) database.moveMagnet(key, nx, ny).catch(() => {});
        }, null);

        layer.appendChild(btn);
    });
}

function attachDoorDrag(elem, rot, onDrop, onClick) {
    let moved = false;
    let startX = 0, startY = 0;

    elem.onpointerdown = e => {
        moved = false;
        startX = e.clientX;
        startY = e.clientY;
        elem.setPointerCapture(e.pointerId);
        elem.classList.add("dragging");
    };

    elem.onpointermove = e => {
        if (!elem.classList.contains("dragging")) return;
        const rect = el("outside").getBoundingClientRect();
        if (Math.hypot(e.clientX - startX, e.clientY - startY) > 6) moved = true;
        const xPct = Math.max(8, Math.min(92, ((e.clientX - rect.left) / rect.width) * 100));
        const yPct = Math.max(6, Math.min(92, ((e.clientY - rect.top) / rect.height) * 100));
        elem.style.left = xPct + "%";
        elem.style.top = yPct + "%";
        elem.style.transform = `translate(-50%, -50%) rotate(${rot}deg)`;
        elem.dataset.xPct = xPct;
        elem.dataset.yPct = yPct;
    };

    elem.onpointerup = () => {
        if (!elem.classList.contains("dragging")) return;
        elem.classList.remove("dragging");
        if (!moved && onClick) {
            onClick();
            return;
        }
        const nx = Number(elem.dataset.xPct);
        const ny = Number(elem.dataset.yPct);
        if (!Number.isNaN(nx) && !Number.isNaN(ny)) onDrop(nx, ny);
    };
}

function openNoteModal(key) {
    const note = messages[key];
    if (!note) return;
    activeNoteKey = key;
    el("noteModalCard").className = "note-modal-card " + (note.color || "yellow");
    el("noteModalAvatar").textContent = note.avatar || "🙂";
    el("noteModalAuthor").textContent = note.author;
    const d = new Date(note.time || Date.now());
    el("noteModalTime").textContent = `${d.getMonth() + 1}/${d.getDate()} ${d.toTimeString().slice(0, 5)}`;
    el("noteModalContent").textContent = note.content;
    el("noteModalDelete").hidden = note.uid !== uid;
    el("noteModal").showModal();
}

el("noteModalClose").onclick = () => el("noteModal").close();
el("noteModalDelete").onclick = async () => {
    if (!activeNoteKey) return;
    try {
        await database.remove("messages", activeNoteKey);
        el("noteModal").close();
    } catch (error) {
        showError(error);
    }
};

// 食物渲染（單一清單，無分區，每張卡片顯示頭像）
function drawFoods() {
    const entries = Object.entries(foods).map(([key, food]) => ({
        key,
        ...food,
        category: food.category || "other",
        days: getDaysLeft(food.date)
    }));

    el("statTotal").textContent = entries.length;
    el("statSoon").textContent = entries.filter(f => f.days > 0 && f.days <= 3).length;
    el("statLate").textContent = entries.filter(f => f.days <= 0).length;
    el("statShare").textContent = entries.filter(f => !!f.shareable).length;
    el("statMine").textContent = entries.filter(f => (f.ownerUid && f.ownerUid === uid) || (!f.ownerUid && f.buyer === userName)).length;
    el("statCleared").textContent = "本機已消耗 " + clearedCount + " 份";

    const cleanupList = el("cleanupList");
    cleanupList.textContent = "";
    const urgent = entries.filter(f => f.days <= 3).sort((a, b) => a.days - b.days);
    if (!urgent.length) {
        append(cleanupList, "li", "目前沒有即期或已過期食物，冰箱很健康！");
    } else {
        urgent.forEach(f => {
            const label = f.days < 0 ? `已過期 ${Math.abs(f.days)} 天` : f.days === 0 ? "今天到期" : `剩 ${f.days} 天`;
            append(cleanupList, "li", `${f.avatar || "🙂"} ${f.name}（${f.buyer} · ${label}）`);
        });
    }

    let filtered = entries.filter(f => {
        if (activeFilter === "soon" && !(f.days > 0 && f.days <= 3)) return false;
        if (activeFilter === "late" && !(f.days <= 0)) return false;
        if (activeFilter === "share" && !f.shareable) return false;
        if (activeFilter === "mine" && !((f.ownerUid && f.ownerUid === uid) || (!f.ownerUid && f.buyer === userName))) return false;
        if (categoryFilter !== "all" && f.category !== categoryFilter) return false;
        if (searchQuery && !`${f.name} ${f.buyer}`.toLowerCase().includes(searchQuery)) return false;
        return true;
    });

    filtered.sort((a, b) => {
        if (sortBy === "qty") return b.count - a.count;
        if (sortBy === "name") return a.name.localeCompare(b.name, "zh-Hant");
        return a.days - b.days;
    });

    const list = el("foodList");
    list.textContent = "";
    if (!filtered.length) {
        append(list, "div", "目前沒有符合條件的食物").className = "food-meta";
        return;
    }

    filtered.forEach(f => {
        const card = document.createElement("div");
        card.className = "food-card" + (f.days <= 0 ? " late" : f.days <= 3 ? " soon" : "");

        const main = document.createElement("div");
        main.className = "food-main";

        const av = document.createElement("span");
        av.className = "avatar-badge";
        av.textContent = f.avatar || "🙂";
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

        const minusBtn = document.createElement("button");
        minusBtn.textContent = "－1";
        minusBtn.onclick = () => {
            clearedCount++;
            localStorage.setItem("fridgeCleared", String(clearedCount));
            database.less(f.key).catch(showError);
        };
        actions.appendChild(minusBtn);

        const isOwner = (f.ownerUid && f.ownerUid === uid) || (!f.ownerUid && f.buyer === userName);
        if (!isOwner && !f.shareable) {
            const askBtn = document.createElement("button");
            askBtn.textContent = "我可以吃嗎？";
            askBtn.onclick = () => {
                opened = false;
                switchView();
                el("editor").reset();
                el("foodFields").hidden = true;
                el("messageFields").hidden = false;
                ["food", "qty", "expiry", "category", "shareable"].forEach(id => el(id).disabled = true);
                el("message").disabled = false;
                el("message").value = `嗨 ${f.buyer}，請問冰箱的「${f.name}」我可以吃嗎？`;
                el("heading").textContent = "詢問室友";
                el("author").textContent = `${userAvatar} 留言者：` + userName;
                el("save").textContent = "發布";
                el("popup").showModal();
            };
            actions.appendChild(askBtn);
        }

        const delBtn = document.createElement("button");
        delBtn.textContent = isOwner ? "刪除" : "清理";
        delBtn.onclick = () => {
            const msg = isOwner ? "確定要刪除這項食物嗎？" : `這項食物是「${f.buyer}」的，確定要清理移除嗎？`;
            if (confirm(msg)) database.remove("foods", f.key).catch(showError);
        };
        actions.appendChild(delBtn);

        card.append(main, actions);
        list.appendChild(card);
    });
}

setInterval(drawFoods, 60000);
el("add").disabled = true;
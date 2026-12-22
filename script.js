function el(id) {
    return document.getElementById(id);
}

let userName = localStorage.getItem("fridgeName") || "";
let uid = "";
let opened = false;
let foods = {};
let messages = {};
let database;

let activeFilter = "all";
let searchQuery = "";
let categoryFilter = "all";
let sortBy = "expiry";
let clearedCount = Number(localStorage.getItem("fridgeCleared") || 0);
let noteOffsets = JSON.parse(localStorage.getItem("fridgeNoteOffsets") || "{}");

const CATEGORY_LABELS = {
    dairy: "🥛 乳製品/飲料",
    veggie: "🥬 蔬果",
    meal: "🍱 熟食/便當",
    dessert: "🍮 點心/冷凍",
    other: "📦 其他"
};

el("status").textContent = "正在準備冰箱…";

function showBoard() {
    el("login").hidden = true;
    el("notes").hidden = false;
    el("rename").hidden = false;
    el("rename").textContent = userName + " · 修改名字";
    el("actions").hidden = false;
    el("summaryBar").hidden = false;
    switchView();
}

function switchView() {
    const stage = el("fridgeStage");
    stage.classList.add("is-opening");
    setTimeout(() => {
        el("outside").hidden = opened;
        el("inside").hidden = !opened;
        el("toggle").textContent = opened ? "關閉冰箱" : "打開冰箱";
        el("add").textContent = opened ? "＋ 新增食物" : "＋ 新增留言";
        drawFoods();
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
    showBoard();
};

el("rename").onclick = function() {
    el("inside").hidden = el("notes").hidden = el("actions").hidden = el("rename").hidden = el("summaryBar").hidden = true;
    el("outside").hidden = el("login").hidden = el("back").hidden = false;
    el("nickname").value = userName;
    el("nickname").focus();
};

el("back").onclick = showBoard;
el("toggle").onclick = function() {
    opened = !opened;
    switchView();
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
    ["food", "qty", "expiry", "zone", "category", "shareable"].forEach(id => el(id).disabled = !opened);
    el("message").disabled = opened;
    el("heading").textContent = opened ? "新增食物" : "新增留言";
    el("author").textContent = (opened ? "購買者：" : "留言者：") + userName;
    el("save").textContent = opened ? "確認新增" : "發布";
    el("popup").showModal();
};

el("cancel").onclick = function() { el("popup").close(); };

el("editor").onsubmit = async function(event) {
    event.preventDefault();
    let data;
    if (opened) {
        const name = el("food").value.trim();
        const count = Number(el("qty").value);
        const date = el("expiry").value;
        const zone = el("zone").value;
        const category = el("category").value;
        const shareable = el("shareable").checked;
        if (!name || !Number.isInteger(count) || count < 1 || !date) return alert("請完整填寫食物資料");
        data = { name, buyer: userName, ownerUid: uid, count, date, zone, category, shareable };
    } else {
        const content = el("message").value.trim();
        if (!content) return alert("請輸入留言");
        data = { author: userName, content, color: el("color").value, uid, time: Date.now() };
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

// 便利貼渲染 + 拖曳定位
function drawNotes() {
    const board = el("notes");
    board.textContent = "";
    const keys = Object.keys(messages).reverse();
    if (!keys.length) append(board, "p", "還沒有留言，貼上第一張便利貼吧！");

    keys.forEach((key, idx) => {
        const note = messages[key];
        const card = append(board, "article", "");
        card.className = note.color || "yellow";

        const saved = noteOffsets[key] || { x: 0, y: 0, rot: idx % 2 === 0 ? -1.4 : 1.4 };
        card.style.transform = `translate(${saved.x}px, ${saved.y}px) rotate(${saved.rot}deg)`;

        enableDrag(card, key, saved.rot);

        append(card, "b", note.author);
        append(card, "p", note.content);
        const d = new Date(note.time || Date.now());
        append(card, "small", (d.getMonth() + 1) + "/" + d.getDate() + " " + d.toTimeString().slice(0, 5));

        if (note.uid === uid) {
            append(card, "button", "刪除").onclick = () => database.remove("messages", key).catch(showError);
        }
    });
}

function enableDrag(card, key, rot) {
    let startX = 0, startY = 0, curX = noteOffsets[key]?.x || 0, curY = noteOffsets[key]?.y || 0;
    card.onpointerdown = e => {
        if (e.target.tagName === "BUTTON") return;
        card.setPointerCapture(e.pointerId);
        card.classList.add("dragging");
        startX = e.clientX - curX;
        startY = e.clientY - curY;
    };
    card.onpointermove = e => {
        if (!card.classList.contains("dragging")) return;
        curX = Math.max(-60, Math.min(60, e.clientX - startX));
        curY = Math.max(-60, Math.min(60, e.clientY - startY));
        card.style.transform = `translate(${curX}px, ${curY}px) rotate(${rot}deg)`;
    };
    card.onpointerup = () => {
        if (!card.classList.contains("dragging")) return;
        card.classList.remove("dragging");
        noteOffsets[key] = { x: curX, y: curY, rot };
        localStorage.setItem("fridgeNoteOffsets", JSON.stringify(noteOffsets));
    };
}

// 食物渲染、摘要統計、篩選排序、清冰箱清單
function drawFoods() {
    const entries = Object.entries(foods).map(([key, food]) => ({
        key,
        ...food,
        zone: food.zone || "fridge",
        category: food.category || "other",
        days: getDaysLeft(food.date)
    }));

    // 摘要統計
    const total = entries.length;
    const soon = entries.filter(f => f.days > 0 && f.days <= 3).length;
    const late = entries.filter(f => f.days <= 0).length;
    const share = entries.filter(f => !!f.shareable).length;
    const mine = entries.filter(f => (f.ownerUid && f.ownerUid === uid) || (!f.ownerUid && f.buyer === userName)).length;

    el("statTotal").textContent = total;
    el("statSoon").textContent = soon;
    el("statLate").textContent = late;
    el("statShare").textContent = share;
    el("statMine").textContent = mine;
    el("statCleared").textContent = "本機已消耗 " + clearedCount + " 份";

    // 清冰箱清單（<= 3 天或已過期）
    const cleanupList = el("cleanupList");
    cleanupList.textContent = "";
    const urgent = entries.filter(f => f.days <= 3).sort((a, b) => a.days - b.days);
    if (!urgent.length) {
        append(cleanupList, "li", "目前沒有即期或已過期食物，冰箱很健康！");
    } else {
        urgent.forEach(f => {
            const label = f.days < 0 ? `已過期 ${Math.abs(f.days)} 天` : f.days === 0 ? "今天到期" : `剩 ${f.days} 天`;
            append(cleanupList, "li", `${f.name}（${f.buyer} · ${label}）`);
        });
    }

    // 篩選與排序
    let filtered = entries.filter(f => {
        if (activeFilter === "soon" && !(f.days > 0 && f.days <= 3)) return false;
        if (activeFilter === "late" && !(f.days <= 0)) return false;
        if (activeFilter === "share" && !f.shareable) return false;
        if (activeFilter === "mine" && !((f.ownerUid && f.ownerUid === uid) || (!f.ownerUid && f.buyer === userName))) return false;
        if (categoryFilter !== "all" && f.category !== categoryFilter) return false;
        if (searchQuery) {
            const hay = `${f.name} ${f.buyer}`.toLowerCase();
            if (!hay.includes(searchQuery)) return false;
        }
        return true;
    });

    filtered.sort((a, b) => {
        if (sortBy === "qty") return b.count - a.count;
        if (sortBy === "name") return a.name.localeCompare(b.name, "zh-Hant");
        return a.days - b.days;
    });

    const zones = { fridge: el("zone-fridge"), freezer: el("zone-freezer"), produce: el("zone-produce") };
    const counts = { fridge: 0, freezer: 0, produce: 0 };
    Object.values(zones).forEach(z => z.textContent = "");

    filtered.forEach(f => {
        const container = zones[f.zone] || zones.fridge;
        counts[f.zone] = (counts[f.zone] || 0) + 1;

        const card = document.createElement("div");
        card.className = "food-card" + (f.days <= 0 ? " late" : f.days <= 3 ? " soon" : "");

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
                ["food", "qty", "expiry", "zone", "category", "shareable"].forEach(id => el(id).disabled = true);
                el("message").disabled = false;
                el("message").value = `嗨 ${f.buyer}，請問冰箱的「${f.name}」我可以吃嗎？`;
                el("heading").textContent = "詢問室友";
                el("author").textContent = "留言者：" + userName;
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

        card.append(info, actions);
        container.appendChild(card);
    });

    el("countFridge").textContent = counts.fridge;
    el("countFreezer").textContent = counts.freezer;
    el("countProduce").textContent = counts.produce;

    Object.entries(zones).forEach(([k, z]) => {
        if (!z.children.length) append(z, "div", "這一層目前沒有符合條件的食物").className = "food-meta";
    });
}

setInterval(drawFoods, 60000);
el("add").disabled = true;
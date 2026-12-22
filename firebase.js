const firebaseConfig = {
    apiKey: "AIzaSyD_osTGo2NH4LRhrH-qdqW3LxPMTmi4S78",
    authDomain: "fridgemate-1ed9e.firebaseapp.com",
    databaseURL: "https://fridgemate-1ed9e-default-rtdb.asia-southeast1.firebasedatabase.app",
    projectId: "fridgemate-1ed9e",
    appId: "1:547736910306:web:5be231fec7191f934b21bb"
};

function preview() {
    uid = "preview";
    const lists = { foods, messages };
    let id = 0;
    database = {
        async add(type, data) { lists[type]["p_" + (++id)] = data; drawFoods(); drawNotes(); },
        async updateFood(key, patch) { Object.assign(foods[key], patch); drawFoods(); },
        async updateNote(key, patch) { Object.assign(messages[key], patch); drawNotes(); },
        async remove(type, key) { delete lists[type][key]; drawFoods(); drawNotes(); },
        async less(key) { if (--foods[key].count === 0) delete foods[key]; drawFoods(); },
        async moveNote(key, xPct, yPct, rot) { if (messages[key]) Object.assign(messages[key], { xPct, yPct, rot }); },
        async addMagnet(data) { magnets["m_" + (++id)] = data; drawMagnets(); },
        async moveMagnet(key, xPct, yPct) { Object.assign(magnets[key], { xPct, yPct }); },
        async removeMagnet(key) { delete magnets[key]; drawMagnets(); },
        async sendAsk() { alert("單頁試用模式不支援跨裝置即時詢問。"); },
        async approveAsk() {},
        async rejectAsk() {},
        setPresence() {}
    };
    drawNotes(); drawMagnets(); drawFoods();
    el("status").textContent = "單頁試用中 · 便利貼位置已存本機";
    el("add").disabled = false;
}

async function connect() {
    const { initializeApp } = await import("https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js");
    const { getAuth, signInAnonymously } = await import("https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js");
    const { getDatabase, ref, push, remove, update, set, onValue, onDisconnect, runTransaction, serverTimestamp } =
        await import("https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js");

    const app = initializeApp(firebaseConfig);
    const login = await signInAnonymously(getAuth(app));
    uid = login.user.uid;
    const db = getDatabase(app);

    const myPresenceRef = ref(db, "presence/" + uid);
    const setPresence = (name, avatar) => {
        if (!name) return;
        const safeAvatar = typeof avatar === "string" && avatar.length <= 4096 ? avatar : "🙂";
        set(myPresenceRef, { name: name || "室友", avatar: safeAvatar, online: true, lastSeen: Date.now() }).catch(() => {});
        onDisconnect(myPresenceRef).update({ online: false, lastSeen: Date.now() }).catch(() => {});
    };

    database = {
        setPresence,
        add(type, data) {
            if (type === "messages") data.time = serverTimestamp();
            return push(ref(db, type), data);
        },
        updateFood(key, patch) { return update(ref(db, "foods/" + key), patch); },
        updateNote(key, patch) { return update(ref(db, "messages/" + key), patch); },
        remove(type, key) { return remove(ref(db, type + "/" + key)); },
        less(key) {
            return runTransaction(ref(db, "foods/" + key), food => {
                if (!food || food.ownerUid !== uid) return food;
                if (food.count <= 1) return null;
                food.count--;
                return food;
            });
        },
        moveNote(key, xPct, yPct, rot) { return update(ref(db, "messages/" + key), { xPct, yPct, rot }); },
        addMagnet(data) { return push(ref(db, "magnets"), data).catch(() => {}); },
        moveMagnet(key, xPct, yPct) { return update(ref(db, "magnets/" + key), { xPct, yPct }).catch(() => {}); },
        removeMagnet(key) { return remove(ref(db, "magnets/" + key)).catch(() => {}); },
        sendAsk(foodKey, food) {
            return push(ref(db, `requests/${foodKey}`), {
                foodName: food.name,
                ownerUid: food.ownerUid,
                ownerName: food.buyer,
                requesterUid: uid,
                requesterName: userName,
                requesterAvatar: typeof userAvatar === "string" && userAvatar.length <= 4096 ? userAvatar : "🙂",
                status: "pending",
                time: serverTimestamp()
            });
        },
        async approveAsk(foodKey, reqId, req) {
            await update(ref(db, "foods/" + foodKey), {
                ownerUid: req.requesterUid,
                buyer: req.requesterName,
                avatar: req.requesterAvatar || "🙂"
            });
            await update(ref(db, `requests/${foodKey}/${reqId}`), { status: "approved" });
        },
        rejectAsk(foodKey, reqId) {
            return update(ref(db, `requests/${foodKey}/${reqId}`), { status: "rejected" });
        }
    };

    if (userName) setPresence(userName, userAvatar);
    setInterval(() => { if (userName) setPresence(userName, userAvatar); }, 20000);

    let online = false, loadedFoods = false, loadedNotes = false;
    function ready() {
        if (readyFailed) return;
        const readyToUse = online && loadedFoods && loadedNotes;
        el("add").disabled = !readyToUse;
        el("status").textContent = readyToUse ? "已連線 · 即時同步中" : "等待 Firebase 連線與資料載入…";
    }

    onValue(ref(db, ".info/connected"), snap => { online = snap.val() === true; if (online && userName) setPresence(userName, userAvatar); ready(); });
    onValue(ref(db, "foods"), snap => { foods = snap.val() || {}; drawFoods(); handleRequestsUpdate(); loadedFoods = true; ready(); }, failed);
    onValue(ref(db, "messages"), snap => { messages = snap.val() || {}; drawNotes(); loadedNotes = true; ready(); }, failed);
    onValue(ref(db, "presence"), snap => { presence = snap.val() || {}; drawFoods(); }, () => {});
    onValue(ref(db, "requests"), snap => { requests = snap.val() || {}; handleRequestsUpdate(); }, () => {});
    onValue(ref(db, "magnets"), snap => {
        const val = snap.val();
        if (val) {
            magnets = val;
            localStorage.setItem("fridgeMagnets", JSON.stringify(magnets));
            drawMagnets();
        }
    }, () => {});
}

function failed(error) {
    readyFailed = true;
    console.error(error);
    el("status").textContent = error.code === "PERMISSION_DENIED"
        ? "資料庫拒絕存取，請確認已發布更新後的 database.rules.json。"
        : "同步失敗，請檢查網路及匿名登入後重新整理。";
    el("add").disabled = true;
}

let readyFailed = false;
if (!firebaseConfig.apiKey || !firebaseConfig.appId) preview();
else connect().catch(failed);
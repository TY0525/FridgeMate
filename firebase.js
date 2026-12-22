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
        async add(type, data) {
            lists[type][++id] = data;
            drawFoods();
            drawNotes();
        },
        async remove(type, key) {
            delete lists[type][key];
            drawFoods();
            drawNotes();
        },
        async less(key) {
            if (--foods[key].count === 0) delete foods[key];
            drawFoods();
        },
        async moveNote(key, xPct, yPct) {
            if (messages[key]) { messages[key].xPct = xPct; messages[key].yPct = yPct; }
        },
        async addMagnet(data) {
            magnets["m_" + (++id)] = data;
            drawMagnets();
        },
        async moveMagnet(key, xPct, yPct) {
            if (magnets[key]) { magnets[key].xPct = xPct; magnets[key].yPct = yPct; }
        }
    };
    drawNotes();
    drawMagnets();
    drawFoods();
    el("status").textContent = "單頁試用中 · 重新整理會清空資料";
    el("add").disabled = false;
}

async function connect() {
    const { initializeApp } = await import("https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js");
    const { getAuth, signInAnonymously } = await import("https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js");
    const { getDatabase, ref, push, remove, update, onValue, runTransaction, serverTimestamp } =
        await import("https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js");

    const app = initializeApp(firebaseConfig);
    const login = await signInAnonymously(getAuth(app));
    uid = login.user.uid;
    const db = getDatabase(app);

    database = {
        add(type, data) {
            if (type === "messages") data.time = serverTimestamp();
            return push(ref(db, type), data);
        },
        remove(type, key) {
            return remove(ref(db, type + "/" + key));
        },
        less(key) {
            return runTransaction(ref(db, "foods/" + key), function(food) {
                if (!food) return null;
                if (food.count <= 1) return null;
                food.count--;
                return food;
            });
        },
        moveNote(key, xPct, yPct) {
            return update(ref(db, "messages/" + key), { xPct, yPct }).catch(() => {});
        },
        addMagnet(data) {
            return push(ref(db, "magnets"), data).catch(() => {});
        },
        moveMagnet(key, xPct, yPct) {
            return update(ref(db, "magnets/" + key), { xPct, yPct }).catch(() => {});
        }
    };

    let online = false, loadedFoods = false, loadedNotes = false;
    function ready() {
        if (readyFailed) return;
        const readyToUse = online && loadedFoods && loadedNotes;
        el("add").disabled = !readyToUse;
        el("status").textContent = readyToUse ? "已連線 · 即時同步中" : "等待 Firebase 連線與資料載入…";
    }

    onValue(ref(db, ".info/connected"), snap => { online = snap.val() === true; ready(); });
    onValue(ref(db, "foods"), snap => { foods = snap.val() || {}; drawFoods(); loadedFoods = true; ready(); }, failed);
    onValue(ref(db, "messages"), snap => { messages = snap.val() || {}; drawNotes(); loadedNotes = true; ready(); }, failed);
    onValue(ref(db, "magnets"), snap => {
        const val = snap.val();
        if (val && Object.keys(val).length) {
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
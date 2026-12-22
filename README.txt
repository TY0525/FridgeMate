公共冰箱 Fridge Mate

一、開啟網站
解壓縮後用 VS Code 開啟 FridgeMate 資料夾。在擴充功能安裝 Ritwick Dey 的 Live Server，開啟 index.html，按右下角 Go Live。請使用現代瀏覽器並透過 HTTP 或 HTTPS 開啟，直接雙擊 HTML 可能被瀏覽器擋下模組。
輸入名字進入，外門可新增留言及刪除自己的便利貼。打開冰箱後可以新增食物、扣一份或確認刪除。右上角可以改名，之前的紀錄保留原名。
未設定時顯示「單頁試用中」，只有名字保存在 localStorage，重新整理會清空食物和留言。這個模式無法多人同步。

二、設定共用資料庫（由一位同學設定一次）
1. 登入 https://console.firebase.google.com/ ，建立這份作業專用的新專案。可略過 Analytics。
2. 在建構 Build → Authentication 按開始使用，在 Sign-in method 選 Anonymous 匿名，啟用並儲存。使用者不用填密碼。
3. 在 Build → Realtime Database 建立資料庫，選地區及鎖定模式。請確認選到 Realtime Database。複製「資料」頁上方的完整 https 資料庫網址，包含地區和網域。
4. 進入該資料庫的 Rules 規則頁，把 database.rules.json 的整份內容貼上取代新專案的預設規則，按 Publish 發布。僅將這個檔案放上網站不會套用規則。不要覆蓋其他專案的既有規則。
5. 回到專案總覽，按 </> 新增網頁應用程式，輸入 FridgeMate，完成註冊。可略過 Hosting。到專案設定 → 一般 → 您的應用程式 → SDK 設定選 Config。
6. 目前已填好 fridgemate-1ed9e 的網頁設定。使用此專案只需確認第 4 步的安全規則已發布。檢查 apiKey、authDomain、projectId、appId 都已填入。如果缺少 databaseURL，請在物件內加入 databaseURL: "第 3 步複製的網址", 並注意每個欄位間以逗號分隔。只使用 Web 設定，切勿上傳服務帳戶私鑰。
7. 存檔重新整理，應顯示「已連線 · 即時同步中」。新增一張便條，在資料庫的資料頁查看 messages。第一次新增食物才會出現 foods，最後一筆刪除後節點會消失。若出現同步失敗，按 F12 查看 Console，核對網址、匿名登入、規則和網路連線。

三、分享網址（GitHub Pages）
1. 先完成 Firebase 設定。在 GitHub 建立新的公開儲存庫，建立 README 以初始化 main 分支。
2. Add file → Upload files，上傳 FridgeMate 裡面的檔案及 images 資料夾，讓 index.html 直接位在儲存庫根目錄，按 Commit changes。不要只上傳 ZIP。
3. Settings → Pages → Build and deployment → Source 選 Deploy from a branch，選 main 和 /(root)，按 Save。
4. 等待部署完成，在 Pages 頁面按 Visit site，將該 HTTPS 網址分享給同學。更新時提交同名檔案，等網站重新發布。電腦的 localhost 網址不能給其他裝置使用。
5. 網站與原始碼公開，知道網址的人都能匿名加入、讀取留言、增減或刪除食物。匿名驗證只辨認瀏覽器身分，無法限制只有室友加入。請勿輸入敏感資料。換瀏覽器、換網域或清除網站資料後，即使同名也可能無法刪除原留言。

四、多人驗收（需連線，使用兩台裝置）
A 用電腦、B 用手機開同一部署網址，各自輸入名字。以下每一步都不重新整理。
1. A 新增粉色留言，B 應看到相同內容、時間及名字。B 改成同名仍看不到刪除鈕。A 刪除後 B 的留言也應消失。
2. A 開門時 B 應仍停在外門。B 再開門，A 新增 4 份布丁，B 應看到 4。B 扣一份，兩邊應為 3。A 和 B 同時各扣一次，應剩 1。再扣一次兩邊都應移除。
3. B 新增牛奶，A 按刪除再取消，兩邊都應保留。確認刪除後兩邊都應消失。
4. 分別輸入昨天、今天、明天、三天後、四天後，依序應為紅色已過期、紅色今天到期、橘色明天到期、橘色剩 3 天、一般深色。重新整理檢查資料及名字保留。

五、程式說明
index.html 放兩個冰箱區域及表單。style.css 畫門、把手、便利貼和層架。images/magnets.svg 是自製門上裝飾。
script.js 切換顯示、檢查表單、計算日期及建立畫面。firebase.js 用 CDN 載入 Firebase，onValue 監聽資料變化，push 新增，remove 刪除，runTransaction 同步扣除。database.rules.json 限制留言只能本人新增和刪除，已發布的留言無法修改。

參考文件
https://firebase.google.com/docs/auth/web/anonymous-auth
https://firebase.google.com/docs/database/web/read-and-write
https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site



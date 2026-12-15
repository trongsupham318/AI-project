<div align="center">

# ✋ Morse Hand

### Chạm tay, viết Morse — Nhận diện cử chỉ bàn tay qua webcam để nhập và giải mã mã Morse theo thời gian thực.

<br/>

![HTML5](https://img.shields.io/badge/HTML5-E34F26?style=for-the-badge&logo=html5&logoColor=white)
![CSS3](https://img.shields.io/badge/CSS3-1572B6?style=for-the-badge&logo=css3&logoColor=white)
![Vanilla JavaScript](https://img.shields.io/badge/Vanilla_JavaScript-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black)
![MediaPipe Hands](https://img.shields.io/badge/MediaPipe_Hands-0097A7?style=for-the-badge&logo=google&logoColor=white)
![k-NN](https://img.shields.io/badge/k--NN-k%3D5-c9f26b?style=for-the-badge&labelColor=17201c)
![A* Search](https://img.shields.io/badge/A*_Search-Levenshtein-ff7446?style=for-the-badge)

</div>

---

## 📖 Giới thiệu

**Morse Hand** là một ứng dụng web (*web application*) cho phép người dùng nhập mã Morse (*Morse code*) mà không cần bàn phím — chỉ bằng cử chỉ bàn tay trước webcam.

Ứng dụng sử dụng **MediaPipe Hands** để theo dõi 21 điểm mốc (*landmarks*) trên bàn tay theo thời gian thực (*real-time hand tracking*). Từ 21 điểm mốc đó, hệ thống trích xuất **vector đặc trưng** theo 1 trong 3 chế độ (`rel12` 12 chiều quan hệ, `canon42` / `canon63` trong hệ trục bàn tay) và phân loại cử chỉ bằng thuật toán **k-NN (k ≤ 5)** có trọng số nghịch đảo khoảng cách, từ đó suy ra tín hiệu chấm (`.`) hoặc gạch (`-`). Các tín hiệu được cộng dồn vào một bộ đệm (*buffer*); thuật toán **A\* Search** trên cây nhị phân Morse (heuristic = khoảng cách Levenshtein, có trọng số tần suất chữ/bigram) gợi ý **Top 3 ký tự gần nhất** và tự sửa lỗi khi chuỗi tín hiệu bị dư/thiếu. Đây là hai thuật toán cốt lõi của đồ án môn **Trí tuệ nhân tạo**, được cài đặt 100% bằng Vanilla JavaScript — không dùng thư viện ML ngoài MediaPipe.

Toàn bộ quá trình xử lý diễn ra ngay trên trình duyệt (*client-side*) — không cần backend, không cần cài đặt thư viện qua `npm`, chỉ cần mở trang web và cấp quyền camera.

### ✨ Tính năng chính

- 🎥 **Nhận diện bàn tay theo thời gian thực đến 60 FPS** — Yêu cầu webcam tối đa `60 FPS` ở độ phân giải `640×480`; tốc độ thực tế phụ thuộc camera, trình duyệt và hiệu năng thiết bị. MediaPipe dùng `modelComplexity: 0` để giảm độ trễ suy luận và theo dõi tối đa 1 bàn tay (`maxNumHands: 1`) với độ tin cậy phát hiện/theo dõi `0.7`.
- 🖐️ **4 ngón chức năng chạm ngón cái** — Mỗi lần một ngón chạm vào ngón cái là một lệnh: **ngón trỏ → dấu chấm**, **ngón giữa → dấu gạch**, **ngón áp út** (chạm → chốt từ, giữ → dấu cách), **ngón út** (chạm → xoá, giữ → clear). Không còn phải nắm/mở cả bàn tay, cũng không phải chờ cooldown.
- 🧠 **Phân loại cử chỉ bằng k-NN** — Chọn kiểu nhận diện ngay trên giao diện: `rel12` (12 chiều quan hệ: 4 tỉ lệ ngón cái–đầu ngón, 3 khoảng cách đầu ngón kề, 4 góc gập, độ mở ngón cái — bất biến xoay), `canon42` / `canon63` (chiếu landmark vào hệ trục bàn tay từ `lm0/lm5/lm17`, `canon63` dùng thêm trục z). `classifyWithKNN()` tìm các láng giềng gần nhất theo khoảng cách Euclidean và bỏ phiếu có trọng số `1/(d+ε)` cho 5 nhãn `index` / `middle` / `ring` / `pinky` / `neutral`.
- 💾 **Mẫu lưu dạng landmark thô** — Mỗi mẫu là `{label, lm, hand, aspect}` trong `localStorage` (`morseHand.knnSamples.v3`), vector được tính lại khi đổi kiểu nhận diện ⇒ **không phải thu lại mẫu** khi so sánh 3 kiểu.
- 🎓 **Luyện mẫu trực tiếp** — Năm nút `Lưu mẫu: Trỏ`, `Giữa`, `Áp út`, `Út`, `Chờ` kèm bộ đếm `x/3` và nút `Xóa mẫu`; dữ liệu lưu vào `localStorage` nên không mất khi tải lại trang. Cách nhận diện đã hiệu chỉnh chỉ bật khi **MỖI nhãn có ≥ 3 mẫu**; k hiệu dụng = `min(5, số mẫu ít nhất của một nhãn)`. Khi chưa đủ, hệ thống dùng **cách nhận diện cơ bản** và hiển thị rõ nhãn còn thiếu (ví dụ *"còn thiếu: Chờ×2, Út×1"*).
- 📱 **Bàn phím quét song song Morse** — Chuyển chế độ bằng công tắc **Morse / Bàn phím quét**; bảng quét 3 cấp **nhóm → ô → ký tự** với 4 ô lớn theo 4 ngón, breadcrumb, nháy ô vừa chọn và gợi ý chữ tiếp theo bằng **bigram** (bật/tắt được, mặc định bật). Giữ **Áp út** = dấu cách; giữ **Út** = quay lại 1 cấp (ở cấp 1 thì xoá 1 ký tự); tự về cấp 1 sau `8 giây` không thao tác. Bố cục mặc định là `alphabet`, có thể đổi sang `freq` bằng `?scanLayout=freq` mà không sửa logic.
- 📖 **Bảng mã Morse tích hợp, gọn trong khung giao diện** — Bảng A–Z, 0–9 và dấu câu sinh trực tiếp từ `MORSE`, đặt ngay trong thẻ giải mã để tra cứu đồng thời khi nhập; lưới co giãn theo màn hình, không cần cuộn riêng bảng. Ô khớp chính xác sáng màu `--lime`, ô cùng tiền tố viền `--orange`; tự đóng ở chế độ bàn phím quét.
- 🎨 **Giao diện làm mới** — Nền sáng xanh dịu, thẻ nội dung nổi khối, bố cục camera/giải mã cân đối và bảng Morse cô đọng ngay trong khu vực làm việc; tự chuyển thành một cột trên điện thoại.
- 🖱️ **Chế độ thử bằng chuột** — Bấm **Thử bằng chuột** hoặc mở `?demo=1` để dùng ứng dụng không cần webcam: phím `1–4` mô phỏng chạm 4 ngón, `Shift+3` / `Shift+4` mô phỏng giữ Áp út / Út; bấm chuột vào ô quét cũng là một lần chạm.
- 🔭 **A\* Search gợi ý & tự sửa lỗi** — `aStarMorseSearch()` duyệt cây nhị phân Morse với `f(n) = g(n) + h(n)` (`h` = Levenshtein). Kết quả xếp theo `distance + 0.6·charCost` (tần suất unigram/bigram từ danh sách ~350 từ tiếng Việt không dấu), nhưng **ký tự khớp chính xác (distance = 0) luôn hạng 1**. Top 3 ký tự hiện thành **chip bấm được**; nếu mã nhập không khớp từ điển, `commitLetter()` dùng Top 1 để sửa lỗi thay vì in ký tự `�`.
- 🔤 **Giải mã Morse đầy đủ A–Z, 0–9 và dấu câu** — `MORSE` có 40 ký tự, thêm `.` (`.-.-.-`), `,` (`--..--`), `?` (`..--..`), `!` (`-.-.--`); cây A* sâu tối đa 6 tín hiệu.
- ⏱️ **Máy trạng thái chạm (*tap / hold*)** — Một lệnh chỉ được phát ra khi trạng thái chạm **ổn định 2 khung hình** và **được nhả** trước đó, nên giữ nguyên tư thế không sinh lệnh lặp. Hai ngón phức tạp phân biệt *chạm* với *giữ* theo đúng một ngưỡng thời gian: **áp út** chạm → chốt từ, giữ `450ms` → dấu cách; **út** chạm → xoá, giữ `650ms` → clear (có thanh tiến trình). Không còn thao tác *chạm 2 lần* nên không phải canh nhịp gõ.
- 🦴 **Vẽ khung xương bàn tay trực tiếp lên Canvas** — Hiển thị các đường nối (*connectors*) và điểm mốc (*landmarks*) theo thời gian thực ngay trên khung hình camera (đã lật gương — *mirrored* — để thao tác tự nhiên).
- 🔔 **Phản hồi trạng thái trực quan (*live feedback*)** — Bảng **4 lệnh ngón** dưới khung hình sáng lên đúng ngón đang chạm ngón cái (viền cam + thanh giữ khi ngón út đang hold), thông báo nổi *"● chấm"*, *"↵ A"*, *"␣ dấu cách"*, *"🗑 clear"* trên khung hình, huy hiệu cử chỉ, tiếng *bíp* Web Audio cho từng lệnh và gợi ý tín hiệu gần nhất.
- 🎚️ **Độ nhạy chạm điều chỉnh được** — Thanh trượt `pinchGate` (`0.16`–`0.60`, lưu trong `localStorage`) đổi ngưỡng tỷ lệ khoảng cách để nhận là "đã chạm", phù hợp cả bàn tay to/nhỏ và người đeo nhẫn; có nút bật/tắt âm thanh.
- ✍️ **Nút dự phòng khi không dùng được camera** — **Chốt từ**, **Dấu cách**, **Xóa / lùi**, **Xóa tất cả** hoạt động độc lập với cử chỉ tay (cùng logic với 4 lệnh ngón).
- ♿ **Hỗ trợ tiếp cận (*accessibility*)** — Vùng văn bản đã giải mã dùng thuộc tính `aria-live="polite"` để trình đọc màn hình (*screen reader*) thông báo kết quả mới.
- 📱 **Giao diện đáp ứng (*responsive layout*)** — Bố cục lưới (*CSS Grid*) hai cột trên desktop tự chuyển thành một cột ở màn hình ≤ `720px`.

---

## 🆕 Cập nhật v3 (nhánh `feat/morse-v3`)

- **3 chế độ đặc trưng**: `rel12` (mặc định, bất biến xoay trong mặt phẳng ảnh), `canon42`, `canon63` — chọn ngay dưới mục **Luyện mẫu**, lựa chọn lưu trong `localStorage`. Mẫu lưu landmark thô nên **đổi kiểu nhận diện không phải thu lại mẫu**.
- **Điều kiện bật k-NN**: mỗi nhãn ≥ 3 mẫu; k hiệu dụng = `min(5, số mẫu ít nhất của một nhãn)`; nếu chỉ có dữ liệu v2 cũ, ứng dụng báo *"cần lưu lại mẫu"*.
- **A\* có tần suất**: thêm dấu câu `. , ? !`, `MAX_DEPTH = 6`, xếp hạng `distance + 0.6·(−log₁₀P)` từ unigram/bigram (Laplace α = 0,5) trên ~350 từ tiếng Việt không dấu; **mã khớp chính xác luôn hạng 1**.
- **Kiểm tra nhanh**: mở DevTools → chạy `__selfCheck()` **một lần** (bảng PASS/FAIL cho bất biến xoay 30°, A* exact/ambiguous/dấu câu, điều kiện mẫu, các ca bàn phím quét). Nút **Kiểm tra 5 giây** đo % khung hình khớp ngón mong đợi + confidence trung bình cho từng kiểu nhận diện.

**Quy trình kiểm tra thủ công (~5 phút):** bật camera → thu 3 mẫu/nhãn ở 3 góc roll (thẳng, nghiêng trái ~20°, nghiêng phải ~20°) → với mỗi kiểu nhận diện chạy *Kiểm tra 5 giây* cho trỏ + giữa theo roll ±45°, nghiêng lòng bàn tay ±30°, yaw nhẹ → giữ `rel12` nếu `canon63` không hơn rõ; gõ thử 1 từ ngắn kèm dấu câu để kiểm tra chip gợi ý.

---

## 🆕 Cập nhật Giai đoạn 2 (nhánh `feat/ban-phim-quet`)

- **Bàn phím quét chạy song song Morse** — `inputMode` (`morse` | `scan`) lưu trong `localStorage`; toàn bộ sự kiện ngón đi qua bộ định tuyến `handleFingerEvent(finger, kind)` → `morseHandle` / `scanHandle`, nên hành vi Morse cũ không đổi. Chuyển chế độ sẽ `cancelTouch()`, xoá bộ đệm Morse và reset bàn phím quét nhưng **giữ nguyên văn bản đã dịch**.
- **Bố cục quét là dữ liệu** — `SCAN_LAYOUTS` chứa `alphabet` (mặc định) và `freq`; đổi bố cục không phải sửa logic. Mỗi cấp có 4 ô lớn theo 4 ngón; ô 1 chữ chốt ngay, ô 2 chữ mở cấp 3 (Trỏ = chữ đầu, Giữa = chữ sau).
- **Cử chỉ quét** — chạm = chọn; giữ Áp út = dấu cách; giữ Út = quay lại 1 cấp, ở cấp 1 thì xoá 1 ký tự; **không có cử chỉ xoá tất cả** (chỉ dùng nút trên màn hình); tự về cấp 1 sau `SCAN_IDLE_MS = 8000`.
- **Gợi ý bigram** — công tắc **Gợi ý chữ tiếp theo** (mặc định bật) tô ô gợi ý bằng `--lime`; trạng thái lưu ở `morseHand.scanSuggest.v1`.
- **Giao diện** — khung camera cố định tỉ lệ `4:3` (không còn bị kéo dọc), phần hiệu chỉnh gom vào khối thu gọn; bảng mã Morse sinh từ `MORSE`; nhãn kỹ thuật đổi sang *Nhận diện cơ bản* / *Nhận diện đã hiệu chỉnh*, *Luyện mẫu*, *Kiểu nhận diện*, *Kiểm tra khi xoay tay*. Nút **? Hướng dẫn** mở hộp thoại 4 bước.
- **`__selfCheck` mở rộng** — kiểm tra thêm các ca bàn phím quét: `['index','ring'] → E`, `['index','index','index'] → A`, `['index','index','middle'] → B`, `['pinky','pinky'] → Z`, giữ Út ở cấp 2 → về cấp 1, giữ Út ở cấp 1 → xoá 1 ký tự, cùng các ca Morse cũ.

---

## ⚙️ Cách hoạt động

### 🔄 Luồng xử lý (*Processing Pipeline*)

```mermaid
flowchart LR
    A[Webcam 640×480<br/>getUserMedia] --> B[MediaPipe Hands<br/>21 landmarks]
    B --> C[extractFeatures<br/>rel12 / canon42 / canon63]
    C --> D{Mỗi nhãn ≥ 3 mẫu?}
    D -->|Không| E[fingerRatios<br/>hình học dự phòng]
    D -->|Có| F[classifyWithKNN<br/>Euclidean + trọng số 1/d]
    E --> G["index / middle / ring / pinky / neutral"]
    F --> G
    G --> H{Cổng hình học:<br/>tỷ lệ chạm nhỏ hơn ngưỡng?}
    H -->|Không| P[Không có lệnh]
    H -->|Có| I[Máy trạng thái chạm<br/>ổn định 2 khung + phải nhả]
    I --> J{Loại thao tác?}
    J -->|trỏ / giữa| K[Buffer mã Morse]
    J -->|áp út: chạm| L[Chốt từ]
    J -->|áp út: giữ 450ms| M["Chốt từ + dấu cách"]
    J -->|út: chạm| N[Xoá lùi 1 bước]
    J -->|út: giữ 650ms| O[Clear tất cả]
    K --> Q[aStarMorseSearch<br/>f = g + Levenshtein]
    Q --> R[Top 3 chip gợi ý]
    Q --> S{Mã khớp<br/>từ điển?}
    S -->|Có| T[Ký tự chính xác]
    S -->|Không| U[A* Top 1<br/>tự sửa lỗi]
    T --> V[Văn bản đã dịch]
    U --> V
```

### 🤚 Quy tắc cử chỉ (*Gesture Rules*)

**Nguyên tắc:** ngón cái là "nút" chung, 4 ngón còn lại là 4 phím chức năng. Mỗi lần một ngón **chạm vào đầu ngón cái** là một lệnh; nhấc ngón ra rồi chạm lại để phát lệnh tiếp theo.

| Ngón | Chạm ngón cái | Lệnh | Ghi chú kỹ thuật |
| :--- | :--- | :--- | :--- |
| 👆 **Ngón trỏ** (`lm[8]`) | 1 lần | Nhập dấu chấm **`.`** | Kích hoạt ngay khi chạm; k-NN nhãn `index` (hoặc hình học dự phòng) |
| 🖕 **Ngón giữa** (`lm[12]`) | 1 lần | Nhập dấu gạch **`-`** | Kích hoạt ngay khi chạm; k-NN nhãn `middle` |
| 💍 **Ngón áp út** (`lm[16]`) | **Chạm** (nhả trước `450ms`) | **Chốt từ** — dịch cụm chấm/gạch hiện tại thành 1 ký tự | Phát ra **lúc nhả ngón**; tra bảng `MORSE`, không khớp thì **A\* Top 1 tự sửa lỗi** |
| 💍 **Ngón áp út** | **Giữ ≥ `450ms`** | **Dấu cách** — chốt từ rồi thêm khoảng trắng | Kích hoạt **ngay khi đủ thời gian** (không cần nhả); nhả ngón sau đó không chốt thêm |
| 🤙 **Ngón út** (`lm[20]`) | **Chạm** (nhả trước `650ms`) | **Xoá** — lùi 1 tín hiệu trong bộ đệm; bộ đệm rỗng thì lùi 1 ký tự văn bản | Xảy ra **lúc nhả ngón** để phân biệt với thao tác giữ |
| 🤙 **Ngón út** | **Giữ ≥ `650ms`** | **Clear** — xoá toàn bộ văn bản + bộ đệm | Kích hoạt ngay khi đủ thời gian, có thanh tiến trình; nhả ngón sau đó không xoá thêm |
| 🖐️ **Trạng thái chờ (`neutral`)** | Không chạm | Không có lệnh | Bàn tay mở, hoặc ngón không chạm ngón cái |

**Nút dự phòng trên giao diện** (dùng khi không có camera):

| Nút | Kết quả |
| :--- | :--- |
| **"Chốt từ"** | Chốt ký tự hiện tại |
| **"Dấu cách"** | Chốt ký tự + khoảng trắng |
| **"Xóa / lùi"** | Lùi 1 tín hiệu (hoặc 1 ký tự) |
| **"Xóa tất cả"** | Xoá toàn bộ văn bản + bộ đệm |
| Thanh **"Độ nhạy chạm"** | Đổi ngưỡng `pinchGate`: `0.16` (rất nhạy) → `0.60` (khó kích hoạt), lưu trong `localStorage` |
| Nút **"Âm thanh"** | Bật/tắt tiếng bíp phản hồi (Web Audio) |

> 💡 **Mẹo sử dụng:** ngón trỏ và ngón giữa kích hoạt **ngay khi chạm**, nên hãy nhấc ngón ra khỏi ngón cái giữa hai tín hiệu — giữ nguyên tư thế chạm chỉ ghi **một** tín hiệu duy nhất. Với ngón áp út và ngón út, **cùng một ngón cho hai lệnh**: chỉ cần *chạm rồi nhấc* để lấy lệnh thứ nhất, hoặc *chạm và giữ* thêm khoảng nửa giây để lấy lệnh thứ hai — thanh tiến trình màu cam dưới bảng lệnh cho biết bạn đã giữ đủ lâu chưa.

> 🧠 **Vì sao k-NN vẫn là "bộ não" phân loại?** Cách đếm ngón cổ điển (`fingersUp()`) chỉ so sánh trục `y` nên sai khi xoay nghiêng tay hoặc đổi tay trái/phải, và **không thể** phát hiện "ngón nào đang chạm ngón cái" vì tư thế chạm không làm ngón duỗi ra. Đặc trưng `rel12` và canonical pose ở đây loại bỏ ảnh hưởng của **vị trí**, **khoảng cách camera** và **góc xoay** (khi xoay trong mặt phẳng ảnh, `rel12` bất biến tuyệt đối), nên k-NN (k ≤ 5) học trực tiếp 5 tư thế chạm từ chính bàn tay bạn. Ngoài ra mỗi quyết định của k-NN còn phải qua **cổng hình học** `r_i = ‖tip_cái − tip_i‖ / ‖cổ tay − khớp giữa‖`, nhờ vậy không thể phát lệnh khi bàn tay đang mở. Mẹo: thu mẫu ở **nhiều góc tay và khoảng cách camera khác nhau** để bộ phân loại bền vững hơn.

> 🎓 **Cách nhận diện cơ bản:** Khi chưa đủ `3` mẫu cho mỗi nhãn, ứng dụng vẫn chạy được bằng heuristic tỷ lệ khoảng cách (đã bất biến với góc nghiêng). Nhãn hiển thị ở góc phải thanh tiêu đề camera (`Nhận diện cơ bản` màu xám → `Nhận diện đã hiệu chỉnh` màu xanh `--lime`); dòng `#debugLine` dưới phần luyện mẫu hiện thêm kiểu nhận diện, tay trái/phải, nhãn, confidence và khoảng cách tới mẫu gần nhất.

---

## 🧠 Hai thuật toán cốt lõi (*AI Algorithms*)

### 1️⃣ k-NN — Nhận diện ngón nào đang chạm ngón cái

**Trích xuất đặc trưng** — `extractFeatures(landmarks, hand, mode)`:

| Chế độ | Công thức | Số chiều |
| :--- | :--- | :--- |
| `rel12` (mặc định) | 4 tỉ lệ `‖P4 − P{8,12,16,20}‖ / palm`, 3 khoảng cách đầu ngón kề (`8-12`, `12-16`, `16-20`) `/ palm`, 4 góc gập tại PIP (`acos / π`), độ mở ngón cái `‖P4 − P5‖ / palm` | 12 |
| `canon42` | `P_i' = P_i − P0`; `u = normalize(P5 − P0)`; `w = normalize((P17 − P0) − proj_u)`; chiếu mỗi điểm lên `(u, w)` rồi chia `d_max` | 42 |
| `canon63` | Như `canon42` nhưng thêm trục pháp tuyến `v = u × w`, dùng cả toạ độ `z` (cờ **Dùng z**) | 63 |

Mọi toạ độ được đưa về **cùng đơn vị** trước khi tính: `P = [x·aspect, y, z·aspect]` với `aspect = videoWidth / videoHeight`. Trục `w` bị lật khi `hand === FLIP_HAND` (`'Left'`) để tay trái/phải dùng chung một hệ quy chiếu.

**Phân loại** — `classifyWithKNN(landmarks)`:

> Đầu vào là 5 lớp thay vì 3: `index` (trỏ chạm cái), `middle` (giữa chạm cái), `ring` (áp út chạm cái), `pinky` (út chạm cái) và `neutral` (không chạm).

```
1. v ← extractFeatures(landmarks, hand, mode)                // rel12 / canon42 / canon63
2. nếu MỖI nhãn chưa đủ 3 mẫu  →  fingerRatios(landmarks)     // hình học dự phòng
3. d_i = ‖v − sample_i‖₂ = sqrt( Σ_j (v_j − s_ij)² )          // Euclidean
4. lấy k = min(5, số mẫu ít nhất của một nhãn) mẫu có d_i nhỏ nhất
5. w_i = 1 / (d_i + ε)                                       // trọng số nghịch đảo
   score[label] = Σ w_i  (với mọi láng giềng có nhãn đó)
6. nhãn = argmax score ;  confidence = score / Σ score
```

- **Nhãn:** `'index'` · `'middle'` · `'ring'` · `'pinky'` (đang chạm ngón cái) · `'neutral'` (không chạm).
- **Bộ phân loại k-NN dự phòng hình học** (khi chưa đủ `k` mẫu, hàm `fingerRatios()`): với từng ngón chức năng `i`, tính

  ```
  r_i = ‖tip_ngón_cái − tip_i‖  /  ‖cổ tay − khớp gốc ngón giữa‖
  ngón i "đang chạm"  ⇔  r_i < pinchGate · m_i
  ```

  trong đó `m_i` là hệ số "với tới" riêng của từng ngón (`1.00` trỏ · `1.05` giữa · `1.30` áp út · `1.60` út — ngón càng ngắn càng khó chạm tới ngón cái). Chia cho kích thước lòng bàn tay giúp `r_i` **bất biến với khoảng cách camera**; toạ độ `x` được nhân theo tỷ lệ khung hình để bù méo 4:3. Ngưỡng `pinchGate` chỉnh được bằng thanh trượt (**Độ nhạy chạm**).
- **Cổng hình học (*geometric gate*):** kết quả k-NN chỉ được chấp nhận nếu `r_label < 1.6 · ngưỡng` của ngón đó. Nhờ vậy bàn tay mở (không ngón nào gần ngón cái) **không bao giờ** phát lệnh, dù k-NN đoán sai. Khi k-NN đoán `neutral` nhưng hình học cho thấy một ngón chạm rất rõ (`r_i` nhỏ hơn 55% ngưỡng), hệ thống tin hình học.
- **Lưu trữ:** mỗi mẫu là `{ label, v: number[42] }`, tối đa 120 mẫu/nhãn, lưu tại khoá `morseHand.knnSamples.v2` trong `localStorage` (khoá `v2` vì bộ nhãn đã đổi từ `dot/dash/neutral` sang `index/middle/ring/pinky/neutral`). Mẫu được **cache trong bộ nhớ** để không phải `JSON.parse` ở mỗi khung hình.

### 2️⃣ A\* Search — Gợi ý & sửa lỗi mã Morse

Không gian trạng thái trên **cây nhị phân Morse**:

| Thành phần | Định nghĩa |
| :--- | :--- |
| Trạng thái | Chuỗi tín hiệu (tiền tố mã Morse), ví dụ `".-"` |
| Trạng thái đầu | `""` (gốc cây) |
| Sinh kế vị | Nối thêm `'.'` (nhánh trái) hoặc `'-'` (nhánh phải) |
| Độ sâu tối đa | `6` (mã dài nhất trong bảng: số & dấu câu có 6 tín hiệu) |
| Trạng thái đích | Node có khoá trong bảng `MORSE` (40 ký tự, gồm `. , ? !`) |

Hàm đánh giá:

```
f(n) = g(n) + h(n)
  g(n) = độ sâu của node n                        (chi phí thực đã đi)
  h(n) = levenshtein(n.code, code)                (ước lượng chi phí còn lại)
```

**Levenshtein** (quy hoạch động, bộ nhớ `O(n)`):

```
D[i][0] = i ;  D[0][j] = j
D[i][j] = min( D[i-1][j] + 1,                    // xoá
               D[i][j-1] + 1,                    // chèn
               D[i-1][j-1] + (a[i] ≠ b[j]) )     // thay thế
```

Ví dụ thực tế với `code = ".-...."` (dư 1 tín hiệu):

| Ứng viên | Mã | `h` (Levenshtein) | `g` | `f` |
| :--- | :--- | :--- | :--- | :--- |
| `5` | `.....` | 1 | 5 | 6 |
| `6` | `-....` | 1 | 5 | 6 |
| `L` | `.-..` | 2 | 4 | 6 |

→ Top 1 được dùng để **tự sửa lỗi** khi `commitLetter()` không tìm thấy mã chính xác; Top 3 hiện thành chip gợi ý dưới dòng `morseInput`.

### ⚙️ Máy trạng thái chạm (`updateTouch`)

Mỗi ngón là một "nút bấm" vật lý, nên cần lọc nhiễu và phân biệt 3 loại thao tác:

| Tham số | Giá trị | Ý nghĩa |
| :--- | :--- | :--- |
| `STABLE_FRAMES` | `2` | Trạng thái phải ổn định 2 khung hình liên tiếp mới được xác nhận (khử rung landmark) |
| `SIGNAL_GAP_MS` | `90` | Chống dội: hai tín hiệu liên tiếp cách nhau < 90ms bị bỏ qua |
| `HOLD_RING_MS` | `450` | Giữ ngón áp út đủ lâu ⇒ **dấu cách**; nhả sớm hơn ⇒ **chốt từ** (phát ra lúc nhả) |
| `HOLD_PINKY_MS` | `650` | Giữ ngón út đủ lâu ⇒ **clear**; nhả sớm hơn ⇒ **xoá 1 bước** (phát ra lúc nhả) |

Nguyên tắc "một lần chạm = một lệnh": lệnh chỉ phát khi ngón **đi từ `neutral` sang trạng thái chạm**, và muốn có lệnh tiếp theo thì phải **nhả ngón** (về `neutral`) trước. Giữ nguyên tư thế chạm không sinh lệnh lặp — đây là điều thay thế cho cơ chế cooldown `800ms` của phiên bản cũ, nhanh hơn nhiều vì cho phép gõ liên tiếp tuỳ ý.

Hàm `holdThreshold(finger)` trả về ngưỡng giữ của từng ngón (`0` với trỏ/giữa vì chúng kích hoạt ngay khi chạm), nên chỉ cần một nhánh code duy nhất phục vụ cả *chạm* lẫn *giữ* ở mọi ngón.

### ⚡ Tối ưu hiệu năng

- Camera được yêu cầu ở độ phân giải **640×480** và tối đa **60 FPS** (`frameRate: { ideal: 60, max: 60 }`, Camera Utils `fps: 60`). 60 FPS là mục tiêu; camera/trình duyệt có thể cung cấp thấp hơn nếu phần cứng không hỗ trợ.
- MediaPipe Hands đặt `modelComplexity: 0` (mô hình nhẹ) để giảm độ trễ xử lý và giúp bám tốc độ khung hình cao mượt hơn; `minDetectionConfidence` và `minTrackingConfidence` vẫn giữ ở `0.7`.
- `canvas.width` / `canvas.height` **chỉ được gán khi kích thước video thực sự thay đổi** (`lastCanvasW` / `lastCanvasH`). Gán lại hai thuộc tính này sẽ reset toàn bộ context 2D và gây tốn tài nguyên mỗi khung hình.
- A\* chỉ chạy khi chuỗi `code` thay đổi (trong `render()`), không chạy theo từng frame camera.
- Bộ mẫu k-NN được **cache trong bộ nhớ** (`sampleCache`) thay vì `JSON.parse` `localStorage` ở mỗi khung hình (~30 lần/giây).
- DOM chỉ được cập nhật khi giá trị **thực sự thay đổi** (huy hiệu, bảng lệnh ngón), tránh layout thrashing mỗi frame.

## 🛠️ Công nghệ sử dụng (*Tech Stack*)

| Công nghệ | Vai trò trong dự án |
| :--- | :--- |
| **HTML5** | Cấu trúc trang (`index.html`): thẻ `<video>` nhận luồng camera, `<canvas>` vẽ kết quả, bố cục *semantic* với `<main>`, `<section>`, `<aside>` |
| **CSS3** | Giao diện (`style.css`): CSS Custom Properties (*variables*), CSS Grid, Flexbox, `clamp()` cho *fluid typography*, Media Query `@media (max-width: 720px)` cho responsive, hiệu ứng lật gương `transform: scaleX(-1)` |
| **Vanilla JavaScript (ES6+)** | Toàn bộ logic (`app.js`): không framework, không bundler — dùng `async/await`, arrow function, optional chaining (`?.`), template literals |
| **[MediaPipe Hands](https://developers.google.com/mediapipe/solutions/vision/hand_landmarker)** (`@mediapipe/hands`) | Mô hình *machine learning* phát hiện và trích xuất 21 landmarks 3D của bàn tay từ từng khung hình; cấu hình `modelComplexity: 0` (mô hình nhẹ), `minDetectionConfidence: 0.7`, `minTrackingConfidence: 0.7`; file mô hình (`.wasm`, `.tflite`) được tải qua `locateFile` từ CDN jsDelivr |
| **[Camera Utils](https://www.npmjs.com/package/@mediapipe/camera_utils)** (`@mediapipe/camera_utils`) | Tiện ích `Camera` bơm khung hình từ `<video>` vào MediaPipe qua callback `onFrame`, mục tiêu 60 FPS ở độ phân giải 640×480 |
| **[Drawing Utils](https://www.npmjs.com/package/@mediapipe/drawing_utils)** (`@mediapipe/drawing_utils`) | Cung cấp `drawConnectors()` + `HAND_CONNECTIONS` và `drawLandmarks()` để vẽ khung xương (màu `#c9f26b`) và các điểm khớp (màu `#ff7446`) lên Canvas |
| **MediaDevices `getUserMedia`** (WebRTC / Media Capture API) | Yêu cầu quyền và mở luồng webcam trực tiếp từ trình duyệt: `facingMode: 'user'`, độ phân giải lý tưởng **640×480**, tốc độ khung hình lý tưởng/tối đa **60 FPS** (thiết bị có thể thương lượng mức thấp hơn), không thu âm (`audio: false`); có xử lý lỗi (*try/catch*) khi người dùng từ chối quyền |
| **HTML5 Canvas 2D API** | Bề mặt vẽ (*rendering surface*): đồng bộ kích thước theo `videoWidth`/`videoHeight`, vẽ khung hình gốc (`drawImage`) rồi chồng lớp khung xương lên trên theo từng frame |
| **Google Fonts** | Bộ đôi font chữ **Manrope** (nội dung) và **DM Mono** (hiển thị mã Morse/monospace) qua `@import` trong CSS |
| **Web Storage API (`localStorage`)** | Lưu bền bộ dữ liệu mẫu luyện (khoá `morseHand.knnSamples.v3`), ngưỡng độ nhạy chạm (`morseHand.pinchGate.v1`), tuỳ chọn âm thanh (`morseHand.sound.v1`), chế độ nhập (`morseHand.inputMode.v1`) và công tắc gợi ý bigram (`morseHand.scanSuggest.v1`) |
| **Web Audio API** | Phát tiếng bíp phản hồi cho từng lệnh (`AudioContext` + `OscillatorNode` + `GainNode`), tần số khác nhau cho chấm / gạch / chốt từ / xoá / clear |
| **Thuật toán tự cài đặt** | **k-NN** (Euclidean ℝ⁴² + bỏ phiếu trọng số nghịch đảo khoảng cách) và **A\*** (cây nhị phân Morse + heuristic Levenshtein) — 100% Vanilla JS, không thư viện ML |

> 📦 Cả ba thư viện MediaPipe đều được nạp trực tiếp từ CDN (`cdn.jsdelivr.net`) bằng thẻ `<script>` — dự án **không có** `package.json` và không cần bước build (*zero-build setup*).

---

## 🚀 Hướng dẫn cài đặt & chạy dự án (*Local Setup*)

### Yêu cầu tiên quyết (*Prerequisites*)

- Một trình duyệt hiện đại có hỗ trợ `getUserMedia` và WebAssembly (khuyến nghị **Google Chrome** hoặc **Microsoft Edge** bản mới nhất).
- Webcam (tích hợp hoặc USB).
- Kết nối Internet trong lần tải đầu tiên (để tải thư viện MediaPipe, mô hình nhận diện tay và Google Fonts từ CDN).

### ⚠️ Lưu ý quan trọng về quyền Webcam

> Trình duyệt **chỉ cho phép truy cập webcam trong *secure context*** — tức là trang web phải được phục vụ qua **`https://`** hoặc **`http://localhost`**.
>
> ❌ Mở file trực tiếp bằng giao thức `file://` (nhấp đúp vào `index.html`) sẽ bị trình duyệt chặn quyền camera và ứng dụng không hoạt động.
>
> ✅ Hãy chạy một trong các cách dưới đây để phục vụ dự án qua `localhost`.

### Cách 1: VS Code Live Server (khuyến nghị cho người mới)

1. Mở thư mục dự án bằng **Visual Studio Code**.
2. Cài extension **Live Server** (tác giả: Ritwick Dey) từ Marketplace.
3. Nhấn chuột phải vào `index.html` → **Open with Live Server** (hoặc nhấn nút **Go Live** ở góc dưới-phải).
4. Trình duyệt tự mở tại `http://localhost:5500` (cổng mặc định). Nhấn **"Bật camera"** và cho phép quyền truy cập webcam.

### Cách 2: Python `http.server`

```bash
# Di chuyển vào thư mục dự án
cd morse-hand

# Python 3
python -m http.server 8000
```

Sau đó mở trình duyệt và truy cập: **http://localhost:8000**

### Cách 3: Node.js với `serve`

```bash
# Di chuyển vào thư mục dự án
cd morse-hand

# Chạy trực tiếp không cần cài đặt
npx serve .
```

Sau đó mở trình duyệt tại địa chỉ được hiển thị trên terminal (mặc định: **http://localhost:3000**).

### Bắt đầu sử dụng

1. Nhấn nút **"Bật camera"** và cấp quyền webcam khi trình duyệt yêu cầu.
2. Đưa **một bàn tay** vào khung hình, lòng bàn tay hướng vào camera. Huy hiệu góc dưới hiển thị *"Sẵn sàng · chạm ngón cái"* khi đã thấy tay.
3. Chạm **ngón trỏ** vào đầu ngón cái → thêm `.` ; chạm **ngón giữa** vào ngón cái → thêm `-`. Nhấc ngón ra giữa hai tín hiệu.
4. Chạm **ngón áp út** vào ngón cái rồi nhấc ra để chốt từ; **chạm và giữ** khoảng `0,45 giây` để chốt từ + thêm dấu cách.
5. Chạm **ngón út** vào ngón cái **1 lần** để xoá lùi; **giữ** ngón út khoảng `0,65 giây` để xoá toàn bộ (clear).
6. Muốn nhập bằng bàn phím quét: bấm công tắc **Bàn phím quét** → chạm ngón để chọn **nhóm → ô → ký tự**; giữ **Áp út** để thêm dấu cách, giữ **Út** để quay lại một cấp. Văn bản đã dịch được giữ nguyên khi đổi chế độ.
7. Không có webcam: bấm **Thử bằng chuột** hoặc mở `?demo=1`; dùng phím `1–4` và `Shift+3` / `Shift+4`.
8. Nếu thao tác chưa "ăn", kéo thanh **Độ nhạy chạm** lên (giá trị lớn hơn = dễ kích hoạt hơn) hoặc lưu thêm mẫu trong mục **Hiệu chỉnh nhận diện → Luyện mẫu**.

---

## 📁 Cấu trúc thư mục (*Project Structure*)

```text
morse-hand/
│
├── index.html    # Cấu trúc giao diện & nạp thư viện qua CDN
├── style.css     # Toàn bộ định dạng giao diện (layout, responsive, theme)
├── app.js        # k-NN + A* + MediaPipe + logic giải mã Morse & sự kiện UI
└── README.md     # Tài liệu dự án (file này)
```

| File | Vai trò chi tiết |
| :--- | :--- |
| `index.html` | Khai báo khung giao diện gồm: **Hero** (tiêu đề/giới thiệu + nút *? Hướng dẫn*), **Workspace** (thẻ camera chứa `<video>` + `<canvas>` + huy hiệu cử chỉ + bảng quét, và thẻ *decoder* hiển thị bản dịch, mã đang nhập, gợi ý, bàn phím quét cùng các nút thao tác), **Bảng mã Morse** (thu gọn/mở), **Guide** (4 thẻ cử chỉ nhanh) và `<dialog>` hướng dẫn 4 bước. Nạp 3 thư viện MediaPipe (`camera_utils`, `drawing_utils`, `hands`) từ CDN jsDelivr và `app.js` ở cuối `<body>`. |
| `style.css` | Định nghĩa design tokens qua CSS variables (`--ink`, `--paper`, `--lime`, `--orange`...), hệ thống layout Grid/Flexbox, trạng thái chấm "live" đổi màu cam kèm vòng sáng khi camera bật, hiệu ứng gương cho video/canvas, và breakpoint responsive tại `720px`. |
| `app.js` | "Bộ não" của ứng dụng, tổ chức thành các phần có comment toán học: **(0)** bảng `MORSE` + DOM + hằng số thời gian, **(1)** nhận diện chạm: `getAspect()`, `toUnits()`, `handBasis()`, `extractCanonical()`, `extractRelational()`, `extractFeatures()`, `euclideanDistance()`, `fingerRatios()`, `classifyWithKNN()`, `detectTouchTarget()` (k-NN + cổng hình học), `labelsReady()`, `addSample()`, `sampleVectors()`, **(2)** A\*: `levenshtein()`, mô hình unigram/bigram (`letterProbability()`, `prevChar()`, `charCost()`), `aStarMorseSearch()`, **(3)** máy trạng thái chạm & bộ đệm: `updateTouch()`, `beginTouch()`, `endTouch()`, `deleteLast()`, `clearAll()`, `pushLetter()`, `render()`, `renderSuggestions()`, **(3B)** bộ định tuyến `handleFingerEvent()` và bàn phím quét: `scanNextState()`, `applyScanResult()`, `renderScan()`, `setInputMode()`, `checkScanIdle()`, `buildMorseChart()`, `renderMorseChart()`, **(4)** MediaPipe/Canvas/Camera: `onResults()`, `startCamera()` (640×480), `__selfCheck()`, **(5)** gắn sự kiện + độ nhạy chạm + kiểu nhận diện + luyện mẫu + kiểm tra xoay + âm thanh + hướng dẫn + demo. |

---

## 🗺️ Định hướng phát triển (*Roadmap*)

Các tính năng dưới đây **chưa có** trong phiên bản hiện tại và được đề xuất cho các bản nâng cấp tiếp theo:

- [ ] ⏲️ **Tự động chốt chữ theo thời gian chờ (*auto-commit*)** — Tự động gọi `commitLetter()` sau một khoảng im lặng (ví dụ 1.5 giây không có tín hiệu mới), và tự thêm dấu cách sau khoảng chờ dài hơn, giúp nhập liệu rảnh tay hoàn toàn.
- [x] 🔊 **Âm thanh bíp Morse qua Web Audio API** — Phát tiếng *beep* ngắn cho dấu chấm và dài cho dấu gạch bằng `AudioContext` + `OscillatorNode`, kèm nút bật/tắt âm lượng.
- [x] 📖 **Bảng tra cứu ký tự Morse (*cheat sheet*)** — Bảng A–Z, 0–9 và dấu câu ngay trên giao diện, sáng ô theo tiền tố đang gõ để tra cứu nhanh mà không cần rời trang.
- [ ] 🧪 **Đánh giá mô hình k-NN** — hiển thị ma trận nhầm lẫn (*confusion matrix*) và độ chính xác trên tập kiểm thử tách riêng, phục vụ phần thực nghiệm của báo cáo.
- [x] 🤟 **4 ngón chức năng chạm ngón cái** — Trỏ = chấm, giữa = gạch, áp út = chốt từ (chạm) / dấu cách (giữ), út = xoá (chạm) / clear (giữ). Thao tác hoàn toàn bằng tay, không cần nhấn nút.
- [ ] 👐 **Hỗ trợ nhận diện hai tay (*multi-hand tracking*)** — Tăng `maxNumHands` lên 2 và phân biệt tay trái/phải để gán chức năng riêng cho từng tay.
- [x] 🎯 **Phân biệt chạm / giữ (*tap · hold*)** — Cùng một ngón cho hai lệnh nhờ thời lượng giữ: áp út chạm = chốt từ, giữ `450ms` = dấu cách; út chạm = xoá, giữ `650ms` = clear. Có thanh tiến trình trực quan báo đã giữ đủ lâu chưa.
- [ ] 📝 **Chế độ luyện tập (*practice mode*) & kiểm tra** — Sinh ký tự ngẫu nhiên, chấm điểm độ chính xác và tốc độ nhập Morse của người dùng.
- [ ] 💾 **Lưu & chia sẻ kết quả** — Nút sao chép (*copy to clipboard*), tải văn bản đã dịch xuống dạng file `.txt`, và lưu lịch sử phiên làm việc vào `localStorage`.
- [ ] 🌗 **Chế độ sáng/tối (*dark mode*) & đa ngôn ngữ (*i18n*)** — Cho phép chuyển đổi theme và chuyển giao diện Việt/Anh.

---

<div align="center">

**Morse Hand** — *Khi đôi tay thay lời muốn nói.* 🤟

</div>

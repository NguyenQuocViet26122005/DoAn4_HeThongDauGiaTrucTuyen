# Hỗ trợ đăng bán và kiểm duyệt

Ba chức năng nằm trong form sản phẩm, trang duyệt và form tạo phiên; không có chatbot chính sách.

## Kiểm duyệt tin (luôn hoạt động)

- `POST /api/listing-support/products/:id/review`, body `{ "dung_ai": false }`.
- Chỉ chủ sản phẩm hoặc Admin được xem. Cảnh báo liên hệ, email, URL, cam kết xác thực tuyệt đối và ảnh trùng/gần giống của người bán khác.
- Dấu vân tay SHA-256 và dHash tính tại upload; cache cạnh ảnh, không thêm bảng/cột. Ảnh cũ tính khi rà soát. Ảnh ngoài hệ thống/không đọc được được báo chưa đối chiếu, không suy diễn là đã kiểm tra sạch.
- dHash là tín hiệu tương đồng, có thể dương/âm giả. Ảnh cắt, xoay hoặc thay nhiều có thể không được phát hiện. Không tự từ chối hoặc kết luận gian lận.
- Người bán thấy cảnh báo khi gửi duyệt và có thể quay lại sửa hoặc vẫn gửi cho Admin xét. Admin có danh sách cảnh báo, tự quyết định.
- `dung_ai:true` gửi tiêu đề, mô tả, tên danh mục, thuộc tính. Mặc định **không gửi ảnh**. Muốn AI xem ảnh: gọi `POST /api/listing-support/products/:id/review-photos` để máy chủ che chữ tối đa 3 ảnh (bỏ EXIF/GPS) và trả `{ma,anh,thong_bao}`, người dùng xem lại rồi mới gọi `review` với `{dung_ai:true, ma_anh:ma}`. Mã chỉ dùng cho đúng tài khoản và đúng sản phẩm, hết hạn sau 10 phút; AI nhận đúng bản ảnh đã xem. Không gửi tài khoản, đơn, tiền, giá tối đa hay bằng chứng. Nội dung có dấu hiệu liên hệ/địa chỉ (kể cả số viết bằng chữ hoặc xen chữ với chữ số, email viết `[at]`, `[dot]`, “a còng”, “chấm”) bị chặn trước khi gọi AI. Bộ lọc là heuristic, nên không nhập thông tin cá nhân vào các trường công khai.
- AI chỉ trả năm mã: liên hệ viết lách, mâu thuẫn thuộc tính, sai danh mục, ảnh không khớp danh mục, ảnh không khớp mô tả/thuộc tính; không tự duyệt và không đánh giá thật/giả. Khi không gửi ảnh, khuôn và yêu cầu chỉ còn ba mã về chữ nên AI không thể nhận xét ảnh không tồn tại. Riêng mã liên hệ, AI phải trích nguyên văn câu chỉ cách liên lạc (`cau_lien_he`); máy chủ bỏ mã này nếu câu trích không có thật trong tin. `anh_ai_da_xem` cho biết số ảnh AI đã xem. Yêu cầu gửi AI giải thích từng mã và nói rõ tin bình thường thì trả mảng rỗng; nếu chỉ đưa tên mã, Nemotron báo nhầm cả tin sạch (đo ngày 23/12/2026 trên 14 tin mẫu chỉ có chữ: 3/14 đúng trước khi sửa, 14/14 sau khi sửa). Bài đo độc lập 16 tin sau đó đúng 14/16, trong đó tin có hai lỗi hay bị thêm nhầm mã liên hệ; từ khi bắt trích câu, 9 tin khó (gồm loại này) đúng 27/27 lượt. Đây là bộ mẫu nhỏ, AI vẫn có thể sai nên Admin quyết định cuối cùng.
- Mã cảnh báo AI của lần rà soát gần nhất được ghi nhật ký `AI_RA_SOAT_TIN` (chỉ mã và số ảnh). Khi Admin duyệt/từ chối, nhật ký duyệt ghi thêm mã cảnh báo cơ bản lúc quyết định và mã AI gần nhất để đo độ chính xác; không thay đổi quyết định.
- Giao diện tính cả cảnh báo cơ bản lẫn cảnh báo AI khi hiển thị mức cảnh báo. Khi hồ sơ đã lưu được cập nhật, kết quả rà soát cũ được xóa để đối chiếu lại bản mới.

## Gợi ý hồ sơ từ ảnh (cần khóa API)

- `GET /api/listing-support/status` trả `{ai_san_sang, nha_cung_cap, con_luot_hom_nay}`; yêu cầu đăng nhập. `nha_cung_cap` là `NVIDIA`, `OpenAI` hoặc null; giao diện dùng tên này trong ô đồng ý gửi ảnh.
- `POST /api/listing-support/photos/prepare`: multipart trường `photos`, 3–5 ảnh JPEG/PNG/WebP, tối đa 5 MB/ảnh. Chỉ người bán đã xác minh.
- Máy chủ dùng Sharp xoay ảnh, giảm kích thước, loại EXIF/GPS; Tesseract chạy tại máy chủ với dữ liệu eng/vie cài qua npm, che các dòng trông giống chữ thật: có từ từ hai ký tự đạt độ tin cậy OCR từ 50, hoặc giống số điện thoại/email dù đọc kém. Các dòng còn lại coi là vân, hoa văn đọc nhầm và không che, vì che hết thì mất trung bình khoảng 35% ảnh sản phẩm (đo trên 8 ảnh demo ngày 23/12/2026; quy tắc mới còn khoảng 16%). Đánh đổi: chữ in đè trực tiếp lên ảnh dễ lọt hơn. Bài đo độc lập trên 40 dòng liên hệ giả: chữ thường trên nền trắng che kín 4/4, chữ đè lên ảnh 9/16, chữ nghiêng 6/14, tổng 24/40. Vì vậy bước người dùng xem lại ảnh là bắt buộc, OCR chỉ hỗ trợ. Không gửi ảnh lên AI trong bước chuẩn bị.
- Trả `{ma,anh,thong_bao}` để người bán xem trước. Nếu chữ còn sót, người bán phải hủy/chọn ảnh đã cắt bỏ thông tin. OCR không đảm bảo nhận mọi chữ, đặc biệt chữ viết tay, rất nhỏ, mờ; không dùng ảnh người, giấy tờ hoặc cảnh có địa chỉ.
- Bản xem trước lưu tạm trong RAM tối đa 10 phút, thuộc riêng tài khoản, mỗi người giữ tối đa 2 bản (bản mới đẩy bản cũ nhất của chính họ), toàn máy chủ tối đa 30 bản. Rà soát thành công, chọn “Không gửi ảnh”, đổi ảnh hoặc điền gợi ý vào form thì bản xem được bỏ ngay (`DELETE /api/listing-support/photos/:ma`); AI lỗi thì giữ lại để thử tiếp; mỗi máy chủ xử lý OCR một yêu cầu một lúc. Không ghi ảnh gốc vào kho sản phẩm.
- `POST /api/listing-support/photos/suggest`: `{ma,ghi_chu,xac_nhan_anh_an_toan:true}`. Chỉ sau xác nhận mới gửi ảnh đã che và ghi chú đến nhà cung cấp AI đang cấu hình.
- AI gợi ý danh mục trong danh sách thật; tiêu đề, tình trạng, mô tả có thể null. Thuộc tính không thuộc danh mục/không đúng kiểu hoặc lựa chọn bị loại. Serial, nguồn gốc, năm mua/sản xuất, phụ kiện cần người bán tự xác nhận; không suy đoán qua ảnh.
- Ghi chú đầu vào vẫn dò cả liên hệ và địa chỉ. Kết quả gợi ý chỉ dò liên hệ (số điện thoại, số viết bằng chữ, email, liên kết) trong từng giá trị chuỗi; không dò địa chỉ. Mô tả gợi ý tối đa 1500 ký tự. Mọi thuộc tính kiểu `NGAY` đều bị bỏ; giá trị `DUNG_SAI` được kiểm tra rồi chuẩn hóa `"1"` thành `"true"`, `"0"` thành `"false"` trước khi điền form.
- Người bán chọn từng trường, bấm điền vào form rồi sửa/lưu. Chưa tự lưu, gửi duyệt hoặc tạo phiên. Ảnh thật vẫn thêm ở bước ảnh hiện có sau lưu bản nháp.

- Gợi ý thành công trả thêm `ma_goi_y` (dùng một lần, giữ 6 giờ trong RAM). Sau khi người bán lưu sản phẩm, giao diện gửi `POST /api/listing-support/products/:id/suggestion-feedback` với `{ma_goi_y, cac_truong:[{truong, sua_lai}]}`: trường đã áp dụng (`danh_muc_id`, `tieu_de`, `tinh_trang_san_pham`, `mo_ta`, `thuoc_tinh:<id>`) và có bị sửa trước khi lưu hay không. Máy chủ chỉ nhận trường có trong gợi ý đã cấp, của đúng người bán và sản phẩm của họ; ghi nhật ký `AI_GOI_Y_PHAN_HOI` chỉ gồm tên nhóm trường và cờ sửa lại, không lưu nội dung.

## Đo lường hiệu quả và chi phí

- Mỗi lượt gọi AI được ghi nhật ký `AI_GOI` với tác vụ, kết quả (`THANH_CONG` hoặc nhóm lỗi) và số ảnh; không ghi nội dung. Lỗi từ provider vẫn tính là một lượt vì có thể đã phát sinh chi phí.
- `AI_GIOI_HAN_NGAY` (mặc định 200) là trần số lượt gọi AI mỗi ngày cho toàn hệ thống, đếm từ nhật ký theo giờ +07:00. Hết lượt thì không gọi AI, không chạy OCR cho gợi ý mới; kiểm tra cơ bản, form và tham khảo giá vẫn hoạt động. Lượt được đếm và ghi (`DANG_GOI`) trong một transaction có khóa trước khi gọi AI, rồi cập nhật kết quả sau, nên các yêu cầu đồng thời không vượt trần. Lượt bị ngắt giữa chừng giữ nguyên `DANG_GOI` và vẫn tính vào trần; thống kê đếm riêng là “chưa có kết quả”, không tính là lỗi.
- `GET /api/listing-support/stats` (chỉ Admin) tổng hợp 30 ngày: lượt gọi, thành công, lỗi theo loại, lượt hôm nay/trần; tỉ lệ trường gợi ý được áp dụng và bị sửa lại; tỉ lệ từ chối tin khi có/không có cảnh báo, riêng các tin đã được AI rà soát. Trang tổng quan Admin hiện khối “AI hỗ trợ đăng bán”. Quyết định duyệt ghi trước khi có tính năng đo không được tính.

## Tham khảo giá (luôn hoạt động khi đủ mẫu)

- `GET /api/listing-support/products/:id/prices`: chỉ chủ sản phẩm đã xác minh. Trả null khi dưới 5 mẫu; giao diện hiện “Chưa đủ 5 món cùng danh mục đã bán trong 12 tháng để tham khảo giá.” Khi đang tải hoặc lỗi thì không hiện khối tham khảo.
- Dùng tối đa 200 món cùng danh mục đã hoàn tất và giải ngân đủ trong 12 tháng, mỗi món gốc một mẫu, bỏ chính món đang đăng; không gồm phí vận chuyển, đơn hủy, cọc, đơn chưa hoàn tất.
- Khoảng phân vị 25%–75% tính bằng BigInt từ `gia_san_pham`, hiển thị số mẫu và phạm vi. Đây là giá bán lịch sử cùng danh mục, không phải định giá cá thể hoặc khuyến nghị chính xác cho giá khởi điểm. Không tự điền giá.

## Bật AI

AI chỉ được dùng ở hai chỗ: gợi ý hồ sơ từ ảnh và rà soát tin trước khi duyệt. Không dùng AI để định giá, kết luận thật/giả, đặt giá, xử lý cọc hay tranh chấp.

`AI_PROVIDER` chọn nhà cung cấp; để trống được hiểu là `openai`, giá trị lạ được coi là chưa cấu hình.

**NVIDIA Build** (`AI_PROVIDER=nvidia`): đặt `AI_ENABLED=true` và `NVIDIA_API_KEY` (tạo tại build.nvidia.com). `NVIDIA_MODEL` để trống thì dùng `nvidia/nemotron-3.5-super-vl-120b-a12b`. Backend gọi `https://integrate.api.nvidia.com/v1/chat/completions` với ảnh dạng data URI, `response_format` kiểu `json_schema` và tắt phần suy luận. Kết quả vẫn được Zod kiểm tra như OpenAI.

- Điều khoản dùng thử của NVIDIA chỉ cho thử nghiệm và đánh giá, không cho chạy chính thức; không gửi dữ liệu cá nhân; nội dung gửi lên có thể được NVIDIA dùng để cải thiện sản phẩm. Vì vậy chỉ bật trên máy chạy demo, không bật trên website công khai bằng khóa dùng thử.
- Trình khởi động trên alwaysdata chỉ nhận danh sách biến cố định, chưa có các biến khóa AI; muốn bật ở đó phải bổ sung danh sách này.
- Tiếng Việt không thuộc nhóm ngôn ngữ huấn luyện chính nêu trong thẻ model; cần đọc lại gợi ý trước khi dùng.
- Thử nhanh model thật: `npm --prefix backend run thu:ai -- "ảnh1.jpg" "ảnh2.jpg"`. Lệnh che chữ trên ảnh trước khi gửi, không đụng CSDL và không in khóa. Bỏ trống ảnh thì chỉ thử phần chữ. Dùng đường dẫn tuyệt đối; lệnh tự bỏ dấu `^` mà npm trên Windows chèn vào đường dẫn có khoảng trắng.
- Kiểm thử tự động luôn tắt AI thật, kể cả khi `.env` đang bật.

**OpenAI** (`AI_PROVIDER=openai`): cấu hình `AI_ENABLED=true`, `OPENAI_API_KEY` và `OPENAI_MODEL` là model hỗ trợ ảnh, Responses API và Structured Outputs. `.env.example` chỉ chứa tên biến và giá trị trống; không đưa khóa lên frontend/Git. Không cần khóa khi chạy kiểm tra cơ bản hoặc tham khảo giá.

Responses API dùng `store:false`, timeout 30 giây, giới hạn đầu ra 6000 token (bao gồm token suy luận đối với model suy luận), kiểm tra JSON Schema rồi kiểm tra nghiệp vụ. Không có công cụ giao dịch. Lỗi ghi `AI_FAILED` với tên tác vụ, nhóm lỗi và HTTP status nếu có; trạng thái chưa hoàn tất ghi `loai: incomplete` kèm `ly_do` nếu có (chỉ các mã đã biết, giá trị lạ ghi `unknown`), nội dung từ chối ghi `loai: refusal`. Không log nội dung, ảnh, địa chỉ, khóa hoặc phản hồi nguyên gốc. Giới hạn 12 yêu cầu/phút/tài khoản cho các API hỗ trợ. Giới hạn và RAM theo tiến trình; khi triển khai nhiều tiến trình cần kho dùng chung và giới hạn chi phí tại tài khoản API.

Cập nhật 25/11/2026: bộ lọc địa chỉ giữ dấu tiếng Việt và xét ngữ cảnh; không chặn chỉ vì có “tình trạng”, “quần áo”, “đường kính”, “xa xỉ”. Khi rà soát dữ liệu JSON, bộ lọc đọc từng giá trị thay vì dò tên trường hoặc nối các trường. Vẫn chặn liên hệ, chuỗi số viết thành chữ và dấu hiệu địa chỉ giao nhận. Serial toàn số giống số điện thoại vẫn có thể bị cảnh báo, cần người dùng/Admin kiểm tra.

Khuôn gửi provider bỏ `$schema`, `minLength/maxLength` ở các nút schema; giới hạn độ dài chuỗi được ghi vào `description` và vẫn được Zod gốc kiểm tra khi nhận kết quả. Giữ `minItems/maxItems`, cấu trúc, `required`, enum, null và `additionalProperties:false`.

Bộ lọc địa chỉ không phân biệt hoa thường. Đơn vị có dấu “phường, quận, huyện, thôn, ngõ, hẻm, xã, tỉnh, thành phố” theo sau bởi một từ được coi là địa chỉ, trừ “tỉnh táo”, “xã hội”. “Đường”/“duong” theo sau bởi một từ cũng được coi là địa chỉ, trừ các từ chỉ sản phẩm: kính, may, chỉ, sọc, khâu, viền, nét, vân, cong, thẳng, kẻ, gân, truyền, mòn, chéo, cắt, ray, ống, rãnh. Trường gõ có dấu thì so có dấu (“đường Cống Quỳnh”, “đường Chi Lăng” vẫn bị chặn); trường gõ không dấu mới so không dấu. Tên đường trùng hẳn từ sản phẩm (ví dụ “đường Vân …”) không kèm số nhà/quận có thể lọt. Các nhánh nhãn địa chỉ, giao nhận và đơn vị không dấu kèm số vẫn hoạt động. Chưa có xác nhận gọi thật với model/tài khoản API được triển khai; kiểm thử dùng phản hồi giả.

Tắt AI hoặc lỗi provider vẫn viết, lưu, gửi duyệt, xét duyệt và tạo phiên bình thường. Giao diện luôn hiện tình trạng không có AI, không giả kết quả thành công.

## Giới hạn đã biết

- Đối chiếu ảnh trùng đọc toàn bộ ảnh của người bán khác mỗi lần chủ sản phẩm hoặc Admin mở chi tiết. Phù hợp quy mô hiện tại; khi lên hàng nghìn ảnh cần lưu dấu vân tay vào CSDL qua migration để truy vấn hiệu quả hơn.
- OCR xử lý một yêu cầu một lúc; yêu cầu đồng thời nhận 429 và cần thử lại.
- Bản xem trước lưu trong RAM theo tiến trình, mất khi máy chủ khởi động lại và không dùng chung giữa các tiến trình.

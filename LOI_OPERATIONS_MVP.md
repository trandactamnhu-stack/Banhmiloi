# LÕI OPERATIONS — Đặc tả triển khai MVP cho AI Coding

> Phiên bản 1.0 · 04/12/2026  
> Đối tượng: AI coding agent / lập trình viên  
> Nền tảng triển khai: Vercel  
> Trọng tâm: nghiệp vụ vận hành; chưa chốt UI/UX.

## 0. Chỉ thị dành cho AI coding

Đọc toàn bộ tài liệu trước khi viết code. Xem đây là nguồn yêu cầu nghiệp vụ chính, thay thế các prototype trước. Nếu đã có repository, kiểm tra cấu trúc, công nghệ, schema và chức năng hiện hữu trước khi thay đổi; không xóa hoặc viết lại phần không liên quan. Nếu chưa có, khởi tạo ứng dụng theo mục 12.

- Triển khai từng module có dữ liệu thực và kiểm thử; không chỉ dựng màn hình tĩnh, không tạo nút giả.
- Ưu tiên quy trình ít thao tác, nhiều người cùng làm được, không áp đặt quy trình doanh nghiệp lớn.
- Các mục ghi **đề xuất kỹ thuật** hoặc **cần xác nhận** là quyết định có thể thay đổi, không được diễn giải thành quy định kinh doanh đã chốt.
- Không thêm bước nhận hàng tại điểm bán, định mức mặc định, mã hàng/mã sự cố hiển thị, người chuẩn bị mặc định, mẫu checklist phức tạp, ERP, QR hoặc tính cost.
- Đăng nhập nhân viên để triển khai sau. Bản MVP không đăng nhập chỉ được dùng dữ liệu mẫu trong môi trường local/preview có bảo vệ truy cập. Không công khai dữ liệu vận hành hoặc số điện thoại thật qua API chưa xác thực.
- Tạo README hướng dẫn chạy local, migration, seed, test và deploy Vercel; cung cấp `.env.example`, không commit secret.

## 1. Bối cảnh và mục tiêu

Lõi là mô hình kinh doanh gia đình với một bếp và hai chi nhánh. Vấn đề chính: nhiều người cùng chuẩn bị hàng, không biết ai đã soạn, đồ ở đâu, món nào chưa lấy hoặc chưa đem về. Như quản lý từ xa, cần nắm được tình hình và gửi báo cáo vào nhóm Zalo.

| Người | Công việc thực tế |
|---|---|
| Như | Nhân viên vận hành; giám sát từ xa, điều phối, theo dõi tiến độ và báo cáo Zalo |
| Sang | Ông chủ; làm hàng và soạn hàng tại bếp; hiện cũng có thể phụ trách Đất Đỏ |
| Hoàng | Phụ trách Phước Hải: lấy hàng, bán hàng, đem hàng về |
| Nhân viên A | Nhân viên tương lai phụ trách Đất Đỏ, công việc tương tự Hoàng |

Địa điểm: Bếp, Phước Hải, Đất Đỏ. Ngoại trừ bánh mì và nước đá lấy từ nhà cung cấp, hàng cần mang đi được lấy ở bếp.

Mục tiêu: mở web là biết cần làm gì, ai đã làm, đồ ở đâu theo lần ghi nhận gần nhất, chi nhánh nào đã lấy đủ, còn thiếu gì, ai xử lý và khi nào xong. Không dùng web để thay thế hoạt động bán hàng.

## 2. Phạm vi và quyền

### 2.1 MVP

| Module | Phạm vi |
|---|---|
| Tổng quan | Tiến độ mang đi/đem về, vấn đề, thời hạn của hai chi nhánh |
| Mang đi | Danh sách dùng chung, soạn hàng, lấy hàng |
| Đem về | Danh sách độc lập, xác nhận đã đem về và vị trí tại bếp |
| Yêu cầu & sự cố | Yêu cầu bổ sung, báo thiếu, phân công, ưu tiên, dự kiến hoàn thành |
| Danh mục | Tên hàng, đơn vị nếu có, nguồn lấy, vị trí ghi nhận, liên hệ nhà cung cấp |
| Thông báo | Chuông thông báo cạnh trái tên nhân viên, đã đọc/chưa đọc |
| Báo cáo | Tạo, chỉnh sửa nội dung và sao chép gửi Zalo |
| Lịch sử | Ai làm gì, lúc nào, dữ liệu trước/sau |

Tất cả nhân viên có thể lập/chỉnh sửa danh sách mang đi/về, thêm/bớt món, sửa số lượng, xác nhận thao tác thực tế, tạo yêu cầu, báo thiếu, điều phối và cập nhật tiến độ. Không phân quyền cứng theo công đoạn. Ai thực hiện thì ghi nhận người đó. Không tick thay người khác chỉ để làm đẹp báo cáo.

MVP preview có bộ chọn nhân viên để thử các vai trò, không phải xác thực. Sang có thể phụ trách nhiều nơi; không tạo hai tài khoản Sang. Nhân viên A là nhân sự tương lai, không giả định đã đi làm. Như được dự kiến quản lý tài khoản khi triển khai đăng nhập.

### 2.2 Ngoài phạm vi MVP

Đăng nhập chính thức, quản lý phiên từ xa, tồn kho thực tế, mua hàng, sản xuất định lượng, bán hàng, giá cost, lợi nhuận, QR, gửi Zalo tự động, dự báo. Không tự trừ tồn kho từ checklist.

## 3. Danh mục hàng hóa và vị trí ghi nhớ

### 3.1 Thông tin hàng hóa

- Tên hàng (bắt buộc); nhóm hàng, đơn vị tính, ghi chú (tùy chọn).
- Nguồn lấy: `KITCHEN` hoặc `SUPPLIER`. Bánh mì và nước đá thuộc `SUPPLIER`; các món khác thuộc `KITCHEN` trong phạm vi hiện tại.
- Tên nhà cung cấp và số điện thoại dạng chuỗi cho bánh mì, nước đá; có thể lưu địa điểm lấy nếu cần. Không bịa số thật, hiển thị “Chưa cập nhật” nếu chưa có. Cho phép bấm gọi qua `tel:` khi có số hợp lệ.
- Không có mã hàng người dùng phải nhập/nhìn thấy. UUID nội bộ vẫn cần để liên kết dữ liệu.
- Không có vị trí lưu trữ, số lượng, người soạn mặc định hoặc quy tắc thu hồi mặc định bắt buộc.

Cho phép thêm hàng mới ngay từ checklist để không phải chuyển trang. Gợi ý tên đã có, tránh tạo trùng; không tự gộp hai món khác nhau. Mặt hàng đã xuất hiện trong lịch sử chỉ lưu trữ/ngừng sử dụng, không xóa cứng.

### 3.2 Vị trí tự ghi nhớ

Khi tick soạn hàng hoặc đem về, người thực hiện có thể nhập/chọn vị trí thực tế. Lần sau hiển thị vị trí đã ghi nhận gần nhất để tái sử dụng hoặc chỉnh sửa. Nếu chưa có thì để trống. Không bắt nhập lại khi không thay đổi. Hiển thị ai ghi nhận, thời điểm và nhãn “Vị trí ghi nhận gần nhất”, không khẳng định hàng hiện vẫn ở đó.

Ghi nhớ theo mặt hàng + chi nhánh + công đoạn liên quan (soạn hàng/đặt lại tại bếp), để phần hàng Phước Hải không ghi đè phần Đất Đỏ. Lưu snapshot vị trí vào từng dòng checklist; sửa vị trí hôm nay không làm thay đổi lịch sử. Chỉ cập nhật bộ nhớ vị trí khi có thao tác xác nhận vị trí hoặc xác nhận thực hiện có vị trí đi kèm; bỏ tick không khôi phục vị trí cũ một cách giả tạo, cần cho phép sửa nếu ghi nhầm. Nếu lấy hàng, hiển thị vị trí đã soạn để tìm đồ, không tự coi đó là vị trí hiện tại sau khi lấy.

Ví dụ (minh họa): Sang tick đã soạn sốt cho Phước Hải tại thùng xanh; lần sau hệ thống gợi ý thùng xanh. Phần sốt Đất Đỏ có thể ở tủ mát riêng. Hoàng đem dụng cụ về và ghi vị trí đặt tại bếp; lần sau tìm dụng cụ được dựa vào thông tin đó.

## 4. Checklist theo ngày và ca

### 4.1 Quy tắc tạo danh sách

- Mỗi danh sách thuộc ngày vận hành, chi nhánh, ca bán và hướng (`OUTBOUND` / `RETURN`). Hai hướng độc lập.
- Mỗi ngày cơ bản dùng lại danh sách ngày trước, cùng chi nhánh và ca. Có gì khác thì sửa. Không cần module mẫu checklist hay định mức.
- Lần đầu chưa có lịch sử: danh sách rỗng, mọi người có thể thêm hàng.
- Khi mở ngày mới, tự tạo nếu chưa có, sao chép từ ngày trước có danh sách tương ứng gần nhất; đặt lại mọi tick, số lượng thực tế, người thực hiện, thời gian, lý do thiếu. Không sao chép sự cố, thông báo hoặc trạng thái hoàn thành. Vị trí hiển thị dưới dạng gợi ý, không coi là đã soạn.
- **Đề xuất cần xác nhận:** thay đổi danh sách mặc định được kế thừa sang ngày sau; cho phép chọn “Chỉ hôm nay” với thay đổi tạm thời. Đây không phải định mức cố định. Cách thực hiện ở mục 10. Không cập nhật ngược danh sách đã tạo cho ngày khác.
- Chỉ tạo một danh sách cho một tổ hợp ngày/ca/chi nhánh/hướng. Tạo lặp và nhiều thiết bị mở cùng lúc phải an toàn.
- Ca bán và giờ bắt đầu/kết thúc cấu hình được; không hardcode giờ vận hành cũ. Ngày tính theo `Asia/Ho_Chi_Minh`. Ca sáng/chiều chỉ là dữ liệu minh họa đến khi xác nhận lịch thật.

### 4.2 Thao tác chung

Thêm hàng, sửa tên hàng qua danh mục, sửa số lượng cần, ghi chú, bỏ hàng không cần, tìm kiếm và lọc mục chưa xong. Số lượng có thể bỏ trống khi chỉ cần tick có/không hoặc ghi “phần còn lại”. Có số lượng thì lưu kiểu decimal không âm. Không đặt 0 mặc định thay cho chưa nhập.

Phân biệt bỏ món khỏi danh sách với hủy xác nhận. Món đã có thao tác phải giữ lịch sử khi bỏ; nếu có sự cố mở thì hỏi phương án xử lý/hủy có lý do, không âm thầm đóng. Nếu sửa số lượng sau khi tick, so sánh lại số lượng thực tế, đánh dấu cần kiểm tra nếu thiếu; không tự nâng số lượng thực tế.

## 5. Mang đi — luồng chính

```mermaid
flowchart LR
  A[Lập hoặc sửa danh sách] --> B{Nguồn lấy}
  B -->|Bếp| C[Tick đã soạn]
  C --> D[Tick đã lấy]
  B -->|Bánh mì hoặc nước đá| D
  D --> E[Như theo dõi và báo cáo]
  C -->|Thiếu| F[Yêu cầu và sự cố]
  D -->|Thiếu| F
  F -->|Bổ sung thực tế| D
```

### 5.1 Soạn hàng (bếp)

Ai đang soạn cũng có thể tick. Tick đủ nhanh: nếu có số lượng yêu cầu, mặc định thao tác tick xác nhận đúng lượng đã kiểm tra; nếu khác, mở cập nhật số lượng thực tế. Nếu chưa nhập lượng yêu cầu thì xác nhận đã soạn theo kiểm tra thực tế. Có thể cập nhật vị trí, ghi chú. Lưu người thực hiện, thời gian, số lượng, vị trí nếu có.

### 5.2 Lấy hàng

Người lấy kiểm tra thực tế và tick đã lấy; nếu thiếu, nhập lượng lấy thực tế hoặc ghi lý do thiếu với món không theo số lượng. Hiển thị vị trí vừa soạn và người soạn để tìm đồ. Bánh mì/nước đá không có bước soạn tại bếp (hiển thị N/A), hiển thị thông tin nhà cung cấp và nút gọi.

**Đề xuất kỹ thuật:** không khóa cứng nút lấy chỉ vì chưa tick soạn. Nếu đã thực sự lấy hàng mà bước soạn bị bỏ sót, cho xác nhận lấy và ghi nhận ngoại lệ “Chưa xác nhận soạn”. Không tự ghi tên người soạn hoặc tự tick hộ. Như vẫn thấy bước bị bỏ sót.

Không có xác nhận nhận hàng tại điểm bán. Hoàng/A không phải thực hiện một lần kiểm đếm nữa chỉ để hoàn thành web.

### 5.3 Logic trạng thái từng công đoạn

`PENDING` (chưa xác nhận), `DONE` (đã xác nhận đủ), `SHORT` (đã kiểm tra và thiếu), `N/A` (không áp dụng, suy ra từ nguồn). Mỗi công đoạn có trạng thái riêng. Số lượng thiếu = max(yêu cầu − thực tế, 0) nếu cả hai đã có. Với món không có số lượng, dùng báo thiếu thủ công.

Chưa tick không đồng nghĩa thiếu. Nếu phát hiện thiếu thì tạo/cập nhật sự cố; không tự tạo sự cố chỉ vì chưa tick trừ khi có người báo hoặc có cơ chế nhắc quá giờ đã cấu hình.

Ví dụ:

| Mặt hàng | Cần | Đã soạn | Đã lấy | Ghi nhận |
|---|---:|---:|---:|---|
| Thịt nướng | 3 kg | 3 kg | 2 kg | Thiếu 1 kg ở bước lấy |
| Sốt | 2 chai | 1 chai | Chưa kiểm tra | Thiếu từ bước soạn |
| Bánh mì | 60 ổ | N/A | 60 ổ | Lấy trực tiếp nhà cung cấp |

## 6. Đem về

Danh sách riêng, có thể thêm yêu cầu bất kỳ lúc nào. Không bắt toàn bộ hàng mang đi phải đem về. Người dùng chọn hàng cần đem về và số lượng nếu cần, hoặc ghi phần còn dư. Không tự tạo nghĩa vụ thu hồi toàn bộ đồ.

1. Lập/chỉnh sửa danh sách đem về (mọi nhân viên).
2. Người thực hiện tick đã đem về sau khi thực sự đem tới bếp; nhập số lượng thực tế nếu cần.
3. Ghi vị trí đặt tại bếp (gợi ý từ lần trước, sửa được).

**Đề xuất đã nêu ở bản trước:** không thêm bước bếp xác nhận lại bắt buộc. Nếu tìm không thấy, tạo sự cố. Không coi hàng thực phẩm đem về là hàng chắc chắn còn dùng được; có thể ghi chú hỏng/hủy/tình trạng thực tế, không quản lý an toàn thực phẩm hoặc tồn kho bằng một tick.

Nếu yêu cầu đem về 2 kẹp nhưng thực tế chỉ có 1, đánh dấu thiếu. Nếu yêu cầu đem về phần dư và thực tế không còn dư, cho xác nhận 0 kèm trạng thái/ghi chú phù hợp, không báo thiếu tự động. Không nhầm chưa nhập với 0.

## 7. Yêu cầu và sự cố

Dùng chung một module và cùng mô hình dữ liệu công việc. `REQUEST`: cần làm/mua/mang thêm/đem về thứ gì đó; `INCIDENT`: thiếu đồ, không tìm thấy, quên đồ, chậm hoặc vấn đề thực tế. Không hiển thị mã sự cố.

Các trường: tiêu đề, loại, chi nhánh/địa điểm liên quan, ngày/ca nếu có, hàng và số lượng nếu có, dòng checklist và công đoạn nguồn nếu có, người tạo, thời điểm, ưu tiên, người xử lý (có thể chưa phân công), phương án, dự kiến hoàn thành, trạng thái, kết quả, người xác nhận, lịch sử. Không bắt mọi yêu cầu phải liên kết mặt hàng.

### 7.1 Ưu tiên

| Giá trị | Nhãn hiển thị | Quy tắc |
|---|---|---|
| URGENT | Khẩn cấp | Xử lý ngay, nổi bật và thông báo ngay; yêu cầu ETA thực tế sớm nhất |
| HIGH | Cao | Xử lý trong ca hiện tại |
| MEDIUM | Trung bình | Xử lý trước ca tiếp theo |

Không dùng P0/P1/P2/P3, không tự đặt SLA theo số phút. Nếu đã cấu hình lịch, Cao có hạn muộn nhất cuối ca, Trung bình trước thời điểm bắt đầu ca kế tiếp đang hoạt động. Khẩn cấp không tự gán một hạn số phút giả; hiển thị “Cần xử lý ngay” và ETA nếu có. Cho nhập ETA thực tế; nếu ETA vượt hạn nghiệp vụ, hiển thị cảnh báo và lý do, không âm thầm đổi hạn. Khi chưa có lịch ca hoặc ETA, hiển thị “Chưa xác định hạn”, vẫn có ưu tiên và người phụ trách.

### 7.2 Trạng thái và hành động

`OPEN` → `IN_PROGRESS` → `DONE`. Có thể hủy yêu cầu không còn cần với lý do (`CANCELLED`, ngoại lệ kỹ thuật). Quá hạn là giá trị suy ra, không phải trạng thái workflow.

- Mọi người có thể tạo và cập nhật; có thể phân công hoặc tự nhận việc. Lưu người thực hiện từng hành động.
- Khi làm xong, ghi kết quả thực tế. Với sự cố thiếu hàng, chỉ hoàn thành khi đã bổ sung/kiểm tra thực tế hoặc có phương án thay thế được ghi nhận và chấp nhận; không coi thao tác “đã làm” ở bếp là đã lấy đủ.
- Không tái tạo bước “nhận tại chi nhánh”. Nếu sự cố liên kết với thiếu ở bước lấy, cập nhật lượng lấy bổ sung tại chính bước lấy. Nếu chỉ thiếu lúc soạn, đủ ở bước soạn có thể xử lý thiếu ở bước đó, nhưng bước lấy vẫn độc lập.
- **Đề xuất kỹ thuật:** cùng một thiếu hụt mặt hàng trên một checklist chỉ có một sự cố mở, gắn công đoạn phát hiện đầu tiên và ghi nhận các công đoạn tiếp theo vào lịch sử; không cộng dồn hai lần số thiếu của cùng phần hàng. Nếu phát sinh thiếu mới sau khi đóng, tạo sự cố mới hoặc mở lại có lịch sử.
- Yêu cầu mang đi/đem về có thể chuyển thành dòng checklist, liên kết hai chiều, không nhập lại thông tin. Hoàn thành checklist liên quan có thể cập nhật tiến độ yêu cầu; không đóng nếu các điều kiện khác của yêu cầu chưa thỏa mãn.
- Sắp xếp ưu tiên: khẩn cấp chưa xong, quá hạn, ưu tiên còn lại, hạn gần nhất. Lọc theo cơ sở, người xử lý, trạng thái, ưu tiên. Yêu cầu chưa xong vẫn xuất hiện qua ngày/ca sau (không biến mất khi chuyển ngày).

## 8. Tổng quan, thông báo và báo cáo

### 8.1 Tổng quan

Bộ lọc ngày và ca; hai chi nhánh hiển thị cạnh nhau trên desktop nếu đủ chỗ. Hiển thị số mục cần lấy, đã soạn (mẫu số chỉ hàng bếp), đã lấy đủ (tất cả hàng mang đi), thiếu thực tế, chưa kiểm tra, đã đem về, yêu cầu mở, khẩn cấp, quá hạn. Nhấn vào chỉ số mở danh sách đã lọc.

- Không suy luận đã mở bán từ checklist. Dùng nhãn “Đã lấy đủ đồ”, “Đang chuẩn bị”, “Có đồ thiếu”, “Chưa kiểm tra”, “Không có danh sách”. Nếu cần trạng thái hoạt động thực tế, để người dùng xác nhận riêng sau khi duyệt nghiệp vụ.
- Danh sách rỗng không phải 100% hoàn thành; nếu không có mục thì hiển thị “Không có mục cần kiểm tra”.
- Tính các chỉ số từ cùng nguồn dữ liệu như checklist, không hardcode.
- Như xem được vấn đề ở cả hai chi nhánh và bếp, gồm vấn đề tồn từ ca trước.

### 8.2 Chuông thông báo

Chuông nằm bên trái tên nhân viên trên header. Hiển thị số chưa đọc theo từng người; mở thông báo dẫn đến đúng checklist hoặc yêu cầu/sự cố; đánh dấu một hoặc tất cả đã đọc. Không gửi thông báo mỗi lần tick.

| Sự kiện | Người nhận dự kiến |
|---|---|
| Thay đổi danh sách / yêu cầu mang đi hoặc về | Nhân viên liên quan tại bếp/chi nhánh |
| Soạn đủ toàn bộ mục bếp | Người lấy hàng |
| Báo thiếu / sự cố khẩn cấp | Như, Sang, nhân viên liên quan |
| Phân công hoặc đổi ETA | Người xử lý, Như / người yêu cầu phù hợp |
| Sắp đến hạn, quá hạn | Người xử lý và Như |
| Hoàn thành / hủy yêu cầu | Người yêu cầu, Như, người liên quan |
| Chưa lấy/đem về hết sau mốc đã cấu hình | Như và người liên quan |

Chỉ thông báo cho nhân viên đang hoạt động. Không tự coi nhân viên A đã được phân công. Dedup theo event + người nhận; người tạo không cần tự nhận thông báo thường lệ. Thời gian nhắc trước hạn cấu hình được, không áp đặt mặc định nghiệp vụ. MVP thông báo trong web; không hứa push hoặc Zalo tự động khi web đóng.

### 8.3 Báo cáo Zalo

Loại: đầu ca, phát sinh, cuối ca, tổng hợp ngày. Như hoặc người dùng tạo bất kỳ lúc nào, xem trước, sửa văn bản rồi sao chép. Tạo lại lấy dữ liệu mới và báo trước nếu có chỉnh sửa chưa lưu. Báo cáo không được làm thay đổi dữ liệu nghiệp vụ. Dùng xuống dòng thật, nội dung tiếng Việt đọc được. Nếu clipboard bị chặn, cho chọn văn bản thủ công.

Ví dụ dữ liệu mẫu:

```text
BÁO CÁO VẬN HÀNH LÕI – CA SÁNG | 05:30

PHƯỚC HẢI – Hoàng
- Đã lấy đủ 6/6 mặt hàng.

ĐẤT ĐỎ – Sang
- Đã lấy đủ 4/6 mặt hàng; thiếu 1, chưa kiểm tra 1.

KHẨN CẤP
- Thiếu 1 kg thịt nướng – Sang xử lý, dự kiến 06:00.

CA TIẾP THEO
- Làm thêm sốt bơ béo – chưa phân công.
```

Chỉ hiển thị phần có dữ liệu, phân biệt thiếu và chưa xác nhận; người phụ trách lấy từ phân công thực tế, không gắn cứng. Báo cáo tổng hợp ngày có nhóm theo ca, không cộng trùng sự cố kéo dài.

## 9. Sitemap và yêu cầu trải nghiệm (chưa thiết kế UI)

| Route | Nghiệp vụ |
|---|---|
| `/` | Tổng quan |
| `/outbound` | Mang đi (soạn và lấy cùng danh sách) |
| `/returns` | Đem về |
| `/tasks` | Yêu cầu & sự cố |
| `/catalog` | Danh mục, thông tin nhà cung cấp, vị trí |
| `/reports` | Báo cáo Zalo |
| `/history` | Lịch sử |
| `/settings` | Cấu hình ca, chi nhánh, nhân sự mẫu |

Không làm lại prototype V1–V4, không tự chốt design system. Dùng giao diện chức năng trung tính để kiểm thử; UI sẽ được duyệt riêng. Mobile-first cho công việc trực tiếp, desktop cho giám sát. Header và điều hướng ổn định, chỉ cuộn vùng cần thiết; danh sách dài có lọc/phân trang. Nút tick đủ một thao tác, thao tác thiếu/cập nhật mở form ngắn, không điều hướng nhiều trang. Đảm bảo tương phản, trạng thái có chữ bên cạnh màu, không chỉ dùng màu. Có loading, empty, error, mất kết nối và retry. Không hiển thị đã lưu nếu backend chưa xác nhận.

## 10. Mô hình dữ liệu (PostgreSQL / Supabase)

**Đề xuất kỹ thuật:** dùng UUID nội bộ (không hiển thị như mã hàng/mã sự cố), `timestamptz` lưu UTC, `date` cho ngày vận hành, `numeric(12,3)` cho số lượng, khóa ngoại và check constraints. Tạo migration SQL versioned, không chỉnh schema production bằng tay. Các bảng dưới là hợp đồng tối thiểu, AI có thể bổ sung trường kỹ thuật có lý do.

| Bảng | Trường chính |
|---|---|
| `employees` | id, display_name, active, employee_code (nullable, không dùng xác thực MVP), created_at |
| `locations` | id, name, type (KITCHEN/BRANCH), active |
| `employee_locations` | employee_id, location_id, role_label, active; nhiều địa điểm mỗi người |
| `shift_schedules` | id, name, location_id, start_local, end_local, active, weekdays (nếu cần), timezone |
| `items` | id, name, category nullable, unit nullable, source, supplier_name nullable, supplier_phone nullable, supplier_location nullable, note, active |
| `checklists` | id, business_date, shift_id, branch_id, direction, copied_from_id nullable, created_at, created_by nullable |
| `checklist_items` | id, checklist_id, item_id, name_snapshot, unit_snapshot, source_snapshot, requested_qty nullable, quantity_mode (EXACT/CHECK_ONLY/REMAINDER), note, sort_order, removed_at nullable, version, created_by, updated_at |
| `checklist_steps` | id, checklist_item_id, step (PREPARE/PICKUP/RETURN), state, actual_qty nullable, location_note nullable, note, confirmed_by nullable, confirmed_at nullable, version |
| `position_memory` | item_id, branch_id, context (PREPARE/RETURN), location_note, observed_by, observed_at, source_step_id |
| `tasks` | id, type, title, description, location_id, checklist_item_id nullable, first_step nullable, item_id nullable, quantity nullable, unit nullable, business_date nullable, shift_id nullable, priority, status, created_by, assignee_id nullable, created_at, policy_deadline_at nullable, eta_at nullable, resolution_note nullable, resolved_by nullable, resolved_at nullable, version |
| `task_events` | id, task_id, actor_id, event_type, payload jsonb, created_at |
| `notifications` | id, recipient_id, event_key, kind, title, body, target_type, target_id, created_at, read_at nullable |
| `activity_logs` | id, actor_id nullable, entity_type, entity_id, action, before jsonb, after jsonb, created_at, request_id |
| `mutation_receipts` | request_id, actor_id, operation, payload_hash, result jsonb, created_at; chống xử lý lặp |

### 10.1 Khóa và ràng buộc

- Unique checklist `(business_date, branch_id, shift_id, direction)`; unique step `(checklist_item_id, step)`; unique memory `(item_id, branch_id, context)`; unique notification `(recipient_id, event_key)`.
- Một item chỉ xuất hiện một lần trong checklist đang hoạt động (partial unique); nếu cần chia nhiều thùng, MVP dùng ghi chú, không tạo dòng trùng.
- Partial unique sự cố mở về thiếu trên cùng dòng checklist (không áp cho yêu cầu độc lập); phân biệt sự cố thiếu và vấn đề không liên quan bằng `incident_kind` hoặc khóa tương đương.
- Index theo ngày/chi nhánh/ca, task status/priority/deadline, assignee, recipient/read_at, entity audit/time.
- Số lượng >= 0; nullable phân biệt chưa biết. `EXACT` yêu cầu requested_qty; `REMAINDER` dùng cho đem về. Không tạo PREPARE cho nguồn SUPPLIER, chỉ PICKUP; RETURN có một step RETURN.
- Xác nhận thực tế có actor, timestamp; không cho client tự đặt actor/timestamp trong production. Nhật ký không sửa/xóa qua API thường.

### 10.2 Kế thừa danh sách và thay đổi tạm thời

Đề xuất cách giữ danh sách linh hoạt, không tạo module mẫu: lưu trên checklist item `carry_forward` và snapshot `carry_forward_payload` (item, requested_qty, quantity_mode, note, sort_order). Payload biểu diễn phiên bản sẽ truyền sang ngày sau, không có tick. Khi tạo ngày mới, lấy payload của checklist gần nhất có ngày nhỏ hơn và đúng phạm vi. Với chỉnh sửa “từ hôm nay”, cập nhật payload. Với chỉnh sửa “chỉ hôm nay”, chỉ cập nhật dòng hiện tại; giữ payload cũ. Thêm tạm thời đặt carry_forward=false; bỏ tạm thời giữ payload của dòng đã bỏ để ngày sau khôi phục. Bỏ lâu dài đặt carry_forward=false. Không sao chép ghi chú sự cố hoặc số thực tế. Có thể dùng bảng revision thay cho payload nếu repo đã có cơ chế versioning.

Tạo checklist + các dòng + steps trong một transaction, dùng khóa/unique/upsert và trả danh sách hiện hữu nếu đã tạo. Không ghi đè ngày mới đã có người chỉnh. Không tự tạo nhiều ngày trong tương lai để tránh kế thừa lỗi thời; tạo theo lần mở hoặc tác vụ lịch có idempotency.

## 11. API và quy tắc ghi dữ liệu

Đề xuất Next.js Route Handlers, REST JSON, Zod validation; service/domain tách khỏi UI. Có thể dùng Server Actions nếu repository đã dùng nhất quán, nhưng giữ nguyên hợp đồng nghiệp vụ. Tất cả thao tác ghi phải được kiểm tra ở server, không chỉ disable nút frontend.

| Method / endpoint | Hành vi |
|---|---|
| GET `/api/dashboard?date=&shiftId=` | Tổng quan, vấn đề cần xử lý |
| GET `/api/checklists?date=&branchId=&shiftId=&direction=` | Đọc checklist, không ghi dữ liệu |
| POST `/api/checklists/ensure` | Tạo/kế thừa checklist nếu chưa tồn tại |
| POST `/api/checklists/:id/items` | Thêm dòng, carry scope |
| PATCH `/api/checklist-items/:id` | Sửa nhu cầu, ghi chú, phạm vi kế thừa |
| DELETE `/api/checklist-items/:id` | Bỏ dòng có lý do; soft delete |
| PATCH `/api/checklist-items/:id/steps/:step` | Xác nhận, báo thiếu, bỏ xác nhận, sửa vị trí |
| GET/POST `/api/tasks` | Lọc hoặc tạo yêu cầu/sự cố |
| PATCH `/api/tasks/:id` | Phân công, ưu tiên, ETA, phương án |
| POST `/api/tasks/:id/transition` | Tiếp nhận, hoàn thành, hủy, mở lại có lý do |
| POST `/api/tasks/:id/add-to-checklist` | Tạo/liên kết dòng danh sách |
| GET/POST `/api/items` | Danh mục / thêm hàng |
| PATCH `/api/items/:id` | Sửa danh mục/liên hệ |
| GET `/api/notifications` | Theo nhân viên hiện tại |
| POST `/api/notifications/read` | Đánh dấu đã đọc |
| GET `/api/reports?date=&shiftId=&type=` | Sinh nội dung báo cáo từ dữ liệu |
| GET `/api/history` | Audit log lọc/phân trang |
| GET `/api/context` | Nhân viên, chi nhánh, ca; không trả secret |

Ví dụ xác nhận thiếu khi lấy hàng (ID minh họa):

```json
{
  "state": "SHORT",
  "actualQty": 2,
  "note": "Chỉ lấy được 2 kg",
  "expectedVersion": 4,
  "requestId": "<uuid>"
}
```

Server đọc yêu cầu 3 kg từ DB, tính thiếu 1 kg, cập nhật step + tạo/cập nhật sự cố + audit + notifications trong cùng transaction. Trả bản ghi mới, version mới, task liên quan. Không tự gán Sang hoặc ETA khi chưa được chọn. Với checkbox nhanh, client gửi hành động xác nhận đủ, server xác định số yêu cầu hiện tại; version dòng nhu cầu cũng cần được kiểm tra để không xác nhận nhầm khi người khác vừa sửa lượng.

### 11.1 Đồng thời và chống ghi đè

- Optimistic concurrency bằng `version` cho dòng và step; mutation yêu cầu expectedVersion (và phiên bản nhu cầu nếu xác nhận theo số lượng). `409 CONFLICT` nếu người khác đã sửa; trả dữ liệu mới để tải lại/xác nhận lại. Không last-write-wins âm thầm.
- Một `requestId` cho mỗi hành động, retry cùng ID; kiểm tra actor/operation/payload hash, trả kết quả cũ nếu trùng đúng nội dung. Không cho tái sử dụng ID với payload khác.
- Dùng PostgreSQL transaction/RPC cho các mutation liên quan nhiều bảng; không giả định nhiều Supabase REST calls là một transaction.
- Audit lưu trước/sau và actor; xác nhận bổ sung hoặc bỏ tick phải tính lại thiếu và cảnh báo, không xóa sự cố/lịch sử âm thầm.
- Mất mạng: hiển thị chưa lưu, giữ form, cho thử lại; không triển khai offline queue phức tạp trong MVP.
- Lỗi API chuẩn: `400 VALIDATION`, `401/403` khi cần xác thực/quyền, `404`, `409 CONFLICT`, `500`. Không trả stack trace/secret.

## 12. Kiến trúc và triển khai Vercel

### 12.1 Stack đề xuất

- Next.js App Router + TypeScript, phiên bản stable tương thích tại thời điểm triển khai, lockfile cố định.
- React, Tailwind CSS; component library chỉ khi cần, chưa chốt UI.
- Supabase PostgreSQL quản lý DB, migration SQL/RPC, `@supabase/supabase-js` ở server. Zod validate. TanStack Query hoặc cơ chế fetch/refetch tương đương.
- Vercel cho frontend + API serverless Node.js runtime. GitHub quản lý source. Không dùng file JSON, SQLite local hay bộ nhớ process làm nơi lưu trữ production.
- Vitest hoặc test runner repo có sẵn; Playwright cho E2E.

```mermaid
flowchart LR
  A[Điện thoại hoặc desktop] --> B[Next.js trên Vercel]
  B --> C[API và domain service]
  C --> D[(Supabase PostgreSQL)]
  D --> C
  C --> A
```

Để đơn giản và an toàn trong bản chưa có auth, đồng bộ qua API server: refetch sau mutation, khi focus/reconnect và polling khi trang đang hiển thị (đề xuất 5–10 giây, điều chỉnh tải). Đây là đồng bộ gần thời gian thực, không phải WebSocket realtime. Không cache dữ liệu vận hành stale qua CDN; dùng `no-store` phù hợp. Sau khi có auth, có thể tích hợp Supabase Realtime với RLS phù hợp, refetch khi reconnect. Không mở RLS toàn bảng để dùng realtime trong preview.

### 12.2 Cấu trúc repository gợi ý

```text
app/
  (operations)/
    page.tsx
    outbound/page.tsx
    returns/page.tsx
    tasks/page.tsx
    catalog/page.tsx
    reports/page.tsx
    history/page.tsx
    settings/page.tsx
  api/...
components/
features/
  checklists/
  tasks/
  catalog/
  notifications/
  reports/
lib/
  server/       # DB client server-only, context, service
  validation/
  domain/       # quy tắc thuần, trạng thái, thời hạn
  time/
supabase/
  migrations/
  seed.sql      # chỉ dữ liệu mẫu
 tests/         # unit, integration, E2E
.env.example
README.md
```

### 12.3 Biến môi trường

```dotenv
SUPABASE_URL=
SUPABASE_SERVICE_ROLE_KEY=
APP_MODE=demo
APP_TIMEZONE=Asia/Ho_Chi_Minh
# Tùy chọn khi triển khai scheduler được bảo vệ:
CRON_SECRET=
```

Dùng tên key phù hợp cấu hình Supabase của project (server secret/service-role). Không đặt key quyền cao dưới prefix `NEXT_PUBLIC_`, không import client server-only vào client component. Không ghi secret vào log. Separate database/project cho demo và dữ liệu thật; seed không chạy tự động trên production.

### 12.4 Bảo mật và phạm vi preview

- MVP chưa yêu cầu màn hình login, nhưng Vercel Preview cần được bảo vệ bằng cơ chế truy cập cấp môi trường (Deployment Protection hoặc phương án tương đương đã xác minh). Nếu không có bảo vệ, chỉ dùng dữ liệu mẫu hoặc chạy local; không deploy bản dữ liệu thật có API mở.
- `APP_MODE=demo` chỉ truy cập DB demo; bộ chọn nhân viên chỉ mô phỏng actor, audit phải được coi là minh họa. Không dùng làm căn cứ xác định danh tính thực. Server validate actor demo tồn tại và active; không dùng cơ chế này khi triển khai thật.
- RLS mặc định đóng quyền public/anon cho bảng nghiệp vụ. Server secret chỉ trong server code. Nếu dùng service role bypass RLS, API phải enforce chính sách truy cập; không dựa vào RLS cho luồng đó.
- Không chuyển sang DB thật khi chưa có xác thực, authorization, revocation, kiểm thử bảo mật. Thêm guard cấu hình/CI để tránh bật demo trỏ vào project dữ liệu thật.
- Khi triển khai login sau: mã nhân viên là chuỗi (Sang `01`, Hoàng `06` là ví dụ đã cung cấp); mã ngắn dễ đoán, không lưu plaintext làm mật khẩu, không đưa mã vào bundle/seed public. Dùng phương án xác thực server có secret đủ mạnh, giới hạn thử sai, cookie HttpOnly/Secure/SameSite, token/phiên có thể thu hồi và làm mới. Duy trì đăng nhập qua lần mở web, kiểm tra tài khoản active mỗi request; đăng xuất hoặc Như thu hồi tài khoản thì phiên mất hiệu lực. Khóa/ngừng hoạt động thay vì xóa lịch sử. Chưa làm màn hình này trong MVP.

### 12.5 Scheduler và ngày/ca

Không phụ thuộc cron cho tạo checklist; `ensure` khi mở ngày là đủ. Tính cảnh báo quá hạn ở server khi đọc dựa trên thời gian hiện tại; nếu có ETA và policy deadline thì cảnh báo khi vượt một trong hai và nêu loại hạn. Có thể sinh notification nhắc hạn idempotent khi app refetch; khi tất cả web đóng, không đảm bảo thông báo đúng giờ trong bản này.

Nếu sau này cần tự động chạy nền, dùng scheduler được bảo vệ (Vercel Cron hoặc Supabase Cron), kiểm tra tần suất/quota/gói sử dụng thực tế trước khi bật. Không mặc định cron mỗi phút hoặc chọn gói hosting thay người dùng. Endpoint scheduler phải kiểm tra secret, chống trùng và dùng server time; không tạo thông báo trùng khi retry.

### 12.6 Quy trình deploy

1. Tạo repo hoặc dùng repo sẵn; cài dependencies bằng package manager đã chọn, commit lockfile.
2. Tạo Supabase project demo; chạy migration, seed dữ liệu mẫu, kiểm tra constraints và quyền.
3. Tạo `.env.local` từ `.env.example`; chạy dev, lint, typecheck, test, build.
4. Push GitHub, import repo vào Vercel, framework Next.js; thiết lập environment variables riêng Preview/Development (Production chỉ dữ liệu mẫu khi chưa auth).
5. Xác minh preview có bảo vệ truy cập nếu cần; kiểm tra URL trên điện thoại và desktop, thử hai cửa sổ cùng cập nhật, reload và mở lại ngày cũ.
6. Kiểm tra log/response lỗi không lộ secret, database không truy cập trực tiếp từ browser, dữ liệu giữ được sau redeploy. Chưa đưa dữ liệu thật lên public URL.

Tài liệu chính thức để AI đối chiếu khi triển khai:
- https://vercel.com/docs/deployments/environments
- https://vercel.com/docs/environment-variables
- https://vercel.com/docs/builds
- https://supabase.com/docs/guides/realtime/realtime-with-nextjs (giai đoạn có auth)
- https://supabase.com/docs/guides/realtime/postgres-changes

## 13. Giai đoạn 2 — tồn kho, mua và sản xuất (chỉ định hướng)

Tái sử dụng item/location/task/notification. Bổ sung sổ giao dịch tồn kho (`inventory_movements`), kiểm kê, trạng thái hàng hỏng/giữ chỗ, nhập hàng, sản xuất, đơn vị quy đổi nếu cần. Không dùng tick checklist như giao dịch tồn kho tự động khi chưa thiết kế quy tắc đối soát và tiêu hao.

- Cần mua: nguyên liệu/vật tư thiếu so với nhu cầu hoặc ngưỡng do người dùng thiết lập về sau.
- Cần làm: thành phẩm thiếu so với nhu cầu danh sách ca tới.
- Tồn khả dụng loại trừ phần hỏng, đã giữ cho ca khác hoặc không sử dụng được.
- Tạo yêu cầu mua/làm từ cảnh báo, theo dõi bằng module task hiện có. Không tự đặt số lượng/ngưỡng mặc định hôm nay.

## 14. Thứ tự AI triển khai

| Bước | Kết quả cần bàn giao |
|---|---|
| 1 | Khởi tạo/kiểm tra repo, DB migrations, seed demo, app shell, actor demo, cấu hình ca |
| 2 | Danh mục + nguồn lấy + liên hệ + vị trí ghi nhớ |
| 3 | Checklist mang đi/về, kế thừa, tick, cập nhật số lượng, concurrency |
| 4 | Yêu cầu/sự cố, mức ưu tiên, thời hạn, liên kết checklist, audit |
| 5 | Tổng quan, thông báo cá nhân, báo cáo Zalo |
| 6 | Test luồng liên vai trò, mất mạng, race condition, deploy Vercel preview, README |

Không phát triển tồn kho/auth chỉ vì còn thời gian. Mỗi bước phải build và test qua trước khi chuyển tiếp. Nếu có repository cũ, báo cáo file thay đổi và migration tương thích; không dùng destructive reset để sửa dữ liệu thật.

## 15. Tiêu chí nghiệm thu

- [ ] Bất kỳ nhân viên demo nào cũng tạo/sửa được danh sách mang đi/về cho hai chi nhánh, không bị giới hạn theo chức danh.
- [ ] Mở ngày mới tự kế thừa danh sách, reset xác nhận; ngày đầu rỗng; nhiều lần ensure không tạo trùng.
- [ ] Thay đổi chỉ hôm nay không ảnh hưởng ngày sau; thay đổi lâu dài được kế thừa; lịch sử ngày cũ giữ nguyên.
- [ ] Sang soạn hàng, ghi vị trí; lần sau gợi ý đúng vị trí theo chi nhánh; chỉnh sửa được.
- [ ] Hoàng lấy hàng thấy ai soạn, vị trí và lượng; lấy thiếu có sự cố; lấy thực tế dù chưa tick soạn ghi nhận ngoại lệ.
- [ ] Bánh mì/nước đá không có bước soạn, có tên và SĐT nhà cung cấp để sửa/gọi; không dùng dữ liệu liên hệ bịa.
- [ ] Không có bước nhận hàng tại điểm bán ở UI, API, schema hay báo cáo.
- [ ] Danh sách đem về độc lập; xác nhận 0 phần dư không tự báo thiếu; dụng cụ yêu cầu 2 trả 1 báo thiếu.
- [ ] Chưa kiểm tra khác thiếu; báo cáo và dashboard tính đúng mẫu số, không coi danh sách rỗng đã đủ.
- [ ] Sự cố thiếu lặp ở cùng dòng không tạo trùng; lượng bổ sung thực tế được đối chiếu trước khi hoàn thành.
- [ ] Chỉ ba ưu tiên Khẩn cấp/Cao/Trung bình; deadline theo lịch ca/ETA; vấn đề chưa xong hiện qua ngày mới.
- [ ] Như sửa người xử lý, ETA, phương án; lịch sử ghi ai sửa và thời điểm.
- [ ] Chuông bên trái tên, trạng thái đã đọc riêng mỗi người, bấm vào đúng đối tượng; không spam từng tick.
- [ ] Báo cáo Zalo sinh từ DB, sửa nội dung, sao chép, fallback nếu clipboard không được cấp quyền.
- [ ] Hai thiết bị/cửa sổ cùng sửa có conflict hoặc cập nhật đúng; không ghi đè âm thầm; retry không tạo trùng.
- [ ] Reload và redeploy không mất dữ liệu demo DB; mất mạng không hiển thị đã lưu sai.
- [ ] Không có mã hàng/mã sự cố người dùng phải nhập; UUID nội bộ không lộ trên giao diện thông thường.
- [ ] Không commit secret, không có API dữ liệu thật không auth, kiểm thử quyền DB; preview chỉ dùng dữ liệu mẫu khi chưa auth.
- [ ] `lint`, `typecheck`, unit/integration/E2E và production build chạy được; README có hướng dẫn deploy Vercel.

## 16. Các điểm chưa chốt / quyết định đề xuất

1. Giờ ca bán thực tế của từng chi nhánh, lịch ngày nghỉ, thời điểm nhắc việc: cấu hình, chưa tự điền số thật.
2. Danh sách mặt hàng và số lượng thực tế của từng ca, vị trí, tên/SĐT nhà cung cấp: nhập khi có dữ liệu; seed chỉ minh họa.
3. Cho lựa chọn sửa chỉ hôm nay hoặc kế thừa, tách yêu cầu/sự cố về loại nhưng chung module, bỏ bước bếp nhận lại, giảm spam thông báo: đề xuất từ bản đặc tả trước, được dùng làm phương án MVP, có thể thay đổi.
4. Next.js + Supabase, polling 5–10 giây, transaction/RPC, schema, API, soft delete, quyền preview và cách xử lý ngoại lệ: đề xuất kỹ thuật của tài liệu, không phải công nghệ đã được người dùng xác nhận ngoài Vercel.
5. Đăng nhập hoãn; cần bảo mật thật trước khi vận hành với dữ liệu thật. Chưa xác định mã Như/A, không tự gán làm mã chính thức.
6. UI/UX chưa duyệt; ưu tiên nghiệp vụ, không tiếp tục theo thiết kế prototype cũ.

## 17. Prompt mở đầu cho AI coding (copy nếu cần)

```text
Đọc LOI_OPERATIONS_MVP.md và triển khai Lõi Operations đúng nghiệp vụ trong file.
Kiểm tra repository trước, sau đó lập kế hoạch theo mục 14 và bắt đầu xây dựng MVP.
Dùng Next.js + TypeScript + Supabase PostgreSQL, deploy Vercel nếu repo chưa có stack phù hợp.
Không triển khai đăng nhập, tồn kho hoặc nhận hàng tại chi nhánh trong MVP.
Chỉ dùng dữ liệu demo ở bản chưa auth. Không public dữ liệu thật.
Không tự thêm định mức/vị trí/người chuẩn bị mặc định hoặc mã hàng/mã sự cố hiển thị.
Tập trung chức năng có dữ liệu thật trong DB demo, đồng bộ, audit, xử lý thiếu và báo cáo.
Viết migration, seed, test, .env.example, README, chạy lint/typecheck/test/build.
Nếu có quyết định nghiệp vụ chưa chốt, giữ cấu hình linh hoạt và ghi rõ giả định trong README.
Bàn giao code chạy được, liệt kê phần đã làm, phần chưa làm và cách deploy/kiểm thử.
```

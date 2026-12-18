# Xây dựng Engine tính khuyến mãi, mã giảm giá và chống lạm dụng voucher

> **Nhóm chuyên môn:** Tích hợp Web/App & Fintech Việt Nam | **Kho độc lập:** `vbc-official/fnt-voucher-promotion-engine` | **Giấy phép:** MIT

Thiết kế hệ thống tính toán khuyến mãi và mã giảm giá linh hoạt (giảm %, giảm tiền, miễn phí ship, mua X tặng Y, xếp chồng ưu đãi), kiểm soát ngân sách tối đa và chống lạm dụng (race condition vượt lượt dùng, tạo nick ảo).

---

## 1. Chức năng cốt lõi của Skill

Skill này giúp AI Agent và người dùng thực hiện trọn vẹn nghiệp vụ **Xây dựng Engine tính khuyến mãi, mã giảm giá và chống lạm dụng voucher** theo quy trình chuẩn hóa:
1. **Kiểm tra & thu thập đủ đầu vào bắt buộc:** Tự động rà soát 4 trường dữ liệu đầu vào trước khi xử lý.
2. **Thực thi theo quy trình 5 bước chuẩn:** Dẫn dắt từng bước từ phân tích điều kiện, áp dụng căn cứ pháp lý đến hoàn thiện hồ sơ/kết quả đầu ra.
3. **Kiểm soát rủi ro & nghiệm thu:** Áp dụng các quy tắc kiểm soát bắt buộc, cảnh báo lỗi thường gặp và xuất checklist nghiệm thu 4 điểm.

## 2. Khi nào kích hoạt & Câu lệnh gọi mẫu

- Xây dựng chức năng nhập mã giảm giá (Voucher) và chương trình khuyến mãi tự động (Flash Sale, Combo, Freeship) cho sàn TMĐT hoặc app bán hàng.
- Gặp tình trạng mã giảm giá chỉ có 100 lượt nhưng khi Flash Sale lại bị dùng tới 150 lượt do nhiều người đặt cùng lúc.
- Cần xử lý đúng quy tắc phân bổ giảm giá xuống từng dòng sản phẩm (line-item proration) để xuất Hóa đơn điện tử và hoàn tiền từng phần chính xác.

**Ví dụ câu lệnh gọi AI Agent (Prompt mẫu):**
- *"Áp dụng skill `fnt-voucher-promotion-engine` để thực hiện: Xây dựng Engine tính khuyến mãi, mã giảm giá và chống lạm dụng voucher."*
- *"Kiểm tra dữ liệu đầu vào và lập checklist nghiệm thu cho nghiệp vụ Xây dựng Engine tính khuyến mãi, mã giảm giá và chống lạm dụng voucher."*
- *"Hướng dẫn chi tiết từng bước và cảnh báo lỗi thường gặp khi làm Xây dựng Engine tính khuyến mãi, mã giảm giá và chống lạm dụng voucher."*

## 3. Căn cứ pháp lý & Chuẩn nghiệp vụ

- Nghị định 81/2018/NĐ-CP (sửa đổi bởi Nghị định 128/2024/NĐ-CP) về hoạt động xúc tiến thương mại tại Việt Nam (giới hạn mức giảm giá tối đa 50% hoặc 100% trong chương trình tập trung).
- Nguyên tắc kế toán phân bổ chiết khấu (Discount Proration): phân bổ giá trị giảm giá theo tỷ lệ giá trị từng sản phẩm để tính đúng doanh thu thuần và VAT.
- Kỹ thuật Atomic Counter Update trong CSDL để chống vượt quá tổng lượt sử dụng (usage_limit).

## 4. Dữ liệu đầu vào cần chuẩn bị

| Trường dữ liệu | Mô tả & Yêu cầu cụ thể |
| :--- | :--- |
| **Cấu hình chiến dịch Voucher** | Loại giảm (FIXED, PERCENT, FREE_SHIP), giá trị giảm, mức giảm tối đa (max_discount), đơn tối thiểu (min_order_value), tổng lượt dùng và lượt dùng/user. |
| **Phạm vi áp dụng (Eligibility Rules)** | Danh sách sản phẩm/danh mục áp dụng hoặc loại trừ, nhóm khách hàng (New User, VIP), phương thức thanh toán. |
| **Quy tắc xếp chồng (Stacking Policy)** | Cho phép hay không cho phép dùng đồng thời Voucher sàn + Voucher shop + Freeship và thứ tự tính toán. |
| **Giỏ hàng đầu vào** | Danh sách sản phẩm (sku, unit_price, quantity, category_id) và phí vận chuyển tạm tính. |

**Mẫu JSON đầu vào (`input.json`):**
```json
{
  "Cấu hình chiến dịch Voucher": "<Loại giảm (FIXED, PERCENT, FREE_SHIP), giá trị g>",
  "Phạm vi áp dụng (Eligibility Rules)": "<Danh sách sản phẩm/danh mục áp dụng hoặc loại tr>",
  "Quy tắc xếp chồng (Stacking Policy)": "<Cho phép hay không cho phép dùng đồng thời Vouch>",
  "Giỏ hàng đầu vào": "<Danh sách sản phẩm (sku, unit_price, quantity, c>"
}
```

## 5. Quy trình thực hiện chi tiết từng bước

### Bước 1: Kiểm tra điều kiện hợp lệ (Validation Pipeline)
  - Kiểm tra thời gian hiệu lực (start_at <= now <= end_at), trạng thái active, tổng lượt đã dùng < usage_limit và số lần user hiện tại đã dùng < per_user_limit.
  - Kiểm tra điều kiện giỏ hàng: tổng tiền các sản phẩm đủ điều kiện >= min_order_value, khớp nhóm khách hàng và phương thức thanh toán.

### Bước 2: Tính toán giá trị giảm và phân bổ xuống từng dòng hàng (Proration)
  - Áp dụng thứ tự tính chuẩn: Giá gốc -> Khuyến mãi sản phẩm/Combo -> Voucher giảm giá đơn hàng -> Voucher Freeship.
  - Phân bổ tổng tiền giảm của Voucher xuống từng item theo tỷ lệ `(item_subtotal / eligible_subtotal) * total_discount`, phần dư làm tròn (1-2 đồng) cộng vào item cuối cùng để tổng khớp 100%.

### Bước 3: Khóa lượt sử dụng nguyên tử (Atomic Claim) khi tạo đơn
  - Thực hiện câu lệnh nguyên tử: `UPDATE vouchers SET used_count = used_count + 1 WHERE id = :id AND used_count < usage_limit` ngay trong DB Transaction tạo đơn.
  - Chèn bản ghi vào `voucher_redemptions` với khóa UNIQUE hoặc kiểm tra đếm số lượt của user (`SELECT COUNT(*) ... FOR UPDATE`) để chặn một tài khoản dùng quá số lần.

### Bước 4: Chống lạm dụng Voucher (Anti-Abuse Controls)
  - Với mã dành cho khách hàng mới (New User), kiểm tra trùng lặp theo số điện thoại đã chuẩn hóa, device fingerprint hoặc địa chỉ giao hàng thay vì chỉ kiểm tra user_id.
  - Áp dụng rate-limit cho API kiểm tra mã (apply-voucher) để chặn bot dò mã ngẫu nhiên (brute-force).

### Bước 5: Hoàn trả lượt Voucher khi đơn hàng bị hủy/hết hạn
  - Nếu đơn hàng chuyển sang CANCELLED hoặc EXPIRED trước khi giao, giảm `used_count` đi 1 (với điều kiện `used_count > 0`) và đánh dấu bản ghi `voucher_redemptions` là RELEASED.
  - Khi khách hoàn trả 1 phần đơn hàng, tính số tiền hoàn dựa trên giá thực thu sau khi đã phân bổ giảm giá (không hoàn theo giá gốc).

## 6. Công thức, Định mức & Quy tắc kiểm soát

- Giá trị giảm phần trăm có trần: `discount = Math.min(Math.floor(eligible_subtotal * percent / 100), max_discount_cap)`.
- Phân bổ giảm giá item i: `item_discount[i] = Math.floor((item_subtotal[i] / eligible_subtotal) * total_discount)`; phần dư `remainder = total_discount - sum(item_discount)` gán cho item cuối.
- Atomic usage check: luôn dùng `WHERE used_count < usage_limit` trực tiếp trong câu lệnh UPDATE thay vì đọc ra JS rồi kiểm tra.

## 7. Lỗi thường gặp & Checklist nghiệm thu

### Lỗi thực tế cần tránh
- [!] Không đặt trần `max_discount_cap` cho mã giảm % hoặc tính % trên tổng cả phí ship gây lỗ nặng cho doanh nghiệp.
- [!] Đọc `used_count` lên ứng dụng, kiểm tra `< limit` rồi mới UPDATE khiến 50 request đồng thời đều vượt qua kiểm tra cùng lúc.
- [!] Không phân bổ giảm giá xuống từng dòng hàng nên khi khách trả 1 món trong đơn 3 món lại hoàn nhầm toàn bộ giá gốc hoặc âm tiền.

### Checklist đầu ra bắt buộc
- [ ] PromotionEngine thuần (pure function) tính toán giảm giá và phân bổ từng dòng hàng.
- [ ] DB Transaction giữ/trừ lượt voucher nguyên tử (`used_count < usage_limit`) và hoàn lượt khi hủy đơn.
- [ ] Rate limiter trên endpoint thử mã giảm giá và kiểm tra chống lạm dụng SĐT/thiết bị.
- [ ] Bộ unit test kiểm chứng làm tròn proration không lệch 1 đồng.

## 8. Hướng dẫn Cài đặt & Cấu trúc Kho

### Cài đặt trực tiếp vào dự án / công cụ AI
```bash
git clone https://github.com/vbc-official/fnt-voucher-promotion-engine.git
```

- **Antigravity Plugin:** chép thư mục này vào `%USERPROFILE%\.gemini\config\plugins\fnt-voucher-promotion-engine` (Windows) hoặc `~/.gemini/config/plugins/fnt-voucher-promotion-engine` (macOS/Linux).
- **Standalone Skill (Antigravity / Claude Code / Codex / Cursor / Gemini CLI):** chép `skills/fnt-voucher-promotion-engine/` vào `.agents/skills/fnt-voucher-promotion-engine` hoặc `.claude/skills/fnt-voucher-promotion-engine`.

### Cấu trúc tệp trong Repository
```text
fnt-voucher-promotion-engine/
├── SKILL.md                              # Hướng dẫn chuẩn cho AI Agent (YAML + 6 mục)
├── skills/fnt-voucher-promotion-engine/SKILL.md         # Bản tương thích Plugin/Agents
├── plugin.json                           # Metadata Antigravity Plugin
├── README.md                             # Tài liệu hướng dẫn đầy đủ
└── assets/icon.svg
```

## Giấy phép

MIT License - Copyright (c) 2026 Vietnam Enterprise Community Development Co., Ltd. (VBC).

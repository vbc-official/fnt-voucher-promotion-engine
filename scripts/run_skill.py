#!/usr/bin/env python3
"""Python runner and input validator for fnt-voucher-promotion-engine."""

import argparse
import json
import sys
from pathlib import Path
from typing import Any, Dict, List

SKILL_SPEC: Dict[str, Any] = json.loads(r"""{
  "id": "417",
  "slug": "fnt-voucher-promotion-engine",
  "title": "Xây dựng Engine tính khuyến mãi, mã giảm giá và chống lạm dụng voucher",
  "description": "Thiết kế hệ thống tính toán khuyến mãi và mã giảm giá linh hoạt (giảm %, giảm tiền, miễn phí ship, mua X tặng Y, xếp chồng ưu đãi), kiểm soát ngân sách tối đa và chống lạm dụng (race condition vượt lượt dùng, tạo nick ảo).",
  "category": "Tích hợp Web/App & Fintech Việt Nam",
  "language": "vi",
  "nd30Compliant": false,
  "inputsRequired": [
    {
      "field": "Cấu hình chiến dịch Voucher",
      "detail": "Loại giảm (FIXED, PERCENT, FREE_SHIP), giá trị giảm, mức giảm tối đa (max_discount), đơn tối thiểu (min_order_value), tổng lượt dùng và lượt dùng/user."
    },
    {
      "field": "Phạm vi áp dụng (Eligibility Rules)",
      "detail": "Danh sách sản phẩm/danh mục áp dụng hoặc loại trừ, nhóm khách hàng (New User, VIP), phương thức thanh toán."
    },
    {
      "field": "Quy tắc xếp chồng (Stacking Policy)",
      "detail": "Cho phép hay không cho phép dùng đồng thời Voucher sàn + Voucher shop + Freeship và thứ tự tính toán."
    },
    {
      "field": "Giỏ hàng đầu vào",
      "detail": "Danh sách sản phẩm (sku, unit_price, quantity, category_id) và phí vận chuyển tạm tính."
    }
  ],
  "workflowSteps": [
    {
      "stepTitle": "Kiểm tra điều kiện hợp lệ (Validation Pipeline)",
      "actions": [
        "Kiểm tra thời gian hiệu lực (start_at <= now <= end_at), trạng thái active, tổng lượt đã dùng < usage_limit và số lần user hiện tại đã dùng < per_user_limit.",
        "Kiểm tra điều kiện giỏ hàng: tổng tiền các sản phẩm đủ điều kiện >= min_order_value, khớp nhóm khách hàng và phương thức thanh toán."
      ]
    },
    {
      "stepTitle": "Tính toán giá trị giảm và phân bổ xuống từng dòng hàng (Proration)",
      "actions": [
        "Áp dụng thứ tự tính chuẩn: Giá gốc -> Khuyến mãi sản phẩm/Combo -> Voucher giảm giá đơn hàng -> Voucher Freeship.",
        "Phân bổ tổng tiền giảm của Voucher xuống từng item theo tỷ lệ `(item_subtotal / eligible_subtotal) * total_discount`, phần dư làm tròn (1-2 đồng) cộng vào item cuối cùng để tổng khớp 100%."
      ]
    },
    {
      "stepTitle": "Khóa lượt sử dụng nguyên tử (Atomic Claim) khi tạo đơn",
      "actions": [
        "Thực hiện câu lệnh nguyên tử: `UPDATE vouchers SET used_count = used_count + 1 WHERE id = :id AND used_count < usage_limit` ngay trong DB Transaction tạo đơn.",
        "Chèn bản ghi vào `voucher_redemptions` với khóa UNIQUE hoặc kiểm tra đếm số lượt của user (`SELECT COUNT(*) ... FOR UPDATE`) để chặn một tài khoản dùng quá số lần."
      ]
    },
    {
      "stepTitle": "Chống lạm dụng Voucher (Anti-Abuse Controls)",
      "actions": [
        "Với mã dành cho khách hàng mới (New User), kiểm tra trùng lặp theo số điện thoại đã chuẩn hóa, device fingerprint hoặc địa chỉ giao hàng thay vì chỉ kiểm tra user_id.",
        "Áp dụng rate-limit cho API kiểm tra mã (apply-voucher) để chặn bot dò mã ngẫu nhiên (brute-force)."
      ]
    },
    {
      "stepTitle": "Hoàn trả lượt Voucher khi đơn hàng bị hủy/hết hạn",
      "actions": [
        "Nếu đơn hàng chuyển sang CANCELLED hoặc EXPIRED trước khi giao, giảm `used_count` đi 1 (với điều kiện `used_count > 0`) và đánh dấu bản ghi `voucher_redemptions` là RELEASED.",
        "Khi khách hoàn trả 1 phần đơn hàng, tính số tiền hoàn dựa trên giá thực thu sau khi đã phân bổ giảm giá (không hoàn theo giá gốc)."
      ]
    }
  ],
  "rules": [
    "Giá trị giảm phần trăm có trần: `discount = Math.min(Math.floor(eligible_subtotal * percent / 100), max_discount_cap)`.",
    "Phân bổ giảm giá item i: `item_discount[i] = Math.floor((item_subtotal[i] / eligible_subtotal) * total_discount)`; phần dư `remainder = total_discount - sum(item_discount)` gán cho item cuối.",
    "Atomic usage check: luôn dùng `WHERE used_count < usage_limit` trực tiếp trong câu lệnh UPDATE thay vì đọc ra JS rồi kiểm tra."
  ],
  "pitfalls": [
    "Không đặt trần `max_discount_cap` cho mã giảm % hoặc tính % trên tổng cả phí ship gây lỗ nặng cho doanh nghiệp.",
    "Đọc `used_count` lên ứng dụng, kiểm tra `< limit` rồi mới UPDATE khiến 50 request đồng thời đều vượt qua kiểm tra cùng lúc.",
    "Không phân bổ giảm giá xuống từng dòng hàng nên khi khách trả 1 món trong đơn 3 món lại hoàn nhầm toàn bộ giá gốc hoặc âm tiền."
  ],
  "checklist": [
    "PromotionEngine thuần (pure function) tính toán giảm giá và phân bổ từng dòng hàng.",
    "DB Transaction giữ/trừ lượt voucher nguyên tử (`used_count < usage_limit`) và hoàn lượt khi hủy đơn.",
    "Rate limiter trên endpoint thử mã giảm giá và kiểm tra chống lạm dụng SĐT/thiết bị.",
    "Bộ unit test kiểm chứng làm tròn proration không lệch 1 đồng."
  ]
}""")


def build_template() -> Dict[str, str]:
    """Create starter JSON keyed by every required field."""
    return {item["field"]: "" for item in SKILL_SPEC["inputsRequired"]}


def validate_payload(payload: Dict[str, Any]) -> Dict[str, Any]:
    """Validate input JSON against required fields."""
    missing: List[str] = []
    present: List[str] = []
    for item in SKILL_SPEC["inputsRequired"]:
        field = item["field"]
        val = payload.get(field)
        if val is None or (isinstance(val, str) and not val.strip()):
            missing.append(field)
        else:
            present.append(field)
    total = len(SKILL_SPEC["inputsRequired"])
    score = round((len(present) / total) * 100, 1) if total else 100.0
    return {
        "skill": SKILL_SPEC["slug"],
        "ready": len(missing) == 0,
        "readinessPercent": score,
        "presentFields": present,
        "missingFields": missing,
    }


def render_runbook(payload: Dict[str, Any]) -> str:
    """Render structured Markdown runbook from supplied inputs."""
    lines = [
        f"# Runbook: [{SKILL_SPEC['id']}] {SKILL_SPEC['title']}",
        f"- Category: {SKILL_SPEC['category']}",
        "",
        "## Provided Inputs",
    ]
    for item in SKILL_SPEC["inputsRequired"]:
        field = item["field"]
        lines.append(f"- **{field}**: {payload.get(field, '<missing>')}")
    lines.append("")
    lines.append("## Workflow Steps")
    for idx, step in enumerate(SKILL_SPEC["workflowSteps"], start=1):
        lines.append(f"{idx}. **{step['stepTitle']}**")
        for act in step["actions"]:
            lines.append(f"   - {act}")
    lines.append("")
    lines.append("## Checklist")
    for chk in SKILL_SPEC["checklist"]:
        lines.append(f"- [ ] {chk}")
    return "\n".join(lines)


def main() -> int:
    parser = argparse.ArgumentParser(description=f"Runner for {SKILL_SPEC['slug']}")
    parser.add_argument("--info", action="store_true")
    parser.add_argument("--checklist", action="store_true")
    parser.add_argument("--template", metavar="FILE")
    parser.add_argument("--validate", metavar="FILE")
    parser.add_argument("--runbook", metavar="FILE")
    args = parser.parse_args()

    if args.template:
        out_path = Path(args.template)
        out_path.write_text(json.dumps(build_template(), indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        print(f"Wrote starter input template to {out_path}")
        return 0
    if args.validate:
        data = json.loads(Path(args.validate).read_text(encoding="utf-8"))
        report = validate_payload(data)
        print(json.dumps(report, indent=2, ensure_ascii=False))
        return 0 if report["ready"] else 2
    if args.runbook:
        data = json.loads(Path(args.runbook).read_text(encoding="utf-8"))
        print(render_runbook(data))
        return 0
    if args.checklist:
        for idx, chk in enumerate(SKILL_SPEC["checklist"], start=1):
            print(f"{idx}. [ ] {chk}")
        return 0

    print(json.dumps({
        "id": SKILL_SPEC["id"],
        "slug": SKILL_SPEC["slug"],
        "title": SKILL_SPEC["title"],
        "category": SKILL_SPEC["category"],
        "requiredInputCount": len(SKILL_SPEC["inputsRequired"]),
        "workflowStepCount": len(SKILL_SPEC["workflowSteps"]),
    }, indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())

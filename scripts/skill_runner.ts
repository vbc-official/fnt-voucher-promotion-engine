import fs from "node:fs";
import path from "node:path";

export interface SkillInputSpec {
  field: string;
  detail: string;
}

export interface WorkflowStepSpec {
  stepTitle: string;
  actions: string[];
}

export interface SkillSpecification {
  id: string;
  slug: string;
  title: string;
  description: string;
  category: string;
  language: string;
  inputsRequired: SkillInputSpec[];
  workflowSteps: WorkflowStepSpec[];
  rules: string[];
  pitfalls: string[];
  checklist: string[];
}

export interface ValidationSummary {
  slug: string;
  ready: boolean;
  readinessPercent: number;
  presentFields: string[];
  missingFields: string[];
}

export const SKILL_SPEC: SkillSpecification = {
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
};

export function createInputTemplate(): Record<string, string> {
  const template: Record<string, string> = {};
  for (const item of SKILL_SPEC.inputsRequired) {
    template[item.field] = "";
  }
  return template;
}

export function validateSkillInput(payload: Record<string, unknown>): ValidationSummary {
  const presentFields: string[] = [];
  const missingFields: string[] = [];
  for (const item of SKILL_SPEC.inputsRequired) {
    const raw = payload[item.field];
    const hasValue = raw !== undefined && raw !== null && String(raw).trim().length > 0;
    if (hasValue) presentFields.push(item.field);
    else missingFields.push(item.field);
  }
  const total = SKILL_SPEC.inputsRequired.length;
  const readinessPercent = total > 0 ? Math.round((presentFields.length / total) * 1000) / 10 : 100;
  return { slug: SKILL_SPEC.slug, ready: missingFields.length === 0, readinessPercent, presentFields, missingFields };
}

export function buildDetailedAuditReport(payload: Record<string, unknown>): string {
  const summary = validateSkillInput(payload);
  const lines: string[] = [
    `# Audit Report: [${SKILL_SPEC.id}] ${SKILL_SPEC.title}`,
    `- Ready: ${summary.ready}`,
    `- Readiness: ${summary.readinessPercent}%`,
    `- Missing: ${summary.missingFields.join(", ") || "None"}`,
    "",
    "## Workflow Steps",
  ];
  SKILL_SPEC.workflowSteps.forEach((step, idx) => {
    lines.push(`${idx + 1}. **${step.stepTitle}**`);
    step.actions.forEach((a) => lines.push(`   - ${a}`));
  });
  lines.push("", "## Guardrails");
  SKILL_SPEC.rules.forEach((r) => lines.push(`- ${r}`));
  return lines.join("\n");
}

function runCli(): void {
  const args = process.argv.slice(2);
  if (args.includes("--checklist")) {
    console.log(SKILL_SPEC.checklist.map((item, idx) => `${idx + 1}. [ ] ${item}`).join("\n"));
    return;
  }
  const tplIdx = args.indexOf("--template");
  if (tplIdx !== -1 && args[tplIdx + 1]) {
    const outPath = path.resolve(args[tplIdx + 1]);
    fs.writeFileSync(outPath, JSON.stringify(createInputTemplate(), null, 2) + "\n", "utf8");
    console.log("Wrote template:", outPath);
    return;
  }
  const valIdx = args.indexOf("--validate");
  if (valIdx !== -1 && args[valIdx + 1]) {
    const parsed = JSON.parse(fs.readFileSync(path.resolve(args[valIdx + 1]), "utf8")) as Record<string, unknown>;
    const result = validateSkillInput(parsed);
    console.log(JSON.stringify(result, null, 2));
    if (!result.ready) process.exitCode = 2;
    return;
  }
  console.log(JSON.stringify({
    id: SKILL_SPEC.id,
    slug: SKILL_SPEC.slug,
    title: SKILL_SPEC.title,
    category: SKILL_SPEC.category,
    inputs: SKILL_SPEC.inputsRequired.map((x) => x.field),
  }, null, 2));
}

if (process.argv[1] && process.argv[1].endsWith("skill_runner.ts")) {
  runCli();
}

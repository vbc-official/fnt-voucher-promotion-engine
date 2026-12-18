#!/usr/bin/env bash
set -euo pipefail

SKILL_ID="417"
SKILL_SLUG="fnt-voucher-promotion-engine"
REPO_URL="https://github.com/vbc-official/fnt-voucher-promotion-engine.git"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

show_help() {
  cat <<EOF
Usage: bash scripts/quickstart.sh [--info | --inputs | --checklist | --template FILE | --validate FILE | --install DIR]
Skill: [${SKILL_ID}] ${SKILL_SLUG}
EOF
}

show_info() {
  printf 'Skill ID: %s\n' "${SKILL_ID}"
  printf 'Slug:     %s\n' "${SKILL_SLUG}"
  printf 'Repo:     %s\n' "${REPO_URL}"
}

show_inputs() {
  printf 'Required inputs for %s:\n' "${SKILL_SLUG}"
  printf '  - %s: %s\n' "Cấu hình chiến dịch Voucher" "Loại giảm (FIXED, PERCENT, FREE_SHIP), giá trị giảm, mức giảm tối đa (max_discount), đơn tối thiểu (min_order_value), tổng lượt dùng và lượt dùng/user."
  printf '  - %s: %s\n' "Phạm vi áp dụng (Eligibility Rules)" "Danh sách sản phẩm/danh mục áp dụng hoặc loại trừ, nhóm khách hàng (New User, VIP), phương thức thanh toán."
  printf '  - %s: %s\n' "Quy tắc xếp chồng (Stacking Policy)" "Cho phép hay không cho phép dùng đồng thời Voucher sàn + Voucher shop + Freeship và thứ tự tính toán."
  printf '  - %s: %s\n' "Giỏ hàng đầu vào" "Danh sách sản phẩm (sku, unit_price, quantity, category_id) và phí vận chuyển tạm tính."
}

show_checklist() {
  printf 'Verification checklist for %s:\n' "${SKILL_SLUG}"
  printf '%s\n' "1. [ ] PromotionEngine thuần (pure function) tính toán giảm giá và phân bổ từng dòng hàng."
  printf '%s\n' "2. [ ] DB Transaction giữ/trừ lượt voucher nguyên tử (`used_count < usage_limit`) và hoàn lượt khi hủy đơn."
  printf '%s\n' "3. [ ] Rate limiter trên endpoint thử mã giảm giá và kiểm tra chống lạm dụng SĐT/thiết bị."
  printf '%s\n' "4. [ ] Bộ unit test kiểm chứng làm tròn proration không lệch 1 đồng."
}

MODE="${1:---info}"
case "${MODE}" in
  --help|-h) show_help ;;
  --info) show_info ;;
  --inputs) show_inputs ;;
  --checklist) show_checklist ;;
  --template)
    OUT_FILE="${2:-input-template.json}"
    if command -v python >/dev/null 2>&1; then python "${SCRIPT_DIR}/run_skill.py" --template "${OUT_FILE}"; else node "${SCRIPT_DIR}/validate_skill.js" --template "${OUT_FILE}"; fi
    ;;
  --validate)
    IN_FILE="${2:?Missing input JSON file path}"
    if command -v python >/dev/null 2>&1; then python "${SCRIPT_DIR}/run_skill.py" --validate "${IN_FILE}"; else node "${SCRIPT_DIR}/validate_skill.js" --validate "${IN_FILE}"; fi
    ;;
  --install)
    TARGET_DIR="${2:-.agents/skills/${SKILL_SLUG}}"
    git clone "${REPO_URL}" "${TARGET_DIR}"
    ;;
  *)
    show_help
    exit 1
    ;;
esac

<#
.SYNOPSIS
PowerShell runner for standalone skill repository fnt-voucher-promotion-engine.
#>
[CmdletBinding()]
param(
    [ValidateSet('Info', 'Checklist', 'Template', 'Validate', 'InstallLocal')]
    [string]$Mode = 'Info',
    [string]$Path = '',
    [string]$TargetDir = '.agents/skills/fnt-voucher-promotion-engine'
)

$ErrorActionPreference = 'Stop'
$SkillId = '417'
$SkillSlug = 'fnt-voucher-promotion-engine'
$RepoUrl = 'https://github.com/vbc-official/fnt-voucher-promotion-engine.git'

$RequiredInputs = @(
    @{ Field = 'Cấu hình chiến dịch Voucher'; Detail = 'Loại giảm (FIXED, PERCENT, FREE_SHIP), giá trị giảm, mức giảm tối đa (max_discount), đơn tối thiểu (min_order_value), tổng lượt dùng và lượt dùng/user.' },
    @{ Field = 'Phạm vi áp dụng (Eligibility Rules)'; Detail = 'Danh sách sản phẩm/danh mục áp dụng hoặc loại trừ, nhóm khách hàng (New User, VIP), phương thức thanh toán.' },
    @{ Field = 'Quy tắc xếp chồng (Stacking Policy)'; Detail = 'Cho phép hay không cho phép dùng đồng thời Voucher sàn + Voucher shop + Freeship và thứ tự tính toán.' },
    @{ Field = 'Giỏ hàng đầu vào'; Detail = 'Danh sách sản phẩm (sku, unit_price, quantity, category_id) và phí vận chuyển tạm tính.' }
)
$Checklist = @(
    'PromotionEngine thuần (pure function) tính toán giảm giá và phân bổ từng dòng hàng.',
    'DB Transaction giữ/trừ lượt voucher nguyên tử (`used_count < usage_limit`) và hoàn lượt khi hủy đơn.',
    'Rate limiter trên endpoint thử mã giảm giá và kiểm tra chống lạm dụng SĐT/thiết bị.',
    'Bộ unit test kiểm chứng làm tròn proration không lệch 1 đồng.'
)

switch ($Mode) {
    'Info' {
        [PSCustomObject]@{
            Id = $SkillId
            Slug = $SkillSlug
            Title = 'Xây dựng Engine tính khuyến mãi, mã giảm giá và chống lạm dụng voucher'
            Category = 'Tích hợp Web/App & Fintech Việt Nam'
            RequiredInputs = $RequiredInputs.Count
            ChecklistItems = $Checklist.Count
            CloneCommand = "git clone $RepoUrl $TargetDir"
        } | Format-List
    }
    'Checklist' {
        for ($i = 0; $i -lt $Checklist.Count; $i++) {
            Write-Output ("{0}. [ ] {1}" -f ($i + 1), $Checklist[$i])
        }
    }
    'Template' {
        $outPath = if ($Path) { $Path } else { "$SkillSlug-input.json" }
        $tpl = [ordered]@{}
        foreach ($item in $RequiredInputs) { $tpl[$item.Field] = '' }
        $tpl | ConvertTo-Json -Depth 4 | Set-Content -Path $outPath -Encoding UTF8
        Write-Output "Created template at $outPath"
    }
    'Validate' {
        if (-not $Path -or -not (Test-Path $Path)) { throw "Provide an existing JSON file via -Path." }
        $payload = Get-Content -Path $Path -Raw -Encoding UTF8 | ConvertFrom-Json
        $missing = @()
        $present = @()
        foreach ($item in $RequiredInputs) {
            $f = $item.Field
            $val = $payload.$f
            if ($null -eq $val -or [string]::IsNullOrWhiteSpace([string]$val)) { $missing += $f } else { $present += $f }
        }
        [PSCustomObject]@{ Skill = $SkillSlug; Ready = ($missing.Count -eq 0); Present = $present; Missing = $missing } | ConvertTo-Json -Depth 4
        if ($missing.Count -gt 0) { exit 2 }
    }
    'InstallLocal' {
        git clone $RepoUrl $TargetDir
    }
}

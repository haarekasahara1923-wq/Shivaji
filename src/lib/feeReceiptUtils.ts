/**
 * Shared Fee Receipt PDF / Print HTML generator.
 * Each receipt renders on one A4 portrait page:
 *   Upper Half = OFFICE COPY
 *   Lower Half = PARENT COPY
 */

export function convertAmountToWords(num: number): string {
  const ones = [
    '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen',
  ]
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety']
  const n = Math.floor(Math.abs(num || 0))
  if (n === 0) return 'Zero Rupees Only'

  function toWords(val: number): string {
    if (val < 20) return ones[val]
    if (val < 100) return tens[Math.floor(val / 10)] + (val % 10 ? ' ' + ones[val % 10] : '')
    if (val < 1000) return ones[Math.floor(val / 100)] + ' Hundred' + (val % 100 ? ' ' + toWords(val % 100) : '')
    if (val < 100000) return toWords(Math.floor(val / 1000)) + ' Thousand' + (val % 1000 ? ' ' + toWords(val % 1000) : '')
    if (val < 10000000) return toWords(Math.floor(val / 100000)) + ' Lakh' + (val % 100000 ? ' ' + toWords(val % 100000) : '')
    return toWords(Math.floor(val / 10000000)) + ' Crore' + (val % 10000000 ? ' ' + toWords(val % 10000000) : '')
  }

  return `${toWords(n)} Rupees Only`
}

export interface PrintableReceiptItem {
  receipt: {
    id?: string
    receiptNo?: string | null
    amount: number | string
    mode?: string | null
    notes?: string | null
    createdAt?: string | Date | null
  }
  student: {
    fullName: string
    scholarNo?: string | null
    studentId?: string | null
    fatherName?: string | null
    courseName?: string | null
    phone?: string | null
    parentPhone?: string | null
  }
  installmentLabel?: string
}

const MODE_LABELS: Record<string, string> = {
  CASH: 'Cash',
  UPI: 'UPI',
  BANK_TRANSFER: 'Bank Transfer',
  CHEQUE: 'Cheque',
  CARD: 'Card',
  ONLINE: 'Online',
}

function buildReceiptCopyHTML(
  item: PrintableReceiptItem,
  tenant: any,
  copyType: 'OFFICE COPY' | 'PARENT COPY'
): string {
  const { receipt, student, installmentLabel } = item
  const schoolName = tenant?.name || 'School'
  const schoolAddress = tenant?.address || ''
  const schoolPhone = tenant?.phone || ''
  const schoolEmail = tenant?.email || ''
  const logoUrl = tenant?.logo || ''
  const directorSign = tenant?.directorSign || ''
  const schoolCode = tenant?.schoolCode || ''

  const depositDate = receipt.createdAt
    ? new Date(receipt.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
    : new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })

  const paidAmount = parseFloat(String(receipt.amount || 0))
  const modeLabel = MODE_LABELS[receipt.mode || 'CASH'] || receipt.mode || 'Cash'
  const amtWords = convertAmountToWords(paidAmount)
  const desc = installmentLabel || receipt.notes || 'School Tuition / Fee Deposit'
  const copyBadgeColor = copyType === 'OFFICE COPY' ? '#1e40af' : '#065f46'
  const copyBadgeBg = copyType === 'OFFICE COPY' ? '#dbeafe' : '#d1fae5'

  return `
  <div class="receipt-half">
    <div class="header">
      <div class="logo-box">
        ${logoUrl ? `<img src="${logoUrl}" alt="Logo" onerror="this.parentElement.textContent='🏫'"/>` : '🏫'}
      </div>
      <div class="school-info">
        <div class="school-name">${schoolName.toUpperCase()}</div>
        <div class="school-sub">
          ${schoolAddress ? `📍 ${schoolAddress} &nbsp;` : ''}
          ${schoolPhone ? `📞 ${schoolPhone}` : ''}${schoolPhone && schoolEmail ? ' &nbsp;|&nbsp; ' : ''}${schoolEmail ? `✉ ${schoolEmail}` : ''}
          ${schoolCode ? ` &nbsp;|&nbsp; Code: ${schoolCode}` : ''}
        </div>
      </div>
      <div class="rec-badge">
        <div class="rec-badge-lbl">Receipt No.</div>
        <div class="rec-badge-no">${receipt.receiptNo || 'N/A'}</div>
        <div class="rec-badge-dt">${depositDate}</div>
      </div>
    </div>

    <div class="title-band">
      <span>✦ &nbsp; Fee Payment Receipt &nbsp; ✦</span>
      <span class="copy-pill" style="background:${copyBadgeBg};color:${copyBadgeColor};">${copyType}</span>
    </div>

    <div class="body">
      <div class="stu-grid">
        <div class="stu-cell"><div class="lbl">Scholar No.</div><div class="val" style="color:#1a3c5e;font-weight:700;">${student.scholarNo || student.studentId || '—'}</div></div>
        <div class="stu-cell"><div class="lbl">Student Name</div><div class="val">${student.fullName}</div></div>
        <div class="stu-cell"><div class="lbl">Father's Name</div><div class="val">${student.fatherName || '—'}</div></div>
        <div class="stu-cell"><div class="lbl">Class / Course</div><div class="val">${student.courseName || '—'}</div></div>
        <div class="stu-cell"><div class="lbl">Contact</div><div class="val">${student.parentPhone || student.phone || '—'}</div></div>
        <div class="stu-cell"><div class="lbl">Payment Mode</div><div class="val">${modeLabel}</div></div>
      </div>

      <table class="fee">
        <thead><tr><th>#</th><th>Description</th><th>Type</th><th>Date</th><th>Amount (₹)</th></tr></thead>
        <tbody>
          <tr><td>1</td><td>${desc}</td><td>Fee Deposit</td><td>${depositDate}</td><td>₹${paidAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td></tr>
        </tbody>
        <tfoot><tr><td colspan="4">Total Amount Received</td><td>₹${paidAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td></tr></tfoot>
      </table>

      <div class="words"><strong>Amount in Words:</strong> ${amtWords}</div>

      <div class="footer">
        <span class="stamp">PAID</span>
        <div class="note">
          <strong>Note:</strong>
          • Computer-generated receipt. Please retain for records.
          • Valid without physical stamp if system-generated.
        </div>
        <div class="sig">
          <div class="sig-line">
            ${directorSign ? `<img src="${directorSign}" alt="Signature"/>` : ''}
          </div>
          <div class="sig-lbl">Auth. Signatory</div>
          <div class="sig-sub">${schoolName}</div>
        </div>
      </div>
    </div>
  </div>`
}

export function generateDualReceiptPrintHTML(items: PrintableReceiptItem[], tenant: any): string {
  const pagesHtml = items
    .map(
      (item) => `
      <div class="a4-page">
        ${buildReceiptCopyHTML(item, tenant, 'OFFICE COPY')}
        <div class="cut-line">
          <span>✂ &nbsp; CUT HERE &nbsp; ✂</span>
        </div>
        ${buildReceiptCopyHTML(item, tenant, 'PARENT COPY')}
      </div>`
    )
    .join('')

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"/>
<title>Fee Receipts (${items.length})</title>
<style>
@import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700;800;900&display=swap');
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:'Inter',sans-serif;background:#f0f4f8;padding:16px;-webkit-print-color-adjust:exact;print-color-adjust:exact;}
.a4-page{width:210mm;min-height:282mm;margin:0 auto 24px auto;background:#fff;box-shadow:0 4px 28px rgba(0,0,0,0.12);border-radius:8px;overflow:hidden;padding:10px 14px;display:flex;flex-direction:column;justify-content:space-between;page-break-after:always;}
.receipt-half{border:1.5px solid #cbd5e1;border-radius:8px;overflow:hidden;background:#fff;}
.header{background:linear-gradient(135deg,#1a3c5e 0%,#0f2540 100%);color:#fff;padding:10px 16px;display:flex;align-items:center;gap:12px;}
.logo-box{width:46px;height:46px;border-radius:8px;background:rgba(255,255,255,0.12);display:flex;align-items:center;justify-content:center;font-size:24px;flex-shrink:0;overflow:hidden;}
.logo-box img{width:100%;height:100%;object-fit:cover;}
.school-info{flex:1;}
.school-name{font-size:14px;font-weight:800;letter-spacing:.4px;line-height:1.2;}
.school-sub{font-size:9.5px;color:rgba(255,255,255,.78);margin-top:2px;line-height:1.35;}
.rec-badge{background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.28);border-radius:8px;padding:6px 12px;text-align:center;flex-shrink:0;}
.rec-badge-lbl{font-size:8px;text-transform:uppercase;letter-spacing:1.2px;color:rgba(255,255,255,.7);}
.rec-badge-no{font-size:13px;font-weight:800;color:#fbbf24;margin-top:1px;}
.rec-badge-dt{font-size:9px;color:rgba(255,255,255,.75);margin-top:1px;}
.title-band{background:#fbbf24;padding:4px 14px;font-size:10px;font-weight:800;letter-spacing:2px;text-transform:uppercase;color:#1a3c5e;display:flex;justify-content:space-between;align-items:center;}
.copy-pill{padding:2px 8px;border-radius:4px;font-size:9.5px;font-weight:900;letter-spacing:1px;}
.body{padding:10px 14px;}
.stu-grid{display:grid;grid-template-columns:1fr 1fr 1fr;border:1px solid #e2e8f0;border-radius:6px;overflow:hidden;margin-bottom:8px;}
.stu-cell{padding:5px 10px;border-bottom:1px solid #e2e8f0;border-right:1px solid #e2e8f0;}
.stu-cell:nth-child(3n){border-right:none;}
.stu-cell:nth-child(n+4){border-bottom:none;}
.lbl{font-size:8px;text-transform:uppercase;letter-spacing:.7px;color:#64748b;font-weight:700;margin-bottom:1px;}
.val{font-size:11px;font-weight:600;color:#0f172a;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
table.fee{width:100%;border-collapse:collapse;margin-bottom:7px;}
table.fee thead tr{background:#1a3c5e;color:#fff;}
table.fee th{padding:5px 10px;font-size:9.5px;text-align:left;font-weight:700;letter-spacing:.3px;}
table.fee th:last-child{text-align:right;}
table.fee tbody tr:nth-child(even){background:#f8fafc;}
table.fee td{padding:5px 10px;font-size:11px;border-bottom:1px solid #e2e8f0;}
table.fee td:last-child{text-align:right;font-weight:700;}
table.fee tfoot tr{background:#ecfdf5;}
table.fee tfoot td{padding:6px 10px;font-weight:800;font-size:11.5px;border-top:1.5px solid #10b981;}
table.fee tfoot td:last-child{color:#059669;text-align:right;}
.words{background:#fffbeb;border:1px dashed #f59e0b;border-radius:6px;padding:5px 10px;margin-bottom:8px;font-size:10.5px;color:#78350f;}
.footer{display:flex;justify-content:space-between;align-items:flex-end;padding-top:6px;border-top:1px solid #e2e8f0;position:relative;}
.note{font-size:8.5px;color:#64748b;max-width:340px;line-height:1.4;}
.sig{text-align:center;min-width:140px;}
.sig-line{width:140px;height:28px;border-bottom:1px solid #0f172a;margin-bottom:3px;display:flex;align-items:flex-end;justify-content:center;}
.sig-line img{max-height:26px;max-width:130px;object-fit:contain;}
.sig-lbl{font-size:9px;font-weight:800;color:#0f172a;text-transform:uppercase;letter-spacing:.3px;}
.sig-sub{font-size:8px;color:#64748b;}
.stamp{position:absolute;top:-6px;right:160px;border:2px solid #10b981;border-radius:6px;padding:2px 10px;font-size:13px;font-weight:900;color:#10b981;transform:rotate(-8deg);letter-spacing:2px;opacity:.85;}
.cut-line{display:flex;align-items:center;margin:6px 0;text-align:center;color:#94a3b8;font-size:9px;font-weight:700;letter-spacing:2px;}
.cut-line::before,.cut-line::after{content:'';flex:1;border-bottom:1.5px dashed #94a3b8;}
.cut-line span{padding:0 10px;}
@media print{
  body{background:#fff;padding:0;}
  .a4-page{width:100%;min-height:280mm;margin:0;box-shadow:none;padding:6mm 8mm;page-break-after:always;}
  @page{margin:0;size:A4 portrait;}
}
</style>
</head>
<body>
${pagesHtml}
<script>window.onload=function(){window.print()}</script>
</body>
</html>`
}

export function openReceiptsPrintWindow(
  items: PrintableReceiptItem[],
  tenant: any,
  providedWin?: Window | null
) {
  if (!items || items.length === 0) {
    alert('No fee receipts found to print.')
    return
  }
  const html = generateDualReceiptPrintHTML(items, tenant)
  if (providedWin) {
    providedWin.document.open()
    providedWin.document.write(html)
    providedWin.document.close()
  } else {
    const win = window.open('', '_blank', 'width=960,height=750')
    if (!win) {
      alert('Please allow popups for this site to download/print receipts.')
      return
    }
    win.document.open()
    win.document.write(html)
    win.document.close()
  }
}

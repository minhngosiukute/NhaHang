import { Invoice } from '../types';
import { formatDateTimeVN, formatVND } from './format';

const SOURCE_LABELS: Record<Invoice['source'], string> = {
  room: 'Tiền phòng khách sạn',
  restaurant: 'Dịch vụ nhà hàng',
  combo: 'Combo Phòng & Nhà hàng',
};

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildInvoiceHtmlDocument(invoice: Invoice): string {
  const paymentLabel = invoice.paymentMethod === 'cash' ? 'Tiền mặt' : 'Chuyển khoản (QR)';
  const customerDisplay = `${escapeHtml(invoice.customerOrTable)}${
    invoice.roomNumber ? ` (Phòng ${escapeHtml(invoice.roomNumber)})` : ''
  }`;
  const roleLabel =
    invoice.createdByRole === 'admin'
      ? 'Quản lý'
      : invoice.createdByRole === 'staff'
        ? 'Nhân viên'
        : '';
  const creatorDisplay = invoice.createdByName
    ? `${invoice.createdByName}${invoice.createdByEmail ? ` / ${invoice.createdByEmail}` : ''}${
        roleLabel ? ` (${roleLabel})` : ''
      }`
    : 'Hệ thống / Không rõ';
  const updaterBlock = invoice.updatedByName
    ? `
      <div>
        <div class="meta-label">Cập nhật gần nhất</div>
        <div class="meta-val">${escapeHtml(invoice.updatedByName)}${
          invoice.updatedAt ? ` · <span class="mono">${escapeHtml(formatDateTimeVN(invoice.updatedAt))}</span>` : ''
        }</div>
      </div>`
    : '';

  const surchargeAmount = invoice.surchargeAmount ?? 0;
  const surchargeRow =
    surchargeAmount > 0
      ? `
            <tr>
              <td>
                Phụ thu lưu trú${
                  invoice.surchargeNote
                    ? `<div class="muted" style="font-size:11px;margin-top:2px;">${escapeHtml(
                        invoice.surchargeNote
                      )}</div>`
                    : ''
                }
              </td>
              <td class="right mono">-</td>
              <td class="right mono">-</td>
              <td class="right mono bold">${escapeHtml(formatVND(surchargeAmount))}</td>
            </tr>`
      : '';

  const roomSection =
    invoice.roomAmount > 0 || surchargeAmount > 0
      ? `
      <div class="section">
        <div class="section-title">Chi tiết lưu trú</div>
        <table>
          <thead>
            <tr>
              <th>Hạng mục</th>
              <th class="right">Số đêm</th>
              <th class="right">Đơn giá</th>
              <th class="right">Thành tiền</th>
            </tr>
          </thead>
          <tbody>
            ${
              invoice.roomAmount > 0
                ? `
            <tr>
              <td>Tiền phòng ${escapeHtml(invoice.roomNumber || '')}</td>
              <td class="right mono">${invoice.details.nights || 1}</td>
              <td class="right mono">${escapeHtml(
                formatVND(invoice.details.pricePerNight || invoice.roomAmount)
              )}</td>
              <td class="right mono bold">${escapeHtml(formatVND(invoice.roomAmount))}</td>
            </tr>`
                : ''
            }
            ${surchargeRow}
          </tbody>
        </table>
      </div>
    `
      : '';

  const restaurantItemsSection =
    invoice.details.restaurantItems && invoice.details.restaurantItems.length > 0
      ? `
      <div class="section">
        <div class="section-title">Chi tiết món ăn &amp; đồ uống</div>
        <table>
          <thead>
            <tr>
              <th>Tên món</th>
              <th class="right">SL</th>
              <th class="right">Đơn giá</th>
              <th class="right">Thành tiền</th>
            </tr>
          </thead>
          <tbody>
            ${invoice.details.restaurantItems
              .map(
                (item) => `
              <tr>
                <td>${escapeHtml(item.name)}</td>
                <td class="right mono">${item.quantity}</td>
                <td class="right mono">${escapeHtml(formatVND(item.price))}</td>
                <td class="right mono bold">${escapeHtml(
                  formatVND(item.price * item.quantity)
                )}</td>
              </tr>
            `
              )
              .join('')}
          </tbody>
        </table>
      </div>
    `
      : '';

  const chargedTablesSection =
    invoice.details.chargedTables && invoice.details.chargedTables.length > 0
      ? `
      <div class="section">
        <div class="section-title">Dịch vụ nhà hàng ghi nợ vào phòng</div>
        ${invoice.details.chargedTables
          .map(
            (charge) => `
          <div class="charge-group">
            <div class="charge-header">
              <span>${escapeHtml(charge.tableName)}</span>
              <span class="mono">${escapeHtml(formatDateTimeVN(charge.chargedAt))}</span>
            </div>
            <table>
              <tbody>
                ${charge.items
                  .map(
                    (item) => `
                  <tr>
                    <td>${escapeHtml(item.name)} <span class="muted">× ${item.quantity}</span></td>
                    <td class="right mono">${escapeHtml(
                      formatVND(item.price * item.quantity)
                    )}</td>
                  </tr>
                `
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
        `
          )
          .join('')}
      </div>
    `
      : '';

  return `<!doctype html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <title>Hóa đơn ${escapeHtml(invoice.code)} - An Nhiên HMS</title>
  <style>
    @page { size: A5 portrait; margin: 12mm; }
    * { box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
      color: #0f172a;
      background: #ffffff;
      margin: 0;
      padding: 24px;
      font-size: 13px;
      line-height: 1.5;
    }
    .receipt {
      max-width: 680px;
      margin: 0 auto;
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      padding: 24px;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      border-bottom: 2px solid #0f766e;
      padding-bottom: 14px;
      margin-bottom: 16px;
    }
    .brand { font-size: 18px; font-weight: 700; color: #0f766e; }
    .brand-sub { font-size: 12px; color: #64748b; margin-top: 2px; }
    .doc-title { text-align: right; }
    .doc-title h1 { margin: 0; font-size: 16px; text-transform: uppercase; letter-spacing: 0.03em; }
    .doc-code { font-family: ui-monospace, Menlo, monospace; font-size: 12px; color: #475569; margin-top: 3px; }
    .meta-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px 16px;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 8px;
      padding: 12px 14px;
      margin-bottom: 18px;
    }
    .meta-label { font-size: 11px; color: #64748b; }
    .meta-val { font-weight: 600; color: #0f172a; margin-top: 2px; }
    .section { margin-bottom: 18px; }
    .section-title {
      font-size: 12px;
      font-weight: 700;
      color: #475569;
      margin-bottom: 8px;
      text-transform: uppercase;
      letter-spacing: 0.02em;
    }
    table { width: 100%; border-collapse: collapse; border: 1px solid #e2e8f0; }
    th, td { padding: 8px 10px; border-bottom: 1px solid #f1f5f9; text-align: left; }
    th { background: #f8fafc; font-size: 11px; font-weight: 600; color: #64748b; border-bottom: 1px solid #e2e8f0; }
    .right { text-align: right; }
    .mono { font-family: ui-monospace, Menlo, monospace; font-variant-numeric: tabular-nums; }
    .bold { font-weight: 600; }
    .muted { color: #64748b; }
    .charge-group { margin-bottom: 10px; border: 1px solid #e2e8f0; border-radius: 6px; overflow: hidden; }
    .charge-group table { border: none; }
    .charge-header {
      display: flex;
      justify-content: space-between;
      padding: 6px 10px;
      background: #f8fafc;
      border-bottom: 1px solid #e2e8f0;
      font-size: 12px;
      font-weight: 600;
    }
    .total-box {
      display: flex;
      justify-content: space-between;
      align-items: center;
      border-top: 2px solid #0f172a;
      padding-top: 14px;
      margin-top: 12px;
    }
    .total-label { font-size: 14px; font-weight: 600; color: #334155; }
    .total-amount { font-family: ui-monospace, Menlo, monospace; font-size: 20px; font-weight: 700; color: #0f766e; }
    .footer-note {
      margin-top: 22px;
      padding-top: 12px;
      border-top: 1px dashed #cbd5e1;
      text-align: center;
      font-size: 12px;
      color: #64748b;
    }
    @media print {
      body { padding: 0; }
      .receipt { border: none; padding: 0; max-width: 100%; }
    }
  </style>
</head>
<body>
  <div class="receipt">
    <div class="header">
      <div>
        <div class="brand">An Nhiên Hospitality</div>
        <div class="brand-sub">Hệ thống Khách sạn &amp; Nhà hàng</div>
      </div>
      <div class="doc-title">
        <h1>Hóa đơn thanh toán</h1>
        <div class="doc-code">Mã: ${escapeHtml(invoice.code)}</div>
      </div>
    </div>

    <div class="meta-grid">
      <div>
        <div class="meta-label">Khách hàng / Bàn</div>
        <div class="meta-val">${customerDisplay}</div>
      </div>
      <div>
        <div class="meta-label">Phương thức thanh toán</div>
        <div class="meta-val">${escapeHtml(paymentLabel)}</div>
      </div>
      <div>
        <div class="meta-label">Phân loại hóa đơn</div>
        <div class="meta-val">${escapeHtml(SOURCE_LABELS[invoice.source])}</div>
      </div>
      <div>
        <div class="meta-label">Thời gian lập hóa đơn</div>
        <div class="meta-val mono">${escapeHtml(formatDateTimeVN(invoice.paidAt))}</div>
      </div>
      <div>
        <div class="meta-label">Người lập</div>
        <div class="meta-val">${escapeHtml(creatorDisplay)}</div>
      </div>
      ${updaterBlock}
    </div>

    ${roomSection}
    ${restaurantItemsSection}
    ${chargedTablesSection}

    <div class="total-box">
      <div class="total-label">Tổng cộng đã thanh toán</div>
      <div class="total-amount">${escapeHtml(formatVND(invoice.totalAmount))}</div>
    </div>

    <div class="footer-note">
      Cảm ơn Quý khách đã sử dụng dịch vụ tại An Nhiên Hospitality!
    </div>
  </div>
</body>
</html>`;
}

export function downloadInvoiceFile(invoice: Invoice): void {
  const html = buildInvoiceHtmlDocument(invoice);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `Hoa-don-${invoice.code}.html`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function printInvoiceReceipt(invoice: Invoice): boolean {
  try {
    const html = buildInvoiceHtmlDocument(invoice);
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.setAttribute('aria-hidden', 'true');
    document.body.appendChild(iframe);

    const doc = iframe.contentDocument || iframe.contentWindow?.document;
    if (!doc) {
      document.body.removeChild(iframe);
      return false;
    }

    doc.open();
    doc.write(html);
    doc.close();

    window.setTimeout(() => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } finally {
        window.setTimeout(() => {
          if (iframe.parentNode) {
            iframe.parentNode.removeChild(iframe);
          }
        }, 1500);
      }
    }, 150);

    return true;
  } catch {
    return false;
  }
}

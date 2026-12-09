import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, QrCode } from 'lucide-react';
import { formatVND } from '../../utils/format';

interface BankTransferQRProps {
  amount: number;
  transferNote: string;
}

const BANK_BIN = '970436'; // Vietcombank
const BANK_NAME = 'Vietcombank (VCB)';
const ACCOUNT_NO = '102866889999';
const ACCOUNT_NAME = 'AN NHIEN HOSPITALITY';

function tlv(id: string, value: string): string {
  const len = String(value.length).padStart(2, '0');
  return `${id}${len}${value}`;
}

function crc16Ccitt(input: string): string {
  let crc = 0xffff;
  for (let i = 0; i < input.length; i++) {
    crc ^= input.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

function removeVietnameseTones(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^a-zA-Z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function buildVietQrPayload(amount: number, note: string): string {
  const cleanNote = removeVietnameseTones(note).slice(0, 50);
  const roundedAmount = Math.max(0, Math.round(amount));

  const merchantAccount =
    tlv('00', 'A000000727') +
    tlv('01', tlv('00', BANK_BIN) + tlv('01', ACCOUNT_NO)) +
    tlv('02', 'QRIBFTTA');

  const additionalData = tlv('08', cleanNote);

  const payloadWithoutCrc =
    tlv('00', '01') +
    tlv('01', roundedAmount > 0 ? '12' : '11') +
    tlv('38', merchantAccount) +
    tlv('53', '704') +
    (roundedAmount > 0 ? tlv('54', String(roundedAmount)) : '') +
    tlv('58', 'VN') +
    tlv('62', additionalData) +
    '6304';

  return payloadWithoutCrc + crc16Ccitt(payloadWithoutCrc);
}

export const BankTransferQR: React.FC<BankTransferQRProps> = ({ amount, transferNote }) => {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copiedField, setCopiedField] = useState<'account' | 'note' | null>(null);

  const normalizedNote = useMemo(() => removeVietnameseTones(transferNote).toUpperCase(), [transferNote]);
  const qrPayload = useMemo(
    () => buildVietQrPayload(amount, normalizedNote),
    [amount, normalizedNote]
  );

  useEffect(() => {
    let cancelled = false;
    QRCode.toDataURL(qrPayload, {
      width: 220,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0F172A',
        light: '#FFFFFF',
      },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });

    return () => {
      cancelled = true;
    };
  }, [qrPayload]);

  const handleCopy = async (field: 'account' | 'note', value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      window.setTimeout(() => setCopiedField((prev) => (prev === field ? null : prev)), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div className="bg-slate-50 border border-teal-200 rounded-xl p-3.5 sm:p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex items-center gap-2 text-xs font-semibold text-teal-800">
          <QrCode className="w-4 h-4 text-teal-700 shrink-0" />
          <span>Quét mã QR để chuyển khoản (VietQR)</span>
        </div>
        <span className="text-[11px] font-medium text-slate-500 whitespace-nowrap">{BANK_NAME}</span>
      </div>

      <div className="flex flex-col sm:flex-row items-center gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-2.5 shrink-0 flex items-center justify-center w-[156px] h-[156px]">
          {qrDataUrl ? (
            <img
              src={qrDataUrl}
              alt={`Mã QR chuyển khoản ${formatVND(amount)}`}
              className="w-full h-full object-contain"
            />
          ) : (
            <div className="text-xs text-slate-400">Đang tạo mã QR...</div>
          )}
        </div>

        <div className="flex-1 w-full space-y-2 text-xs">
          <div className="flex items-center justify-between gap-2 py-1 border-b border-slate-200/80">
            <span className="text-slate-500">Ngân hàng</span>
            <span className="font-semibold text-slate-900">{BANK_NAME}</span>
          </div>

          <div className="flex items-center justify-between gap-2 py-1 border-b border-slate-200/80">
            <span className="text-slate-500">Số tài khoản</span>
            <div className="flex items-center gap-1.5">
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {ACCOUNT_NO}
              </span>
              <button
                type="button"
                onClick={() => handleCopy('account', ACCOUNT_NO)}
                title="Sao chép số tài khoản"
                className="p-1 text-slate-400 hover:text-teal-700 rounded transition-colors"
              >
                {copiedField === 'account' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 py-1 border-b border-slate-200/80">
            <span className="text-slate-500">Chủ tài khoản</span>
            <span className="font-semibold text-slate-900">{ACCOUNT_NAME}</span>
          </div>

          <div className="flex items-center justify-between gap-2 py-1 border-b border-slate-200/80">
            <span className="text-slate-500">Số tiền</span>
            <span className="font-mono font-bold text-teal-700 tabular-nums text-sm whitespace-nowrap">
              {formatVND(amount)}
            </span>
          </div>

          <div className="flex items-center justify-between gap-2 py-1">
            <span className="text-slate-500 shrink-0">Nội dung CK</span>
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="font-mono font-semibold text-slate-900 truncate">
                {normalizedNote}
              </span>
              <button
                type="button"
                onClick={() => handleCopy('note', normalizedNote)}
                title="Sao chép nội dung chuyển khoản"
                className="p-1 text-slate-400 hover:text-teal-700 rounded transition-colors shrink-0"
              >
                {copiedField === 'note' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

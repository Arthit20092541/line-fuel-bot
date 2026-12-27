import type { messagingApi } from '@line/bot-sdk';

export const THEME = {
  // Primary & Forest Greens
  primaryGreen: '#00B900',
  emeraldGreen: '#16A34A',
  deepForestGreen: '#14532D',
  forestGreen: '#166534',
  softMint: '#F0FDF4',
  mintBorder: '#BBF7D0',
  mintText: '#DCFCE7',

  // Accent Yellow / Gold
  accentYellow: '#FACC15',
  goldYellow: '#EAB308',
  amberText: '#A16207',
  softCreamYellow: '#FEFCE8',
  yellowBorder: '#FEF08A',

  // Neutrals
  white: '#FFFFFF',
  textPrimary: '#1E293B',
  textSecondary: '#64748B',
  divider: '#E2E8F0',

  // Missing / Warning accents (OCR validation)
  missingBg: '#FEF2F2',
  missingBorder: '#FECACA',
  missingText: '#DC2626',
} as const;

const THAI_SHORT_MONTHS = [
  'ม.ค.',
  'ก.พ.',
  'มี.ค.',
  'เม.ย.',
  'พ.ค.',
  'มิ.ย.',
  'ก.ค.',
  'ส.ค.',
  'ก.ย.',
  'ต.ค.',
  'พ.ย.',
  'ธ.ค.',
];

export function safeText(value: string | null | undefined, fallback = '-'): string {
  if (typeof value !== 'string') {
    return fallback;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : fallback;
}

export function formatNumber(value: number, decimals = 2): string {
  const safeVal = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(safeVal);
}

export function formatInteger(value: number): string {
  const safeVal = Number.isFinite(value) ? Math.round(value) : 0;
  return new Intl.NumberFormat('en-US', {
    maximumFractionDigits: 0,
  }).format(safeVal);
}

export function formatDateThai(isoString: string | null | undefined): string {
  if (!isoString) {
    return '-';
  }
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return safeText(isoString);
  }
  const day = date.getDate();
  const month = THAI_SHORT_MONTHS[date.getMonth()] ?? '';
  const buddhistYear = date.getFullYear() + 543;
  return `${day} ${month} ${buddhistYear}`;
}

export function truncateAltText(text: string): string {
  const clean = safeText(text, 'Fuel Tracker');
  return clean.length > 400 ? `${clean.slice(0, 397)}...` : clean;
}

export function createMessageAction(
  label: string,
  text?: string,
): messagingApi.MessageAction {
  const safeLabel = safeText(label, 'ตกลง').slice(0, 20);
  const safeMessageText = safeText(text ?? label, safeLabel);
  return {
    type: 'message',
    label: safeLabel,
    text: safeMessageText,
  };
}

export function createQuickReplyItem(
  label: string,
  text?: string,
): messagingApi.QuickReplyItem {
  return {
    type: 'action',
    action: createMessageAction(label, text),
  };
}

export function createBadge(
  text: string,
  bgColor: string,
  textColor: string,
  borderColor?: string,
): messagingApi.FlexBox {
  const badge: messagingApi.FlexBox = {
    type: 'box',
    layout: 'vertical',
    backgroundColor: bgColor,
    cornerRadius: '99px',
    paddingTop: '3px',
    paddingBottom: '3px',
    paddingStart: '10px',
    paddingEnd: '10px',
    flex: 0,
    contents: [
      {
        type: 'text',
        text: safeText(text),
        size: 'xxs',
        weight: 'bold',
        color: textColor,
        align: 'center',
      },
    ],
  };

  if (borderColor) {
    badge.borderColor = borderColor;
    badge.borderWidth = '1px';
  }

  return badge;
}

export interface KeyValueRowOptions {
  labelColor?: string;
  valueColor?: string;
  valueWeight?: 'regular' | 'bold';
  size?: string;
  margin?: string;
}

export function createKeyValueRow(
  label: string,
  value: string,
  options: KeyValueRowOptions = {},
): messagingApi.FlexBox {
  const {
    labelColor = THEME.textSecondary,
    valueColor = THEME.textPrimary,
    valueWeight = 'bold',
    size = 'sm',
    margin = 'sm',
  } = options;

  return {
    type: 'box',
    layout: 'horizontal',
    margin,
    spacing: 'sm',
    alignItems: 'center',
    contents: [
      {
        type: 'text',
        text: safeText(label),
        size,
        color: labelColor,
        flex: 5,
        wrap: true,
      },
      {
        type: 'text',
        text: safeText(value),
        size,
        color: valueColor,
        weight: valueWeight,
        align: 'end',
        flex: 6,
        wrap: true,
      },
    ],
  };
}

export function createSeparator(
  margin = 'md',
  color: string = THEME.divider,
): messagingApi.FlexSeparator {
  return {
    type: 'separator',
    margin,
    color,
  };
}

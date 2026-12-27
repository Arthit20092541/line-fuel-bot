import type { messagingApi } from '@line/bot-sdk';
import type { OcrRefillResult } from '../types';
import {
  THEME,
  createBadge,
  createMessageAction,
  createQuickReplyItem,
  createSeparator,
  formatInteger,
  formatNumber,
  safeText,
  truncateAltText,
} from './theme';

function createOcrFieldRow(
  label: string,
  valueText: string | null,
  options: { required?: boolean; highlightColor?: string } = {},
): messagingApi.FlexBox {
  const { required = false, highlightColor = THEME.textPrimary } = options;
  const isMissing = valueText === null;

  return {
    type: 'box',
    layout: 'horizontal',
    margin: 'sm',
    spacing: 'sm',
    alignItems: 'center',
    contents: [
      {
        type: 'text',
        text: safeText(label),
        size: 'sm',
        color: THEME.textSecondary,
        flex: 4,
        wrap: true,
      },
      isMissing
        ? {
            type: 'box',
            layout: 'horizontal',
            flex: 7,
            justifyContent: 'flex-end',
            contents: [
              createBadge(
                required ? 'ไม่พบข้อมูล*' : 'ไม่พบข้อมูล',
                required ? THEME.missingBg : THEME.softCreamYellow,
                required ? THEME.missingText : THEME.amberText,
                required ? THEME.missingBorder : THEME.yellowBorder,
              ),
            ],
          }
        : {
            type: 'text',
            text: safeText(valueText),
            size: 'sm',
            weight: 'bold',
            color: highlightColor,
            align: 'end',
            flex: 7,
            wrap: true,
          },
    ],
  };
}

function getConfidenceBadge(
  confidence: OcrRefillResult['confidence'],
  hasMissingRequired: boolean,
): messagingApi.FlexBox {
  if (hasMissingRequired) {
    return createBadge('ข้อมูลไม่ครบ', THEME.missingBg, THEME.missingText, THEME.missingBorder);
  }
  switch (confidence) {
    case 'HIGH':
      return createBadge('แม่นยำสูง', THEME.primaryGreen, THEME.white);
    case 'MEDIUM':
      return createBadge('ตรวจสอบข้อมูล', THEME.accentYellow, THEME.deepForestGreen);
    case 'LOW':
      return createBadge('ควรตรวจสอบ', THEME.softCreamYellow, THEME.amberText, THEME.yellowBorder);
    default:
      return createBadge('OCR พร้อมบันทึก', THEME.accentYellow, THEME.deepForestGreen);
  }
}

export function buildOcrConfirmMessage(
  ocr: OcrRefillResult,
): messagingApi.FlexMessage {
  const hasBranch = typeof ocr.branch === 'string' && ocr.branch.trim().length > 0;
  const hasAmount = ocr.amountBaht !== null && Number.isFinite(ocr.amountBaht);
  const hasPrice = ocr.pricePerLiter !== null && Number.isFinite(ocr.pricePerLiter);
  const hasLiters = ocr.liters !== null && Number.isFinite(ocr.liters);
  const hasPoints = ocr.points !== null && Number.isFinite(ocr.points);

  const computedLiters =
    !hasLiters && hasAmount && hasPrice && (ocr.pricePerLiter as number) > 0
      ? (ocr.amountBaht as number) / (ocr.pricePerLiter as number)
      : null;

  const hasMissingRequired = !hasAmount || (!hasPrice && !hasLiters);
  const missingCount = [hasBranch, hasAmount, hasPrice, hasLiters || computedLiters !== null].filter(
    (present) => !present,
  ).length;

  const altText = truncateAltText(
    hasAmount
      ? `ยืนยันข้อมูลสลิปน้ำมัน • ${formatNumber(ocr.amountBaht as number, 2)} บาท (กด ยืนยันบันทึก / แก้ไขตัวเลข / ยกเลิก)`
      : 'ตรวจสอบข้อมูลจากสลิปน้ำมัน • กรุณายืนยันหรือแก้ไขตัวเลข',
  );

  const noticeBox: messagingApi.FlexBox = hasMissingRequired
    ? {
        type: 'box',
        layout: 'vertical',
        backgroundColor: THEME.missingBg,
        borderColor: THEME.missingBorder,
        borderWidth: '1px',
        cornerRadius: 'md',
        paddingAll: '10px',
        contents: [
          {
            type: 'text',
            text: 'พบข้อมูลสำคัญไม่ครบจากรูปใบเสร็จ',
            size: 'xs',
            weight: 'bold',
            color: THEME.missingText,
          },
          {
            type: 'text',
            text: 'กรุณากด "แก้ไขตัวเลข" เพื่อกรอกยอดเงินและราคา/ลิตรให้ครบถ้วนก่อนบันทึก',
            size: 'xxs',
            color: THEME.textPrimary,
            wrap: true,
            margin: 'xs',
          },
        ],
      }
    : {
        type: 'box',
        layout: 'vertical',
        backgroundColor: THEME.softMint,
        borderColor: THEME.mintBorder,
        borderWidth: '1px',
        cornerRadius: 'md',
        paddingAll: '10px',
        contents: [
          {
            type: 'text',
            text:
              missingCount > 0
                ? 'อ่านตัวเลขหลักครบแล้ว (มีบางช่องที่ไม่พบข้อมูล)'
                : 'อ่านข้อมูลจากใบเสร็จครบถ้วนแล้ว',
            size: 'xs',
            weight: 'bold',
            color: THEME.deepForestGreen,
          },
          {
            type: 'text',
            text: 'กรุณาตรวจสอบตัวเลขด้านล่าง แล้วกด "ยืนยันบันทึก" หรือ "แก้ไขตัวเลข"',
            size: 'xxs',
            color: THEME.textSecondary,
            wrap: true,
            margin: 'xs',
          },
        ],
      };

  const litersDisplay = hasLiters
    ? `${formatNumber(ocr.liters as number, 2)} ลิตร`
    : computedLiters !== null
      ? `${formatNumber(computedLiters, 2)} ลิตร (คำนวณ)`
      : null;

  const bubble: messagingApi.FlexBubble = {
    type: 'bubble',
    size: 'mega',
    header: {
      type: 'box',
      layout: 'vertical',
      backgroundColor: THEME.deepForestGreen,
      paddingAll: '16px',
      contents: [
        {
          type: 'box',
          layout: 'horizontal',
          alignItems: 'center',
          justifyContent: 'space-between',
          contents: [
            {
              type: 'text',
              text: 'ยืนยันข้อมูลจากสลิป',
              size: 'lg',
              weight: 'bold',
              color: THEME.white,
              flex: 1,
            },
            getConfidenceBadge(ocr.confidence, hasMissingRequired),
          ],
        },
        {
          type: 'text',
          text: 'ระบบอ่านใบเสร็จอัตโนมัติ (Gemini OCR)',
          size: 'xs',
          color: THEME.mintText,
          margin: 'xs',
        },
      ],
    },
    body: {
      type: 'box',
      layout: 'vertical',
      backgroundColor: THEME.white,
      paddingAll: '16px',
      contents: [
        noticeBox,
        createSeparator('md', THEME.divider),
        createOcrFieldRow('สาขา', hasBranch ? safeText(ocr.branch) : null, {
          required: false,
        }),
        createOcrFieldRow(
          'ยอดเงิน',
          hasAmount ? `${formatNumber(ocr.amountBaht as number, 2)} บาท` : null,
          { required: true, highlightColor: THEME.deepForestGreen },
        ),
        createOcrFieldRow(
          'ราคา/ลิตร',
          hasPrice ? `${formatNumber(ocr.pricePerLiter as number, 2)} บาท/ลิตร` : null,
          { required: true, highlightColor: THEME.textPrimary },
        ),
        createOcrFieldRow('จำนวนลิตร', litersDisplay, {
          required: !hasPrice,
          highlightColor: THEME.emeraldGreen,
        }),
        createOcrFieldRow(
          'แต้มสะสม',
          hasPoints ? `${formatInteger(ocr.points as number)} แต้ม` : null,
          { required: false, highlightColor: THEME.amberText },
        ),
      ],
    },
    footer: {
      type: 'box',
      layout: 'vertical',
      backgroundColor: THEME.white,
      spacing: 'sm',
      paddingTop: '0px',
      paddingBottom: '16px',
      paddingStart: '16px',
      paddingEnd: '16px',
      contents: [
        {
          type: 'button',
          style: 'primary',
          color: THEME.primaryGreen,
          height: 'sm',
          action: createMessageAction('ยืนยันบันทึก', 'ยืนยันบันทึก'),
        },
        {
          type: 'box',
          layout: 'horizontal',
          spacing: 'sm',
          contents: [
            {
              type: 'button',
              style: 'secondary',
              color: THEME.accentYellow,
              height: 'sm',
              flex: 1,
              action: createMessageAction('แก้ไขตัวเลข', 'แก้ไขตัวเลข'),
            },
            {
              type: 'button',
              style: 'secondary',
              color: THEME.divider,
              height: 'sm',
              flex: 1,
              action: createMessageAction('ยกเลิก', 'ยกเลิก'),
            },
          ],
        },
      ],
    },
  };

  return {
    type: 'flex',
    altText,
    contents: bubble,
    quickReply: {
      items: [
        createQuickReplyItem('ยืนยันบันทึก', 'ยืนยันบันทึก'),
        createQuickReplyItem('แก้ไขตัวเลข', 'แก้ไขตัวเลข'),
        createQuickReplyItem('ยกเลิก', 'ยกเลิก'),
      ],
    },
  };
}

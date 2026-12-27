import type { messagingApi } from '@line/bot-sdk';
import type { RefillReceiptFlexData } from '../types';
import {
  THEME,
  createBadge,
  createKeyValueRow,
  createMessageAction,
  createQuickReplyItem,
  createSeparator,
  formatInteger,
  formatNumber,
  safeText,
  truncateAltText,
} from './theme';

export function buildRefillReceiptFlex(
  data: RefillReceiptFlexData,
): messagingApi.FlexMessage {
  const {
    tripName,
    refillIndex,
    latestRefill,
    cumulativeRefillCount,
    cumulativeLiters,
    cumulativeBaht,
    cumulativePoints,
  } = data;

  const branchLabel = safeText(latestRefill.branch, 'ไม่ระบุสาขา');
  const isOcr = latestRefill.source === 'OCR';
  const sourceBadgeText = isOcr ? 'OCR' : 'Manual';

  const altText = truncateAltText(
    `บันทึกเติมน้ำมันรอบที่ #${refillIndex} • ${formatNumber(latestRefill.amountBaht, 2)} บาท (${formatNumber(latestRefill.liters, 2)} ลิตร) - ${safeText(tripName)}`,
  );

  const receiptRows: messagingApi.FlexComponent[] = [
    createKeyValueRow('รอบการเติม', `#${refillIndex}`, {
      valueColor: THEME.deepForestGreen,
    }),
    createKeyValueRow('สาขา / ปั๊ม', branchLabel),
    createKeyValueRow('ยอดเงิน', `${formatNumber(latestRefill.amountBaht, 2)} บาท`, {
      valueColor: THEME.deepForestGreen,
    }),
    createKeyValueRow(
      'ราคาต่อลิตร',
      `${formatNumber(latestRefill.pricePerLiter, 2)} บาท/ลิตร`,
    ),
    createKeyValueRow('จำนวนน้ำมัน', `${formatNumber(latestRefill.liters, 2)} ลิตร`, {
      valueColor: THEME.emeraldGreen,
    }),
  ];

  if (latestRefill.points !== null && latestRefill.points !== undefined) {
    receiptRows.push(
      createKeyValueRow('แต้มสะสมรอบนี้', `+${formatInteger(latestRefill.points)} แต้ม`, {
        valueColor: THEME.amberText,
      }),
    );
  }

  const bubble: messagingApi.FlexBubble = {
    type: 'bubble',
    size: 'mega',
    header: {
      type: 'box',
      layout: 'vertical',
      backgroundColor: THEME.emeraldGreen,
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
              text: 'ใบเสร็จเติมน้ำมัน',
              size: 'lg',
              weight: 'bold',
              color: THEME.white,
              flex: 1,
            },
            createBadge(`#${refillIndex}`, THEME.accentYellow, THEME.deepForestGreen),
          ],
        },
        {
          type: 'box',
          layout: 'horizontal',
          alignItems: 'center',
          justifyContent: 'space-between',
          margin: 'sm',
          contents: [
            {
              type: 'text',
              text: `ทริป: ${safeText(tripName)}`,
              size: 'xs',
              color: THEME.mintText,
              flex: 1,
              wrap: true,
            },
            createBadge(
              sourceBadgeText,
              isOcr ? THEME.softCreamYellow : THEME.forestGreen,
              isOcr ? THEME.amberText : THEME.white,
            ),
          ],
        },
      ],
    },
    body: {
      type: 'box',
      layout: 'vertical',
      backgroundColor: THEME.white,
      paddingAll: '16px',
      contents: [
        {
          type: 'box',
          layout: 'vertical',
          backgroundColor: THEME.softMint,
          borderColor: THEME.mintBorder,
          borderWidth: '1px',
          cornerRadius: 'lg',
          paddingAll: '12px',
          alignItems: 'center',
          contents: [
            {
              type: 'text',
              text: 'ยอดเติมรอบล่าสุด',
              size: 'xs',
              color: THEME.emeraldGreen,
              weight: 'bold',
            },
            {
              type: 'text',
              text: `${formatNumber(latestRefill.amountBaht, 2)} บาท`,
              size: 'xxl',
              weight: 'bold',
              color: THEME.deepForestGreen,
              margin: 'xs',
            },
            {
              type: 'text',
              text: `${formatNumber(latestRefill.liters, 2)} ลิตร • ${formatNumber(latestRefill.pricePerLiter, 2)} บ./ลิตร`,
              size: 'xs',
              color: THEME.textSecondary,
              margin: 'xs',
            },
          ],
        },
        {
          type: 'box',
          layout: 'vertical',
          margin: 'md',
          contents: receiptRows,
        },
        createSeparator('lg', THEME.divider),
        {
          type: 'box',
          layout: 'vertical',
          backgroundColor: THEME.softCreamYellow,
          borderColor: THEME.accentYellow,
          borderWidth: '1px',
          cornerRadius: 'lg',
          paddingAll: '12px',
          margin: 'lg',
          contents: [
            {
              type: 'box',
              layout: 'horizontal',
              alignItems: 'center',
              justifyContent: 'space-between',
              contents: [
                {
                  type: 'text',
                  text: 'ยอดสะสมทริปนี้',
                  size: 'sm',
                  weight: 'bold',
                  color: THEME.deepForestGreen,
                },
                createBadge(
                  `${cumulativeRefillCount} รอบ`,
                  THEME.primaryGreen,
                  THEME.white,
                ),
              ],
            },
            createSeparator('sm', THEME.yellowBorder),
            createKeyValueRow(
              'น้ำมันสะสม',
              `${formatNumber(cumulativeLiters, 2)} ลิตร`,
              { valueColor: THEME.deepForestGreen, margin: 'sm' },
            ),
            createKeyValueRow(
              'ค่าน้ำมันสะสม',
              `${formatNumber(cumulativeBaht, 2)} บาท`,
              { valueColor: THEME.amberText, margin: 'xs' },
            ),
            createKeyValueRow(
              'แต้มสะสมรวม',
              `${formatInteger(cumulativePoints)} แต้ม`,
              { valueColor: THEME.textPrimary, margin: 'xs' },
            ),
          ],
        },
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
          style: 'secondary',
          color: THEME.accentYellow,
          height: 'sm',
          action: createMessageAction('เติมน้ำมันเพิ่ม', 'เติมน้ำมัน'),
        },
        {
          type: 'button',
          style: 'primary',
          color: THEME.primaryGreen,
          height: 'sm',
          action: createMessageAction('จบทริป & สรุปผล', 'จบทริป & สรุปผล'),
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
        createQuickReplyItem('เติมน้ำมันเพิ่ม', 'เติมน้ำมัน'),
        createQuickReplyItem('จบทริป & สรุปผล', 'จบทริป & สรุปผล'),
        createQuickReplyItem('เมนูหลัก', 'เมนูหลัก'),
      ],
    },
  };
}

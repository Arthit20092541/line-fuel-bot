import type { messagingApi } from '@line/bot-sdk';
import type { TripSummaryFlexData } from '../types';
import {
  THEME,
  createBadge,
  createMessageAction,
  createQuickReplyItem,
  createSeparator,
  formatDateThai,
  formatInteger,
  formatNumber,
  safeText,
  truncateAltText,
} from './theme';

export function buildTripSummaryFlex(
  data: TripSummaryFlexData,
): messagingApi.FlexMessage {
  const { trip, vehicle, refills, calculation } = data;

  const endOdometer = trip.endOdometer ?? trip.startOdometer;
  const endFuelLiters = trip.endFuelLiters ?? 0;
  const totalPoints = refills.reduce((acc, item) => acc + (item.points ?? 0), 0);

  const altText = truncateAltText(
    `สรุปทริป "${safeText(trip.name)}" | ${formatNumber(calculation.fuelEfficiencyKmPerLiter, 2)} กม./ลิตร • ${formatNumber(calculation.costPerKmBaht, 2)} บาท/กม. • ระยะทาง ${formatInteger(calculation.totalDistanceKm)} กม.`,
  );

  const refillBreakdownItems: messagingApi.FlexComponent[] =
    refills.length > 0
      ? refills.slice(0, 8).map((refill, index) => ({
          type: 'box',
          layout: 'horizontal',
          margin: 'xs',
          spacing: 'sm',
          alignItems: 'center',
          contents: [
            {
              type: 'text',
              text: `#${index + 1} ${safeText(refill.branch, 'ไม่ระบุสาขา')}`,
              size: 'xs',
              color: THEME.textPrimary,
              flex: 6,
              wrap: true,
            },
            {
              type: 'text',
              text: `${formatNumber(refill.amountBaht, 2)} บ. (${formatNumber(refill.liters, 2)} ล.)`,
              size: 'xs',
              weight: 'bold',
              color: THEME.deepForestGreen,
              align: 'end',
              flex: 5,
              wrap: true,
            },
          ],
        }))
      : [
          {
            type: 'text',
            text: 'ไม่มีการเติมน้ำมันระหว่างทริป',
            size: 'xs',
            color: THEME.textSecondary,
            margin: 'xs',
          },
        ];

  if (refills.length > 8) {
    refillBreakdownItems.push({
      type: 'text',
      text: `...และอีก ${refills.length - 8} รายการ`,
      size: 'xxs',
      color: THEME.textSecondary,
      margin: 'xs',
      align: 'end',
    });
  }

  const refillSummaryFooter: messagingApi.FlexComponent[] = [
    createSeparator('sm', THEME.mintBorder),
    {
      type: 'box',
      layout: 'horizontal',
      margin: 'sm',
      contents: [
        {
          type: 'text',
          text: `รวมเติม ${refills.length} ครั้ง`,
          size: 'xs',
          weight: 'bold',
          color: THEME.emeraldGreen,
          flex: 5,
        },
        {
          type: 'text',
          text: `${formatNumber(calculation.totalRefillCostBaht, 2)} บ. • ${formatNumber(calculation.totalRefillLiters, 2)} ล.`,
          size: 'xs',
          weight: 'bold',
          color: THEME.deepForestGreen,
          align: 'end',
          flex: 7,
          wrap: true,
        },
      ],
    },
  ];

  if (totalPoints > 0) {
    refillSummaryFooter.push({
      type: 'box',
      layout: 'horizontal',
      margin: 'xs',
      contents: [
        {
          type: 'text',
          text: 'แต้มสะสมรวม',
          size: 'xs',
          color: THEME.textSecondary,
          flex: 5,
        },
        {
          type: 'text',
          text: `+${formatInteger(totalPoints)} แต้ม`,
          size: 'xs',
          weight: 'bold',
          color: THEME.amberText,
          align: 'end',
          flex: 7,
        },
      ],
    });
  }

  const bubble: messagingApi.FlexBubble = {
    type: 'bubble',
    size: 'mega',
    header: {
      type: 'box',
      layout: 'vertical',
      backgroundColor: THEME.deepForestGreen,
      paddingAll: '18px',
      contents: [
        {
          type: 'box',
          layout: 'horizontal',
          alignItems: 'center',
          justifyContent: 'space-between',
          contents: [
            {
              type: 'text',
              text: 'สรุปผลการเดินทาง',
              size: 'sm',
              weight: 'bold',
              color: THEME.accentYellow,
            },
            createBadge(
              formatDateThai(trip.endedAt ?? trip.startedAt),
              THEME.forestGreen,
              THEME.mintText,
            ),
          ],
        },
        {
          type: 'text',
          text: safeText(trip.name),
          size: 'xl',
          weight: 'bold',
          color: THEME.white,
          margin: 'xs',
          wrap: true,
        },
        {
          type: 'text',
          text: `${safeText(vehicle.name)} • ถัง ${formatNumber(vehicle.tankCapacityLiters, 0)} ลิตร`,
          size: 'xs',
          color: THEME.mintText,
          margin: 'xs',
          wrap: true,
        },
      ],
    },
    body: {
      type: 'box',
      layout: 'vertical',
      backgroundColor: THEME.white,
      paddingAll: '16px',
      spacing: 'md',
      contents: [
        // Hero KPI cards (Green + Yellow)
        {
          type: 'box',
          layout: 'horizontal',
          spacing: 'sm',
          contents: [
            {
              type: 'box',
              layout: 'vertical',
              flex: 1,
              backgroundColor: THEME.softMint,
              borderColor: THEME.emeraldGreen,
              borderWidth: '1px',
              cornerRadius: 'lg',
              paddingAll: '12px',
              alignItems: 'center',
              contents: [
                {
                  type: 'text',
                  text: 'อัตราสิ้นเปลือง',
                  size: 'xs',
                  weight: 'bold',
                  color: THEME.emeraldGreen,
                },
                {
                  type: 'text',
                  text: formatNumber(calculation.fuelEfficiencyKmPerLiter, 2),
                  size: 'xxl',
                  weight: 'bold',
                  color: THEME.deepForestGreen,
                  margin: 'xs',
                  adjustMode: 'shrink-to-fit',
                },
                {
                  type: 'text',
                  text: 'กม./ลิตร',
                  size: 'xs',
                  weight: 'bold',
                  color: THEME.forestGreen,
                },
              ],
            },
            {
              type: 'box',
              layout: 'vertical',
              flex: 1,
              backgroundColor: THEME.softCreamYellow,
              borderColor: THEME.goldYellow,
              borderWidth: '1px',
              cornerRadius: 'lg',
              paddingAll: '12px',
              alignItems: 'center',
              contents: [
                {
                  type: 'text',
                  text: 'ค่าน้ำมันเฉลี่ย',
                  size: 'xs',
                  weight: 'bold',
                  color: THEME.amberText,
                },
                {
                  type: 'text',
                  text: formatNumber(calculation.costPerKmBaht, 2),
                  size: 'xxl',
                  weight: 'bold',
                  color: THEME.deepForestGreen,
                  margin: 'xs',
                  adjustMode: 'shrink-to-fit',
                },
                {
                  type: 'text',
                  text: 'บาท/กม.',
                  size: 'xs',
                  weight: 'bold',
                  color: THEME.amberText,
                },
              ],
            },
          ],
        },

        // Key trip metrics grid
        {
          type: 'box',
          layout: 'vertical',
          spacing: 'sm',
          contents: [
            {
              type: 'box',
              layout: 'vertical',
              contents: [
                {
                  type: 'box',
                  layout: 'horizontal',
                  contents: [
                    {
                      type: 'text',
                      text: 'ระยะทางรวม',
                      size: 'sm',
                      color: THEME.textSecondary,
                      flex: 5,
                    },
                    {
                      type: 'text',
                      text: `${formatInteger(calculation.totalDistanceKm)} กม.`,
                      size: 'md',
                      weight: 'bold',
                      color: THEME.textPrimary,
                      align: 'end',
                      flex: 6,
                    },
                  ],
                },
                {
                  type: 'text',
                  text: `ไมล์เริ่ม ${formatInteger(trip.startOdometer)} → ไมล์จบ ${formatInteger(endOdometer)} กม.`,
                  size: 'xxs',
                  color: THEME.textSecondary,
                  align: 'end',
                  margin: 'xs',
                },
              ],
            },
            createSeparator('xs', THEME.divider),
            {
              type: 'box',
              layout: 'vertical',
              contents: [
                {
                  type: 'box',
                  layout: 'horizontal',
                  contents: [
                    {
                      type: 'text',
                      text: 'น้ำมันที่ใช้จริง',
                      size: 'sm',
                      color: THEME.textSecondary,
                      flex: 5,
                    },
                    {
                      type: 'text',
                      text: `${formatNumber(calculation.actualFuelUsedLiters, 2)} ลิตร`,
                      size: 'md',
                      weight: 'bold',
                      color: THEME.emeraldGreen,
                      align: 'end',
                      flex: 6,
                    },
                  ],
                },
                {
                  type: 'text',
                  text: `เริ่ม ${formatNumber(trip.startFuelLiters, 2)} ล. → เหลือตอนจบ ${formatNumber(endFuelLiters, 2)} ล.`,
                  size: 'xxs',
                  color: THEME.textSecondary,
                  align: 'end',
                  margin: 'xs',
                },
              ],
            },
            createSeparator('xs', THEME.divider),
            {
              type: 'box',
              layout: 'vertical',
              contents: [
                {
                  type: 'box',
                  layout: 'horizontal',
                  contents: [
                    {
                      type: 'text',
                      text: 'ค่าน้ำมันที่ใช้จริง',
                      size: 'sm',
                      color: THEME.textSecondary,
                      flex: 5,
                    },
                    {
                      type: 'text',
                      text: `${formatNumber(calculation.actualFuelCostBaht, 2)} บาท`,
                      size: 'md',
                      weight: 'bold',
                      color: THEME.deepForestGreen,
                      align: 'end',
                      flex: 6,
                    },
                  ],
                },
                {
                  type: 'text',
                  text: `ราคาน้ำมันเฉลี่ย ${formatNumber(calculation.averageFuelPricePerLiter, 2)} บ./ลิตร`,
                  size: 'xxs',
                  color: THEME.amberText,
                  align: 'end',
                  margin: 'xs',
                },
              ],
            },
          ],
        },

        // Compact refill breakdown list
        {
          type: 'box',
          layout: 'vertical',
          backgroundColor: THEME.softMint,
          borderColor: THEME.mintBorder,
          borderWidth: '1px',
          cornerRadius: 'lg',
          paddingAll: '12px',
          contents: [
            {
              type: 'box',
              layout: 'horizontal',
              alignItems: 'center',
              justifyContent: 'space-between',
              contents: [
                {
                  type: 'text',
                  text: 'รายการเติมน้ำมัน',
                  size: 'xs',
                  weight: 'bold',
                  color: THEME.deepForestGreen,
                },
                createBadge(
                  `${refills.length} รอบ`,
                  THEME.accentYellow,
                  THEME.deepForestGreen,
                ),
              ],
            },
            ...refillBreakdownItems,
            ...refillSummaryFooter,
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
          style: 'primary',
          color: THEME.primaryGreen,
          height: 'sm',
          action: createMessageAction('เริ่มทริปใหม่', 'เริ่มทริป'),
        },
        {
          type: 'button',
          style: 'secondary',
          color: THEME.softCreamYellow,
          height: 'sm',
          action: createMessageAction('ประวัติ 5 ทริปล่าสุด', 'ประวัติ 5 ทริปล่าสุด'),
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
        createQuickReplyItem('เริ่มทริปใหม่', 'เริ่มทริป'),
        createQuickReplyItem('ประวัติ 5 ทริปล่าสุด', 'ประวัติ 5 ทริปล่าสุด'),
        createQuickReplyItem('เมนูหลัก', 'เมนูหลัก'),
      ],
    },
  };
}

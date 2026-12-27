import type { messagingApi } from '@line/bot-sdk';
import type { FuelCalculationResult, Trip, Vehicle } from '../types';
import {
  THEME,
  createBadge,
  createKeyValueRow,
  createMessageAction,
  createQuickReplyItem,
  createSeparator,
  formatDateThai,
  formatInteger,
  formatNumber,
  safeText,
  truncateAltText,
} from './theme';

export interface TripHistoryItem {
  trip: Trip;
  vehicle: Vehicle;
  calculation: FuelCalculationResult;
}

function buildEmptyHistoryBubble(): messagingApi.FlexBubble {
  return {
    type: 'bubble',
    size: 'mega',
    header: {
      type: 'box',
      layout: 'vertical',
      backgroundColor: THEME.deepForestGreen,
      paddingAll: '16px',
      contents: [
        {
          type: 'text',
          text: 'ประวัติ 5 ทริปล่าสุด',
          size: 'lg',
          weight: 'bold',
          color: THEME.white,
        },
        {
          type: 'text',
          text: 'Fuel Tracker',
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
        {
          type: 'box',
          layout: 'vertical',
          backgroundColor: THEME.softMint,
          borderColor: THEME.mintBorder,
          borderWidth: '1px',
          cornerRadius: 'lg',
          paddingAll: '14px',
          contents: [
            {
              type: 'text',
              text: 'ยังไม่มีประวัติทริปที่เสร็จสิ้น',
              size: 'md',
              weight: 'bold',
              color: THEME.deepForestGreen,
            },
            {
              type: 'text',
              text: 'เมื่อคุณจบทริปและสรุปผลแล้ว ประวัติการเดินทางและอัตราสิ้นเปลืองจะแสดงที่นี่',
              size: 'xs',
              color: THEME.textSecondary,
              wrap: true,
              margin: 'xs',
            },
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
          action: createMessageAction('เริ่มทริป', 'เริ่มทริป'),
        },
        {
          type: 'button',
          style: 'secondary',
          color: THEME.softCreamYellow,
          height: 'sm',
          action: createMessageAction('เมนูหลัก', 'เมนูหลัก'),
        },
      ],
    },
  };
}

function buildHistoryItemBubble(
  item: TripHistoryItem,
  index: number,
  total: number,
  size: 'kilo' | 'mega',
): messagingApi.FlexBubble {
  const { trip, vehicle, calculation } = item;
  const dateLabel = formatDateThai(trip.endedAt ?? trip.startedAt);

  return {
    type: 'bubble',
    size,
    header: {
      type: 'box',
      layout: 'vertical',
      backgroundColor: THEME.deepForestGreen,
      paddingAll: '14px',
      contents: [
        {
          type: 'box',
          layout: 'horizontal',
          alignItems: 'center',
          justifyContent: 'space-between',
          contents: [
            createBadge(
              `ทริป #${index + 1}/${total}`,
              THEME.accentYellow,
              THEME.deepForestGreen,
            ),
            {
              type: 'text',
              text: dateLabel,
              size: 'xxs',
              color: THEME.mintText,
              align: 'end',
            },
          ],
        },
        {
          type: 'text',
          text: safeText(trip.name),
          size: 'md',
          weight: 'bold',
          color: THEME.white,
          margin: 'sm',
          wrap: true,
          maxLines: 2,
        },
        {
          type: 'text',
          text: safeText(vehicle.name),
          size: 'xxs',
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
      paddingAll: '14px',
      spacing: 'sm',
      contents: [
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
              cornerRadius: 'md',
              paddingAll: '8px',
              alignItems: 'center',
              contents: [
                {
                  type: 'text',
                  text: formatNumber(calculation.fuelEfficiencyKmPerLiter, 2),
                  size: 'lg',
                  weight: 'bold',
                  color: THEME.deepForestGreen,
                  adjustMode: 'shrink-to-fit',
                },
                {
                  type: 'text',
                  text: 'กม./ลิตร',
                  size: 'xxs',
                  weight: 'bold',
                  color: THEME.emeraldGreen,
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
              cornerRadius: 'md',
              paddingAll: '8px',
              alignItems: 'center',
              contents: [
                {
                  type: 'text',
                  text: formatNumber(calculation.costPerKmBaht, 2),
                  size: 'lg',
                  weight: 'bold',
                  color: THEME.deepForestGreen,
                  adjustMode: 'shrink-to-fit',
                },
                {
                  type: 'text',
                  text: 'บาท/กม.',
                  size: 'xxs',
                  weight: 'bold',
                  color: THEME.amberText,
                },
              ],
            },
          ],
        },
        createSeparator('xs', THEME.divider),
        createKeyValueRow(
          'ระยะทางรวม',
          `${formatInteger(calculation.totalDistanceKm)} กม.`,
          { size: 'xs', margin: 'xs' },
        ),
        createKeyValueRow(
          'น้ำมันที่ใช้จริง',
          `${formatNumber(calculation.actualFuelUsedLiters, 2)} ลิตร`,
          { size: 'xs', margin: 'xs', valueColor: THEME.emeraldGreen },
        ),
        createKeyValueRow(
          'ค่าน้ำมันที่ใช้จริง',
          `${formatNumber(calculation.actualFuelCostBaht, 2)} บาท`,
          { size: 'xs', margin: 'xs', valueColor: THEME.deepForestGreen },
        ),
      ],
    },
    footer: {
      type: 'box',
      layout: 'vertical',
      backgroundColor: THEME.white,
      paddingTop: '0px',
      paddingBottom: '12px',
      paddingStart: '14px',
      paddingEnd: '14px',
      contents: [
        {
          type: 'button',
          style: 'secondary',
          color: THEME.softMint,
          height: 'sm',
          action: createMessageAction('เริ่มทริปใหม่', 'เริ่มทริป'),
        },
      ],
    },
  };
}

export function buildHistoryFlex(
  items: Array<{ trip: Trip; vehicle: Vehicle; calculation: FuelCalculationResult }>,
): messagingApi.FlexMessage {
  const recentItems = items.slice(0, 5);

  const quickReply: messagingApi.QuickReply = {
    items: [
      createQuickReplyItem('เริ่มทริป', 'เริ่มทริป'),
      createQuickReplyItem('เมนูหลัก', 'เมนูหลัก'),
      createQuickReplyItem('ตั้งค่ารถ', 'ตั้งค่ารถ'),
    ],
  };

  if (recentItems.length === 0) {
    return {
      type: 'flex',
      altText: truncateAltText('ประวัติ 5 ทริปล่าสุด • ยังไม่มีทริปที่เสร็จสิ้น'),
      contents: buildEmptyHistoryBubble(),
      quickReply,
    };
  }

  if (recentItems.length === 1) {
    const onlyItem = recentItems[0];
    return {
      type: 'flex',
      altText: truncateAltText(
        `ประวัติทริปล่าสุด: ${safeText(onlyItem.trip.name)} (${formatNumber(onlyItem.calculation.fuelEfficiencyKmPerLiter, 2)} กม./ลิตร)`,
      ),
      contents: buildHistoryItemBubble(onlyItem, 0, 1, 'mega'),
      quickReply,
    };
  }

  const bubbles = recentItems.map((item, idx) =>
    buildHistoryItemBubble(item, idx, recentItems.length, 'kilo'),
  );

  return {
    type: 'flex',
    altText: truncateAltText(`ประวัติ ${recentItems.length} ทริปล่าสุด - Fuel Tracker`),
    contents: {
      type: 'carousel',
      contents: bubbles,
    },
    quickReply,
  };
}

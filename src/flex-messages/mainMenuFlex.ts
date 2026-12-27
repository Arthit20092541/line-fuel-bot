import type { messagingApi } from '@line/bot-sdk';
import type { MainMenuFlexData } from '../types';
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

export function buildMainMenuFlex(data: MainMenuFlexData): messagingApi.FlexMessage {
  const { vehicle, activeTrip, refillCount, totalRefillBaht, totalRefillLiters, userName } = data;
  const hasActiveTrip = activeTrip !== null;

  const altText = truncateAltText(
    hasActiveTrip
      ? `Fuel Tracker | ทริป "${safeText(activeTrip.name)}" กำลังเดินทาง (เติมแล้ว ${refillCount} ครั้ง)`
      : 'Fuel Tracker | เมนูหลัก บันทึกทริปและค่าน้ำมัน',
  );

  const headerContents: messagingApi.FlexComponent[] = [
    {
      type: 'box',
      layout: 'horizontal',
      alignItems: 'center',
      justifyContent: 'space-between',
      contents: [
        {
          type: 'text',
          text: 'Fuel Tracker',
          size: 'xl',
          weight: 'bold',
          color: THEME.white,
          flex: 1,
        },
        createBadge(
          hasActiveTrip ? 'กำลังเดินทาง' : 'พร้อมใช้งาน',
          hasActiveTrip ? THEME.accentYellow : THEME.primaryGreen,
          hasActiveTrip ? THEME.deepForestGreen : THEME.white,
        ),
      ],
    },
    {
      type: 'text',
      text: userName
        ? `บันทึกทริปและค่าน้ำมัน • สวัสดี ${safeText(userName)}`
        : 'บันทึกทริปและค่าน้ำมัน',
      size: 'xs',
      color: THEME.mintText,
      margin: 'xs',
      wrap: true,
    },
    {
      type: 'box',
      layout: 'horizontal',
      backgroundColor: THEME.forestGreen,
      cornerRadius: 'md',
      paddingAll: '10px',
      margin: 'md',
      alignItems: 'center',
      spacing: 'sm',
      contents: vehicle
        ? [
            {
              type: 'box',
              layout: 'vertical',
              flex: 1,
              contents: [
                {
                  type: 'text',
                  text: 'รถที่ใช้งานอยู่',
                  size: 'xxs',
                  color: THEME.mintText,
                },
                {
                  type: 'text',
                  text: safeText(vehicle.name),
                  size: 'sm',
                  weight: 'bold',
                  color: THEME.white,
                  wrap: true,
                  margin: 'xs',
                },
              ],
            },
            createBadge(
              `${formatNumber(vehicle.tankCapacityLiters, 0)}L • ${vehicle.gaugeBars} ขีด`,
              THEME.accentYellow,
              THEME.deepForestGreen,
            ),
          ]
        : [
            {
              type: 'box',
              layout: 'vertical',
              flex: 1,
              contents: [
                {
                  type: 'text',
                  text: 'ยังไม่ตั้งค่ารถ',
                  size: 'sm',
                  weight: 'bold',
                  color: THEME.accentYellow,
                },
                {
                  type: 'text',
                  text: 'กรุณาตั้งค่ารถเพื่อคำนวณค่าน้ำมันและเกจอย่างแม่นยำ',
                  size: 'xxs',
                  color: THEME.mintText,
                  wrap: true,
                  margin: 'xs',
                },
              ],
            },
          ],
    },
  ];

  const statusCardContents: messagingApi.FlexComponent[] = hasActiveTrip
    ? [
        {
          type: 'box',
          layout: 'horizontal',
          alignItems: 'center',
          justifyContent: 'space-between',
          contents: [
            {
              type: 'text',
              text: 'ทริปปัจจุบัน',
              size: 'xs',
              weight: 'bold',
              color: THEME.emeraldGreen,
            },
            createBadge('ACTIVE', THEME.primaryGreen, THEME.white),
          ],
        },
        {
          type: 'text',
          text: safeText(activeTrip.name),
          size: 'lg',
          weight: 'bold',
          color: THEME.deepForestGreen,
          margin: 'xs',
          wrap: true,
        },
        createSeparator('sm', THEME.mintBorder),
        createKeyValueRow(
          'เลขไมล์เริ่มต้น',
          `${formatInteger(activeTrip.startOdometer)} กม.`,
          { margin: 'sm' },
        ),
        createKeyValueRow(
          'น้ำมันเริ่มต้น',
          `${formatNumber(activeTrip.startFuelLiters, 2)} ลิตร`,
          { margin: 'xs' },
        ),
        {
          type: 'box',
          layout: 'vertical',
          backgroundColor: THEME.softCreamYellow,
          borderColor: THEME.yellowBorder,
          borderWidth: '1px',
          cornerRadius: 'md',
          paddingAll: '10px',
          margin: 'md',
          contents: [
            {
              type: 'box',
              layout: 'horizontal',
              alignItems: 'center',
              justifyContent: 'space-between',
              contents: [
                {
                  type: 'text',
                  text: 'ยอดเติมสะสมในทริป',
                  size: 'xs',
                  weight: 'bold',
                  color: THEME.amberText,
                },
                {
                  type: 'text',
                  text: `${refillCount} ครั้ง`,
                  size: 'xs',
                  weight: 'bold',
                  color: THEME.deepForestGreen,
                },
              ],
            },
            {
              type: 'box',
              layout: 'horizontal',
              margin: 'xs',
              justifyContent: 'space-between',
              contents: [
                {
                  type: 'text',
                  text: `${formatNumber(totalRefillBaht, 2)} บาท`,
                  size: 'md',
                  weight: 'bold',
                  color: THEME.deepForestGreen,
                },
                {
                  type: 'text',
                  text: `${formatNumber(totalRefillLiters, 2)} ลิตร`,
                  size: 'sm',
                  weight: 'bold',
                  color: THEME.amberText,
                  align: 'end',
                },
              ],
            },
          ],
        },
      ]
    : [
        {
          type: 'box',
          layout: 'horizontal',
          alignItems: 'center',
          justifyContent: 'space-between',
          contents: [
            {
              type: 'text',
              text: 'สถานะทริป',
              size: 'xs',
              weight: 'bold',
              color: THEME.emeraldGreen,
            },
            createBadge('พร้อมเริ่มทริป', THEME.softCreamYellow, THEME.amberText, THEME.yellowBorder),
          ],
        },
        {
          type: 'text',
          text: 'ยังไม่มีทริปที่กำลังเดินทาง',
          size: 'md',
          weight: 'bold',
          color: THEME.deepForestGreen,
          margin: 'sm',
          wrap: true,
        },
        {
          type: 'text',
          text: vehicle
            ? 'กดปุ่ม "เริ่มทริป" ด้านล่าง เพื่อบันทึกเลขไมล์และระดับน้ำมันก่อนออกเดินทาง'
            : 'เริ่มจากกด "ตั้งค่ารถ" เพื่อระบุความจุถังน้ำมันและจำนวนขีดเกจ แล้วเริ่มทริปได้เลย',
          size: 'xs',
          color: THEME.textSecondary,
          margin: 'xs',
          wrap: true,
        },
      ];

  const footerContents: messagingApi.FlexComponent[] = hasActiveTrip
    ? [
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
              action: createMessageAction('เติมน้ำมัน', 'เติมน้ำมัน'),
            },
            {
              type: 'button',
              style: 'primary',
              color: THEME.emeraldGreen,
              height: 'sm',
              flex: 1,
              action: createMessageAction('จบทริป', 'จบทริป'),
            },
          ],
        },
        {
          type: 'button',
          style: 'secondary',
          color: THEME.softMint,
          height: 'sm',
          action: createMessageAction('ตั้งค่ารถ', 'ตั้งค่ารถ'),
        },
        {
          type: 'button',
          style: 'secondary',
          color: THEME.softCreamYellow,
          height: 'sm',
          action: createMessageAction('ประวัติ 5 ทริปล่าสุด', 'ประวัติ 5 ทริปล่าสุด'),
        },
      ]
    : [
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
          action: createMessageAction('ตั้งค่ารถ', 'ตั้งค่ารถ'),
        },
        {
          type: 'button',
          style: 'secondary',
          color: THEME.softMint,
          height: 'sm',
          action: createMessageAction('ประวัติ 5 ทริปล่าสุด', 'ประวัติ 5 ทริปล่าสุด'),
        },
      ];

  const quickReplyItems: messagingApi.QuickReplyItem[] = hasActiveTrip
    ? [
        createQuickReplyItem('เติมน้ำมัน', 'เติมน้ำมัน'),
        createQuickReplyItem('จบทริป', 'จบทริป'),
        createQuickReplyItem('ประวัติ 5 ทริปล่าสุด', 'ประวัติ 5 ทริปล่าสุด'),
        createQuickReplyItem('ตั้งค่ารถ', 'ตั้งค่ารถ'),
      ]
    : [
        createQuickReplyItem('เริ่มทริป', 'เริ่มทริป'),
        createQuickReplyItem('ตั้งค่ารถ', 'ตั้งค่ารถ'),
        createQuickReplyItem('ประวัติ 5 ทริปล่าสุด', 'ประวัติ 5 ทริปล่าสุด'),
      ];

  const bubble: messagingApi.FlexBubble = {
    type: 'bubble',
    size: 'mega',
    header: {
      type: 'box',
      layout: 'vertical',
      backgroundColor: THEME.deepForestGreen,
      paddingAll: '18px',
      contents: headerContents,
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
          contents: statusCardContents,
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
      contents: footerContents,
    },
  };

  return {
    type: 'flex',
    altText,
    contents: bubble,
    quickReply: {
      items: quickReplyItems,
    },
  };
}

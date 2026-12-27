import readline from 'node:readline';
import type { messagingApi } from '@line/bot-sdk';
import { initDatabase } from '../db/database';
import { DatabaseRepository } from '../db/repositories';
import { ConversationStateMachine } from '../services/stateMachine';
import type { OcrRefillResult } from '../types';

function formatReplies(messages: messagingApi.Message[]): string {
  return messages
    .map((msg) => {
      const quickReplies =
        msg.quickReply?.items
          ?.map((item) => (item.action && 'label' in item.action ? `[${item.action.label}]` : ''))
          .filter(Boolean)
          .join(' ') ?? '';

      if (msg.type === 'text') {
        return `🤖 Bot: ${msg.text}${quickReplies ? `\n   Quick Reply: ${quickReplies}` : ''}`;
      }

      if (msg.type === 'flex') {
        const containerType = msg.contents.type;
        const cardCount =
          containerType === 'carousel' ? ` (${msg.contents.contents.length} cards)` : '';
        return `🤖 Bot [Flex:${containerType}${cardCount}]: ${msg.altText}${quickReplies ? `\n   Quick Reply: ${quickReplies}` : ''}`;
      }

      return `🤖 Bot [${msg.type}]`;
    })
    .join('\n');
}

export function runAutomatedDemo(): void {
  const db = initDatabase(':memory:');
  const repo = new DatabaseRepository(db);
  const sm = new ConversationStateMachine(repo);
  const userId = 'U_DEMO_USER';

  const send = (text: string) => {
    console.log(`\n👤 User: ${text}`);
    const replies = sm.handleTextInput(userId, text, 'Demo Driver');
    console.log(formatReplies(replies));
    return replies;
  };

  console.log('=======================================================');
  console.log('  LINE Fuel Tracker Bot — Automated End-to-End Demo');
  console.log('=======================================================');

  // 1. Setup Vehicle (40L, 10 bars)
  send('ตั้งค่ารถ');
  send('Honda City Turbo');
  send('40');
  send('10');

  // 2. Start Trip (143,240 km, full tank)
  send('เริ่มทริป');
  send('ทริปเชียงใหม่-กรุงเทพ');
  send('143240');
  send('เต็มถัง');

  // 3. Refill #1 (Manual: 650 THB @ 30.07 THB/L)
  send('เติมน้ำมัน');
  send('PT ปทุมธานี');
  send('650');
  send('30.07');
  send('20');

  // 4. Refill #2 (Simulated Gemini OCR from Max Me / slip: 900 THB @ 30.07 THB/L)
  const ocrSample: OcrRefillResult = {
    branch: 'PT Max Me นครสวรรค์',
    amountBaht: 900,
    pricePerLiter: 30.07,
    liters: Number((900 / 30.07).toFixed(4)),
    points: 30,
    confidence: 'HIGH',
  };
  console.log('\n👤 User: [ส่งรูปสลิปน้ำมัน / Max Me -> Gemini OCR]');
  console.log(formatReplies(sm.handleOcrDraft(userId, ocrSample, 'Demo Driver')));
  send('ยืนยันบันทึก');

  // 5. End Trip (144,932 km, 6/10 bars remaining -> 24L)
  send('จบทริป & สรุปผล');
  send('144932');
  const summaryReplies = send('6/10');

  // 6. View History
  send('ประวัติ 5 ทริปล่าสุด');

  const summaryFlex = summaryReplies.find((m) => m.type === 'flex');
  if (!summaryFlex || summaryFlex.type !== 'flex') {
    throw new Error('Demo failed: expected Trip Summary Flex message.');
  }

  console.log('\n=======================================================');
  console.log('  ✅ Demo completed successfully!');
  console.log('=======================================================');
  db.close();
}

function runInteractive(): void {
  const db = initDatabase(':memory:');
  const repo = new DatabaseRepository(db);
  const sm = new ConversationStateMachine(repo);
  const userId = 'U_LOCAL_CLI';

  console.log('🚗 LINE Fuel Tracker Local Simulator (in-memory SQLite)');
  console.log('พิมพ์คำสั่ง เช่น "เมนู", "ตั้งค่ารถ", "เริ่มทริป", "เติมน้ำมัน", "จบทริป", "ประวัติ"');
  console.log('พิมพ์ "/ocr" เพื่อจำลองการส่งรูปสลิปน้ำมัน, พิมพ์ "exit" เพื่อออก\n');

  console.log(formatReplies(sm.handleTextInput(userId, 'เมนู', 'Local Tester')));

  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    prompt: '\n👤 You > ',
  });

  rl.prompt();
  rl.on('line', (line) => {
    const input = line.trim();
    if (!input) {
      rl.prompt();
      return;
    }
    if (input.toLowerCase() === 'exit' || input.toLowerCase() === 'quit') {
      rl.close();
      return;
    }

    if (input === '/ocr') {
      const sample: OcrRefillResult = {
        branch: 'PTT สาขาบางนา',
        amountBaht: 900,
        pricePerLiter: 30.07,
        liters: Number((900 / 30.07).toFixed(4)),
        points: 25,
        confidence: 'HIGH',
      };
      console.log(formatReplies(sm.handleOcrDraft(userId, sample, 'Local Tester')));
    } else {
      console.log(formatReplies(sm.handleTextInput(userId, input, 'Local Tester')));
    }
    rl.prompt();
  });

  rl.on('close', () => {
    db.close();
    console.log('\n👋 ปิด Simulator แล้ว');
    process.exit(0);
  });
}

if (require.main === module) {
  if (process.argv.includes('--demo')) {
    runAutomatedDemo();
  } else {
    runInteractive();
  }
}

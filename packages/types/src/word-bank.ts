export interface WordBankEntry {
  word: string;
  category: string;
  lang: 'en' | 'th';
}

export interface WordCategoryGroup {
  name: string;
  count: number;
  lang: 'en' | 'th';
}

// In-memory word bank used by Who Am I (RANDOM mode and the AI fallback).
// No database needed — this is the single source of truth for both the
// client (category list) and the server (word picking).
export const WORD_BANK: WordBankEntry[] = [
  // English — Animals
  { word: 'Elephant', category: 'Animals', lang: 'en' },
  { word: 'Penguin', category: 'Animals', lang: 'en' },
  { word: 'Dolphin', category: 'Animals', lang: 'en' },
  { word: 'Octopus', category: 'Animals', lang: 'en' },
  { word: 'Crocodile', category: 'Animals', lang: 'en' },
  { word: 'Kangaroo', category: 'Animals', lang: 'en' },
  // English — Food
  { word: 'Pizza', category: 'Food', lang: 'en' },
  { word: 'Sushi', category: 'Food', lang: 'en' },
  { word: 'Durian', category: 'Food', lang: 'en' },
  { word: 'Pancake', category: 'Food', lang: 'en' },
  { word: 'Noodles', category: 'Food', lang: 'en' },
  // English — Places
  { word: 'Paris', category: 'Places', lang: 'en' },
  { word: 'Beach', category: 'Places', lang: 'en' },
  { word: 'Museum', category: 'Places', lang: 'en' },
  { word: 'Airport', category: 'Places', lang: 'en' },
  { word: 'The Moon', category: 'Places', lang: 'en' },
  // English — Objects
  { word: 'Guitar', category: 'Objects', lang: 'en' },
  { word: 'Umbrella', category: 'Objects', lang: 'en' },
  { word: 'Bicycle', category: 'Objects', lang: 'en' },
  { word: 'Washing machine', category: 'Objects', lang: 'en' },
  // English — Famous people
  { word: 'Harry Potter', category: 'Famous People', lang: 'en' },
  { word: 'Einstein', category: 'Famous People', lang: 'en' },
  { word: 'Batman', category: 'Famous People', lang: 'en' },
  { word: 'Michael Jackson', category: 'Famous People', lang: 'en' },

  // Thai — สัตว์ (Animals)
  { word: 'ช้าง', category: 'สัตว์', lang: 'th' },
  { word: 'เพนกวิน', category: 'สัตว์', lang: 'th' },
  { word: 'โลมา', category: 'สัตว์', lang: 'th' },
  { word: 'ปลาหมึก', category: 'สัตว์', lang: 'th' },
  { word: 'จระเข้', category: 'สัตว์', lang: 'th' },
  { word: 'จิงโจ้', category: 'สัตว์', lang: 'th' },
  // Thai — อาหาร (Food)
  { word: 'พิซซ่า', category: 'อาหาร', lang: 'th' },
  { word: 'ซูชิ', category: 'อาหาร', lang: 'th' },
  { word: 'ทุเรียน', category: 'อาหาร', lang: 'th' },
  { word: 'แพนเค้ก', category: 'อาหาร', lang: 'th' },
  { word: 'ก๋วยเตี๋ยว', category: 'อาหาร', lang: 'th' },
  // Thai — สถานที่ (Places)
  { word: 'ปารีส', category: 'สถานที่', lang: 'th' },
  { word: 'ชายหาด', category: 'สถานที่', lang: 'th' },
  { word: 'พิพิธภัณฑ์', category: 'สถานที่', lang: 'th' },
  { word: 'สนามบิน', category: 'สถานที่', lang: 'th' },
  { word: 'ดวงจันทร์', category: 'สถานที่', lang: 'th' },
  // Thai — สิ่งของ (Objects)
  { word: 'กีตาร์', category: 'สิ่งของ', lang: 'th' },
  { word: 'ร่ม', category: 'สิ่งของ', lang: 'th' },
  { word: 'จักรยาน', category: 'สิ่งของ', lang: 'th' },
  { word: 'เครื่องซักผ้า', category: 'สิ่งของ', lang: 'th' },
  // Thai — บุคคล (Famous people)
  { word: 'แฮร์รี่ พอตเตอร์', category: 'บุคคล', lang: 'th' },
  { word: 'ไอน์สไตน์', category: 'บุคคล', lang: 'th' },
  { word: 'แบทแมน', category: 'บุคคล', lang: 'th' },
  { word: 'ไมเคิล แจ็คสัน', category: 'บุคคล', lang: 'th' },
];

const WORD_BANK_INDEX: Map<string, WordBankEntry[]> = (() => {
  const map = new Map<string, WordBankEntry[]>();
  for (const entry of WORD_BANK) {
    const key = `${entry.lang}:${entry.category}`;
    const list = map.get(key) ?? [];
    list.push(entry);
    map.set(key, list);
  }
  return map;
})();

/** Distinct categories per language, with the number of available words. */
export function getCategories(lang: 'en' | 'th'): WordCategoryGroup[] {
  const counts = new Map<string, number>();
  for (const entry of WORD_BANK) {
    if (entry.lang !== lang) continue;
    counts.set(entry.category, (counts.get(entry.category) ?? 0) + 1);
  }
  return [...counts.entries()].map(([name, count]) => ({ name, count, lang }));
}

/** Randomly pick up to `count` unique words from a category + language. */
export function getRandomWords(
  category: string,
  lang: 'en' | 'th',
  count: number,
): WordBankEntry[] {
  const pool = WORD_BANK_INDEX.get(`${lang}:${category}`) ?? [];
  const shuffled = [...pool].sort(() => Math.random() - 0.5);
  return shuffled.slice(0, count);
}

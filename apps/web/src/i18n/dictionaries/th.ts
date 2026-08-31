import { GameType } from '@repo/types';
import type { Dictionary } from './schema';

export const th: Dictionary = {
  games: {
    [GameType.WHO_FIRST]: {
      name: 'ใครก่อน',
      tagline: 'เกมแข่งความไว — กดก่อน แต่ห้ามกดก่อนสัญญาณ',
      rules: 'อ่านกติกาใครก่อน',
    },
    [GameType.WHO_AM_I]: {
      name: 'ฉันคือใคร',
      tagline: 'เดาคำลับบนการ์ดของคุณให้ได้',
      rules: 'อ่านกติกาฉันคือใคร',
    },
    [GameType.WHO_KNOW]: {
      name: 'ใครรู้',
      tagline: 'เกมสายสืบสังคมแห่งความรู้ที่ซ่อนอยู่',
      rules: 'อ่านกติกาใครรู้',
    },
    [GameType.SABOTEUR]: {
      name: 'ซาบอเทอร์',
      tagline: 'ขุดทองให้ได้ — อย่าไว้ใจใคร',
      rules: 'อ่านกติกาซาบอเทอร์',
    },
  },
  platform: {
    connecting: 'กำลังเชื่อมต่อ…',
    connected: 'เชื่อมต่อแล้ว',
    displayName: 'ชื่อที่แสดง',
    enterNamePlaceholder: 'กรอกชื่อของคุณ',
    enterGame: 'เข้าร่วมเกม',
    createRoom: 'สร้างห้อง',
    joinRoom: 'เข้าร่วม',
    roomCodePlaceholder: 'รหัสห้อง',
    publicLobbies: 'ห้องสาธารณะ',
    playersInRoom: 'คนในห้อง',
    host: 'เจ้าของห้อง',
    leave: 'ออกจากห้อง',
    waitingRoom: 'ห้องรอ',
    startGame: 'เริ่มเกม',
    startingGame: 'กำลังเริ่ม…',
    you: 'คุณ',
    viewer: 'ผู้ชม',
    offline: 'ออฟไลน์',
    copyLink: 'คัดลอกลิงก์เชิญ',
    cancel: 'ยกเลิก',
    close: 'ปิด',
    noGamesYet: 'ยังไม่มีเกมลงทะเบียน',
    hostSelection: 'เลือกเจ้าของห้อง',
    roundRobin: 'สลับกัน',
    random: 'สุ่ม',
    timerMinutes: 'เวลาจับเวลา (นาที)',
    minutes: 'นาที',
    playAgain: 'เล่นอีกครั้ง',
    connectedTo: 'เชื่อมต่อกับ',
  },
  result: {
    winners: 'ผู้ชนะ',
    playAgain: 'เล่นอีกครั้ง',
  },
  errors: {
    enterNameFirst: 'กรุณากรอกชื่อก่อน',
    roomNotFound: 'ไม่พบห้อง หรือชื่อนี้ถูกใช้แล้ว',
    roomClosed: 'เจ้าของห้องออกจากห้องแล้ว',
    invalidAction: 'การกระทำไม่ถูกต้อง',
  },
  common: {
    yes: 'ใช่',
    no: 'ไม่',
    you: 'คุณ',
  },
};

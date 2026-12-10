// สุ่มสี banner แบบ deterministic จาก id ห้อง (รองรับทั้งโทนสว่างพาสเทลและโหมดกลางคืนอัตโนมัติ)
import { useTheme } from '../composables/useTheme.js'

const lightPalette = [
  { from: '#fff3c4', to: '#ffe08a' }, // เหลืองนวล
  { from: '#cfe8ff', to: '#9fcdfd' }, // ฟ้าอ่อน
  { from: '#ffd6ec', to: '#ffb0da' }, // ชมพูพาสเทล
  { from: '#d4f5d4', to: '#a8e6a1' }, // เขียวใบไม้
  { from: '#e0d4ff', to: '#c7aefc' }, // ม่วงลาเวนเดอร์
  { from: '#ffe0cc', to: '#ffc199' }, // ส้มพีช
  { from: '#c4f5ff', to: '#8ae8ff' }, // ฟ้าเทอร์คอยส์
  { from: '#ffe8b0', to: '#ffd166' }, // ทองอบอุ่น
  { from: '#ccf5e7', to: '#8ee3c8' }, // เขียวมิ้นท์สดใส
]

const darkPalette = [
  { from: '#3d331d', to: '#544524' }, // ทองอำพันเข้ม
  { from: '#1b3452', to: '#244973' }, // น้ำเงินทะเลลึก
  { from: '#472137', to: '#612d4b' }, // กุหลาบเข้ม
  { from: '#193b2c', to: '#23523d' }, // เขียวป่าสน
  { from: '#2e224d', to: '#41306b' }, // ม่วงครามเข้ม
  { from: '#4a2b1d', to: '#633a27' }, // ส้มอิฐอุ่นเข้ม
  { from: '#153a47', to: '#1e5263' }, // ฟ้าเทอร์คอยส์เข้ม
  { from: '#403119', to: '#594422' }, // คาราเมลเข้ม
  { from: '#163d35', to: '#1f544a' }, // มิ้นท์มรกตเข้ม
]

// ไล่สีตามลำดับที่แสดงในหน้า (reactive ตามธีมปัจจุบันเมื่อเรียกใน computed)
export function getClassroomColorByIndex(index) {
  const { isDarkTheme } = useTheme()
  const activePalette = isDarkTheme.value ? darkPalette : lightPalette
  return activePalette[index % activePalette.length]
}

export function hashId(id) {
  let h = 0
  for (const ch of String(id)) {
    h = (h * 31 + ch.charCodeAt(0)) >>> 0
  }
  return h
}

export function getClassroomColorById(id) {
  return getClassroomColorByIndex(hashId(id))
}

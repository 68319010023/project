// สุ่มสี banner แบบ deterministic จาก id ห้อง (โทนพาสเทลสดใส อ่านตัวอักษร #1a1a1a ชัดทุกระดับ)
const palette = [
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

// ไล่สีตามลำดับที่แสดงในหน้า
export function getClassroomColorByIndex(index) {
  return palette[index % palette.length]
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

-- supabase/sql/user_theme_config.sql
-- เพิ่มคอลัมน์ theme_config (jsonb) ในตาราง profiles เพื่อเก็บธีมสีที่ผู้ใช้เลือกและธีมกำหนดสีเอง (1 ธีมต่อบัญชี)
-- ทำให้ล็อกอินจากเครื่องอื่นแล้วได้ธีมสีที่เซฟไว้ทันที
-- วิธีใช้: คัดลอกไฟล์นี้ไปรันใน Supabase Dashboard -> SQL Editor (รันซ้ำได้ปลอดภัย)

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS theme_config jsonb DEFAULT NULL;

COMMENT ON COLUMN public.profiles.theme_config IS
  'การตั้งค่าธีมสีของผู้ใช้รูปแบบ {"id": "classic|ocean|matcha|warm|rose|lavender|midnight|dusk|custom", "custom": {"mode": "light|dark", "nav": "#...", "bg": "#...", "primary": "#...", "accent": "#..."}}';

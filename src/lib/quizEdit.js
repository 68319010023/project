// The content and publication RPCs commit separately. Hide first when editing a
// draft/scheduled quiz, and publish only after the new questions are confirmed.
export async function saveQuizEdit(client, params, publication) {
  const hideFirst = publication && (!publication.is_published || publication.publish_at !== null)
  let visibilitySaved = false
  let contentSaved = false
  let keepUploads = false

  async function saveVisibility() {
    const { data, error } = await client.rpc('set_work_publish_state', {
      p_kind: 'quiz', p_work_id: params.p_quiz_id,
      p_is_published: publication.is_published, p_publish_at: publication.publish_at,
    })
    if (error?.code === '42883' || error?.code === 'PGRST202') {
      throw new Error('กรุณารันไฟล์ SQL work_publish_schedule.sql ใน Supabase ก่อนใช้ระบบฉบับร่าง/ตั้งเวลาปล่อย')
    }
    if (error) throw error
    const expectedTime = publication.publish_at === null ? null : Date.parse(publication.publish_at)
    const savedTime = data?.publish_at === null ? null : Date.parse(data?.publish_at)
    if (!data?.ok || data.is_published !== publication.is_published || savedTime !== expectedTime) {
      throw new Error('เซิร์ฟเวอร์ยังไม่ยืนยันสถานะการเผยแพร่ที่เลือก กรุณาลองอีกครั้ง')
    }
    visibilitySaved = true
  }

  try {
    if (hideFirst) await saveVisibility()
    // If the response is lost, the new files may already be referenced.
    keepUploads = true
    const write = await client.rpc('update_quiz', params)
    if (write.error) {
      keepUploads = !quizWriteWasRejected(write)
      throw write.error
    }
    contentSaved = true
    if (publication && !hideFirst) await saveVisibility()
    return { visibilitySaved, keepUploads }
  } catch (error) {
    let message = error.message || 'บันทึกการแก้ไขไม่สำเร็จ ลองใหม่อีกครั้ง'
    if (visibilitySaved) {
      const savedState = publication.is_published ? 'บันทึกเวลาปล่อยข้อสอบแล้ว' : 'เปลี่ยนเป็นฉบับร่างแล้ว'
      message = `${savedState} แต่ยังยืนยันการบันทึกโจทย์ไม่ได้ · ${message}`
    } else if (contentSaved) {
      message = `บันทึกโจทย์แล้ว แต่ยังยืนยันการเผยแพร่ไม่ได้ · ${message}`
    }
    return { visibilitySaved, keepUploads, error: new Error(message, { cause: error }) }
  }
}

export function quizWriteWasRejected({ error, status }) {
  return status >= 400 && status < 500 && /^(?:[0-9A-Z]{5}|PGRST\d{3})$/.test(error?.code || '')
}

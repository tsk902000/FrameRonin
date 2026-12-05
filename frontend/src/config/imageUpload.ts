/** Upload limits shared by the image tools: PNG / JPG / JFIF / WebP up to 30 MB. */
export const IMAGE_UPLOAD_ACCEPT: readonly string[] = ['.png', '.jpg', '.jpeg', '.jfif', '.webp']
export const IMAGE_UPLOAD_MAX_MB = 30
/** The double-background matte compares two large renders of the same image. */
export const MATTE_PAIR_MAX_MB = 200

/** Keep a dragged stash item's own name when it has one; otherwise fall back to a timestamped name. */
export function stashDropName(dragged: string, mime: string): string {
  const ext = mime === 'image/jpeg' ? 'jpg' : mime === 'image/webp' ? 'webp' : mime === 'image/gif' ? 'gif' : 'png'
  // eslint-disable-next-line no-control-regex
  const clean = dragged.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').trim().slice(0, 120)
  if (!clean) return `stash_${Date.now()}.${ext}`
  return /\.[A-Za-z0-9]{2,5}$/.test(clean) ? clean : `${clean}.${ext}`
}

/** JFIF is JPEG; browsers may report it with an empty or non-standard type. */
export function normalizeImageFile(file: File): File {
  if (/\.jfif$/i.test(file.name) && file.type !== 'image/jpeg') {
    return new File([file], file.name, { type: 'image/jpeg', lastModified: file.lastModified })
  }
  return file
}

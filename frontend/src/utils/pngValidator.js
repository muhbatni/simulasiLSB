const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]

/**
 * Validasi ketat agar berkas benar-benar berformat PNG lossless
 * melalui pemeriksaan ekstensi, tipe MIME, dan 8-byte magic header PNG.
 */
export async function validatePngFile(file) {
  if (!file) {
    return { valid: false, message: 'Tidak ada berkas yang dipilih.' }
  }

  const name = (file.name || '').toLowerCase()
  const mime = (file.type || '').toLowerCase()

  if (!name.endsWith('.png') || (mime && mime !== 'image/png')) {
    return {
      valid: false,
      message: 'Format berkas ditolak. Fitur ini hanya menerima gambar berformat PNG (.png) lossless.',
    }
  }

  try {
    const headerBuf = await file.slice(0, 8).arrayBuffer()
    const header = new Uint8Array(headerBuf)
    const isMagicValid =
      header.length === 8 && PNG_SIGNATURE.every((byte, idx) => header[idx] === byte)

    if (!isMagicValid) {
      return {
        valid: false,
        message: 'Isi berkas bukan format PNG lossless yang valid (magic header PNG tidak cocok).',
      }
    }
  } catch {
    return {
      valid: false,
      message: 'Gagal membaca header berkas PNG. Pastikan berkas tidak rusak.',
    }
  }

  return { valid: true, message: '' }
}

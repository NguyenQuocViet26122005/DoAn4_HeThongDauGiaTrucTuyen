import fs = require('node:fs/promises');
import path = require('node:path');
import sharp = require('sharp');
import { createWorker } from 'tesseract.js';
import { baoDam, LoiUngDung } from '../utils/loi';

let dangDocAnh = false;

// OCR hay đọc nhầm vân da, hoa văn, ánh kim thành "chữ". Chỉ coi một dòng là chữ khi có từ từ hai ký tự
// đạt độ tin cậy này, hoặc trông giống số điện thoại/email dù OCR đọc kém.
const TIN_CAY_TOI_THIEU = 50;

export function laDongChu(dong) {
  // Thiếu dữ liệu từng từ thì không đủ căn cứ để bỏ qua: vẫn che.
  if (!dong.words?.length) {
    return true;
  }

  const chu = dong.text ?? dong.words.map((t) => t.text).join(' ');

  return (
    /\d{3,}|@|\d(?:[\s.\-()]*\d){5,}/.test(chu) ||
    dong.words.some(
      (t) =>
        t.confidence >= TIN_CAY_TOI_THIEU && (t.text.match(/[\p{L}\p{N}]/gu) ?? []).length >= 2,
    )
  );
}

// Che các dòng chữ OCR phát hiện, bỏ EXIF/GPS. Ảnh đã che mới được gửi ra AI.
export async function cheChu(buffer: Buffer, worker) {
  const anh = await sharp(buffer, { limitInputPixels: 24000000 })
    .rotate()
    .resize({
      width: 1200,
      height: 1200,
      fit: 'inside',
      withoutEnlargement: true,
    })
    .png()
    .toBuffer();
  const { data } = await worker.recognize(anh, {}, { blocks: true, text: true });
  const meta = await sharp(anh).metadata();
  const lopChe: sharp.OverlayOptions[] = [];
  let daXuLyChu = false;

  for (const block of data.blocks ?? []) {
    for (const para of block.paragraphs ?? []) {
      for (const line of para.lines ?? []) {
        if (!laDongChu(line)) {
          daXuLyChu = true;
          continue;
        }

        const b = line.bbox;
        const left = Math.max(0, b.x0 - 8);
        const top = Math.max(0, b.y0 - 8);
        const width = Math.min(meta.width - left, b.x1 - left + 8);
        const height = Math.min(meta.height - top, b.y1 - top + 8);

        if (width > 0 && height > 0) {
          daXuLyChu = true;
          lopChe.push({
            input: await sharp({
              create: {
                width,
                height,
                channels: 3,
                background: '#555555',
              },
            })
              .png()
              .toBuffer(),
            left,
            top,
          });
        }
      }
    }
  }

  // Nếu OCR có chữ nhưng không có tọa độ thì chặn thay vì gửi ảnh chưa che.
  baoDam(!data.text?.trim() || daXuLyChu, 422, 'Không che được chữ trên ảnh; hãy chọn ảnh khác');

  return `data:image/jpeg;base64,${(await sharp(anh).composite(lopChe).jpeg({ quality: 75 }).toBuffer()).toString('base64')}`;
}

// Mỗi tiến trình chỉ chạy một bộ OCR một lúc; bận thì báo 429 để nơi gọi tự quyết định.
export async function voiBoDocChu<T>(viec: (worker) => Promise<T>): Promise<T> {
  baoDam(!dangDocAnh, 429, 'Đang xử lý ảnh khác; vui lòng thử lại sau');

  dangDocAnh = true;

  let worker;
  let timer;

  try {
    const langPath = path.resolve(__dirname, '../../.local/ocr');

    await fs.mkdir(langPath, { recursive: true });
    await Promise.all(
      ['eng', 'vie'].map(async (code) => {
        const cfg = require(`@tesseract.js-data/${code}`);

        await fs.copyFile(
          path.join(cfg.langPath, `${code}.traineddata.gz`),
          path.join(langPath, `${code}.traineddata.gz`),
        );
      }),
    );

    worker = await createWorker('eng+vie', 1, {
      langPath,
      gzip: true,
      cacheMethod: 'none',
    });
    await worker.setParameters({ user_defined_dpi: '150' });

    return await Promise.race([
      viec(worker),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('OCR_TIMEOUT')), 60000);
      }),
    ]);
  } catch (e) {
    if (e instanceof LoiUngDung) {
      throw e;
    }
    console.warn('LISTING_OCR_FAILED', {
      loai: e?.message === 'OCR_TIMEOUT' ? 'timeout' : 'decode_or_ocr',
    });
    throw new LoiUngDung(
      422,
      'Không xử lý được ảnh. Hãy thử ảnh JPEG/PNG/WebP rõ nét khác hoặc điền form thủ công.',
    );
  } finally {
    clearTimeout(timer);
    try {
      if (worker) {
        await worker.terminate();
      }
    } finally {
      dangDocAnh = false;
    }
  }
}

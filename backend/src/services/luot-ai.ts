import type { z } from 'zod';
import hoTro = require('../repositories/ho-tro-dang-ban');
import heThong = require('../repositories/he-thong');
import khoBanGhi = require('../repositories/ban-ghi');
import { giaoDich } from '../repositories/ket-noi';
import { ghiNhatKy } from './nhat-ky-thong-bao';
import { taoNoiDung } from './ai';

export const THONG_BAO_HET_LUOT =
  'Hệ thống đã dùng hết lượt AI trong ngày. Kiểm tra cơ bản và form đăng bán vẫn dùng bình thường.';

export function gioiHanAINgay() {
  const so = Number(process.env.AI_GIOI_HAN_NGAY || 200);

  return Number.isInteger(so) && so > 0 ? so : 200;
}

export async function luotAIHomNay() {
  const daDung = await hoTro.demLuotAIHomNay();
  const gioiHan = gioiHanAINgay();

  return {
    da_dung: daDung,
    gioi_han: gioiHan,
    con_luot: daDung < gioiHan,
  };
}

// Đếm và ghi lượt trong cùng một transaction có khóa, nên nhiều yêu cầu cùng lúc không vượt trần.
// Transaction kết thúc trước khi gọi AI để không giữ khóa trong lúc chờ mạng.
const giuLuot = (tacVu: string, soAnh: number): Promise<string | null> =>
  giaoDich(async () => {
    await heThong.khoaCauHinh();
    if (!(await luotAIHomNay()).con_luot) {
      return null;
    }

    return ghiNhatKy(null, 'AI_GOI', 'ai', null, {
      tac_vu: tacVu,
      ket_qua: 'DANG_GOI',
      so_anh: soAnh,
    });
  });

// Gọi AI có trần theo ngày và ghi kết quả từng lượt để Admin theo dõi chi phí, lỗi.
// Nhật ký chỉ có tên tác vụ, kết quả và số ảnh; không có nội dung, ảnh hay khóa.
export async function goiAICoGioiHan<T extends z.ZodType>(
  schema: T,
  duLieu: unknown,
  tacVu: string,
  anh: string[] = [],
): Promise<{ ket_qua: z.infer<T> | null; het_luot: boolean }> {
  const luotId = await giuLuot(tacVu, anh.length);

  if (!luotId) {
    console.warn('AI_FAILED', { tac_vu: tacVu, loai: 'gioi_han_ngay' });

    return { ket_qua: null, het_luot: true };
  }

  let loi = '';
  const ketQua = await taoNoiDung(schema, duLieu, tacVu, anh, (loai) => {
    loi ||= loai;
  });

  try {
    await khoBanGhi.capNhat('nhat_ky_hoat_dong', luotId, {
      du_lieu_moi: JSON.stringify({
        tac_vu: tacVu,
        ket_qua: ketQua ? 'THANH_CONG' : loi || 'KHONG_RO',
        so_anh: anh.length,
      }),
    });
  } catch {
    console.warn('AI_LOG_FAILED', { tac_vu: tacVu });
  }

  return { ket_qua: ketQua, het_luot: false };
}

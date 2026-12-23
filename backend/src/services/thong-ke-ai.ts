import hoTro = require('../repositories/ho-tro-dang-ban');
import { aiSanSang } from './ai';
import { luotAIHomNay } from './luot-ai';

const SO_NGAY = 30;

const docJSON = (giaTri) => {
  if (typeof giaTri !== 'string') {
    return giaTri ?? {};
  }
  try {
    return JSON.parse(giaTri);
  } catch {
    return {};
  }
};

const tiLe = (tu: number, mau: number) => (mau ? Math.round((tu * 1000) / mau) / 10 : null);

// Tổng hợp từ nhật ký: lượt gọi AI, mức người bán dùng gợi ý, cảnh báo so với quyết định duyệt.
// Quyết định duyệt ghi trước khi có tính năng này (không có trường canh_bao) bị bỏ khỏi phép so.
export function tongHopThongKeAI(cacDong: { hanh_dong: string; du_lieu_moi: unknown }[]) {
  const luotGoi = {
    tong: 0,
    thanh_cong: 0,
    dang_goi: 0,
    loi: {} as Record<string, number>,
    co_anh: 0,
  };
  const goiY = {
    so_lan: 0,
    so_truong_goi_y: 0,
    so_truong_ap_dung: 0,
    so_truong_sua_lai: 0,
    theo_truong: {} as Record<string, { ap_dung: number; sua_lai: number }>,
  };
  const nhom = () => ({ duyet: 0, tu_choi: 0 });
  const kiemDuyet = {
    co_canh_bao: nhom(),
    khong_canh_bao: nhom(),
    ai_da_ra_soat: { co_canh_bao: nhom(), khong_canh_bao: nhom() },
  };

  for (const dong of cacDong) {
    const d = docJSON(dong.du_lieu_moi);

    if (dong.hanh_dong === 'AI_GOI') {
      luotGoi.tong++;
      if (d.so_anh > 0) {
        luotGoi.co_anh++;
      }
      if (d.ket_qua === 'THANH_CONG') {
        luotGoi.thanh_cong++;
      } else if (d.ket_qua === 'DANG_GOI') {
        // Đang chờ AI trả lời, hoặc máy chủ dừng giữa chừng; chưa đủ căn cứ để tính là lỗi.
        luotGoi.dang_goi++;
      } else {
        const loai = String(d.ket_qua || 'KHONG_RO');

        luotGoi.loi[loai] = (luotGoi.loi[loai] ?? 0) + 1;
      }
    } else if (dong.hanh_dong === 'AI_GOI_Y_PHAN_HOI') {
      const cacTruong = Array.isArray(d.cac_truong) ? d.cac_truong : [];

      goiY.so_lan++;
      goiY.so_truong_goi_y += Number(d.so_truong_goi_y) || 0;
      goiY.so_truong_ap_dung += cacTruong.length;
      for (const t of cacTruong) {
        const muc = (goiY.theo_truong[t.truong] ??= { ap_dung: 0, sua_lai: 0 });

        muc.ap_dung++;
        if (t.sua_lai) {
          muc.sua_lai++;
          goiY.so_truong_sua_lai++;
        }
      }
    } else if (Array.isArray(d.canh_bao)) {
      const khoa = d.trang_thai === 'DA_DUYET' ? 'duyet' : 'tu_choi';
      const coCanhBao = d.canh_bao.length > 0 || (d.canh_bao_ai?.length ?? 0) > 0;

      kiemDuyet[coCanhBao ? 'co_canh_bao' : 'khong_canh_bao'][khoa]++;
      if (Array.isArray(d.canh_bao_ai)) {
        kiemDuyet.ai_da_ra_soat[d.canh_bao_ai.length ? 'co_canh_bao' : 'khong_canh_bao'][khoa]++;
      }
    }
  }

  const tuChoi = (n: { duyet: number; tu_choi: number }) => tiLe(n.tu_choi, n.duyet + n.tu_choi);

  return {
    luot_goi: luotGoi,
    goi_y: {
      ...goiY,
      ti_le_ap_dung: tiLe(goiY.so_truong_ap_dung, goiY.so_truong_goi_y),
      ti_le_sua_lai: tiLe(goiY.so_truong_sua_lai, goiY.so_truong_ap_dung),
    },
    kiem_duyet: {
      ...kiemDuyet,
      ti_le_tu_choi_khi_co_canh_bao: tuChoi(kiemDuyet.co_canh_bao),
      ti_le_tu_choi_khi_khong_canh_bao: tuChoi(kiemDuyet.khong_canh_bao),
    },
  };
}

export async function thongKeAI() {
  return {
    so_ngay: SO_NGAY,
    ai_san_sang: aiSanSang(),
    hom_nay: await luotAIHomNay(),
    ...tongHopThongKeAI(
      (await hoTro.nhatKyAI(SO_NGAY)) as unknown as { hanh_dong: string; du_lieu_moi: unknown }[],
    ),
  };
}

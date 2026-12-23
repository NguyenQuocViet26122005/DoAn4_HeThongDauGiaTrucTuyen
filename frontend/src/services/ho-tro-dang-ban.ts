import { gui, http } from './api';

export interface CanhBaoTin {
  ma: string;
  noi_dung: string;
}
export interface KiemDuyetTin {
  canh_bao: CanhBaoTin[];
  anh_chua_doi_chieu: number;
  canh_bao_ai?: CanhBaoTin[];
  anh_ai_da_xem?: number;
  ai_san_sang?: boolean;
  thong_bao?: string | null;
}
export interface GoiYAnh {
  danh_muc_id: string;
  tieu_de: string | null;
  mo_ta: string | null;
  tinh_trang_san_pham: string | null;
  thuoc_tinh: { thuoc_tinh_id: string; gia_tri: string }[];
  can_bo_sung: string[];
}
export interface BanXemAnh {
  ma: string;
  anh: string[];
  thong_bao: string;
}
export interface PhanHoiGoiY {
  ma_goi_y: string;
  truong: string[];
}
export interface ThongKeAI {
  so_ngay: number;
  ai_san_sang: boolean;
  hom_nay: { da_dung: number; gioi_han: number; con_luot: boolean };
  luot_goi: {
    tong: number;
    thanh_cong: number;
    dang_goi: number;
    co_anh: number;
    loi: Record<string, number>;
  };
  goi_y: {
    so_lan: number;
    so_truong_goi_y: number;
    so_truong_ap_dung: number;
    so_truong_sua_lai: number;
    ti_le_ap_dung: number | null;
    ti_le_sua_lai: number | null;
    theo_truong: Record<string, { ap_dung: number; sua_lai: number }>;
  };
  kiem_duyet: {
    co_canh_bao: { duyet: number; tu_choi: number };
    khong_canh_bao: { duyet: number; tu_choi: number };
    ai_da_ra_soat: {
      co_canh_bao: { duyet: number; tu_choi: number };
      khong_canh_bao: { duyet: number; tu_choi: number };
    };
    ti_le_tu_choi_khi_co_canh_bao: number | null;
    ti_le_tu_choi_khi_khong_canh_bao: number | null;
  };
}

export interface TrangThaiAI {
  ai_san_sang: boolean;
  nha_cung_cap?: string | null;
}

// Có AI thì phải chờ model, lâu hơn hạn chờ mặc định. Chỉ gửi ảnh khi có mã bản xem đã đồng ý.
export async function raSoatTin(id: string, dungAI = false, maAnh?: string) {
  return (
    await http.post<{ data: KiemDuyetTin }>(
      `/listing-support/products/${id}/review`,
      { dung_ai: dungAI, ma_anh: maAnh },
      dungAI ? { timeout: 45000 } : undefined,
    )
  ).data.data;
}

// Máy chủ che chữ trên ảnh của tin để người dùng xem lại; chưa gửi gì cho AI.
export async function chuanBiAnhRaSoat(id: string) {
  return (
    await http.post<{ data: BanXemAnh }>(
      `/listing-support/products/${id}/review-photos`,
      {},
      { timeout: 90000 },
    )
  ).data.data;
}

// Báo máy chủ bỏ ảnh đã chuẩn bị; lỗi thì ảnh cũng tự hết hạn sau 10 phút.
export const boBanXemAnh = (ma: string) =>
  http.delete(`/listing-support/photos/${ma}`).catch(() => undefined);

export async function chuanBiAnh(files: File[]) {
  const form = new FormData();

  files.forEach((f) => form.append('photos', f));

  return (
    await http.post<{ data: BanXemAnh }>('/listing-support/photos/prepare', form, {
      timeout: 90000,
    })
  ).data.data;
}

export async function goiYAnh(ma: string, ghiChu: string) {
  return (
    await http.post<{
      data: { goi_y: GoiYAnh | null; ma_goi_y?: string; thong_bao: string };
    }>(
      '/listing-support/photos/suggest',
      {
        ma,
        ghi_chu: ghiChu,
        xac_nhan_anh_an_toan: true,
      },
      { timeout: 45000 },
    )
  ).data.data;
}

// Phản hồi chỉ để thống kê; lỗi không được làm hỏng việc lưu sản phẩm.
export const guiPhanHoiGoiY = (
  sanPhamId: string,
  maGoiY: string,
  cacTruong: { truong: string; sua_lai: boolean }[],
) =>
  gui(`/listing-support/products/${sanPhamId}/suggestion-feedback`, {
    ma_goi_y: maGoiY,
    cac_truong: cacTruong,
  });

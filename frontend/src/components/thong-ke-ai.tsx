import { useDuLieu } from '../hooks/su-dung-du-lieu';
import type { ThongKeAI } from '../services/ho-tro-dang-ban';
import '../styles/ho-tro-dang-ban.css';

const phanTram = (giaTri: number | null) => (giaTri === null ? '—' : `${giaTri}%`);

const tenLoi: Record<string, string> = {
  http: 'Lỗi kết nối/HTTP',
  incomplete: 'Bị cắt cụt',
  refusal: 'Model từ chối',
  schema: 'Sai khuôn',
  timeout: 'Quá thời gian',
  transport_or_json: 'Lỗi đường truyền',
  KHONG_RO: 'Không rõ',
};

// Số liệu đo hiệu quả AI: lượt gọi, mức người bán dùng gợi ý, cảnh báo so với quyết định duyệt.
export default function ThongKeAIHoTro() {
  const truyVan = useDuLieu<ThongKeAI>('/listing-support/stats');
  const d = truyVan.data;

  if (!d) {
    return null;
  }

  const loi = Object.entries(d.luot_goi.loi);
  const tongDuyet = (n: { duyet: number; tu_choi: number }) => n.duyet + n.tu_choi;

  return (
    <section className="tam-noi-dung thong-ke-ai" aria-label="Hiệu quả AI hỗ trợ đăng bán">
      <h2>AI hỗ trợ đăng bán · {d.so_ngay} ngày gần nhất</h2>
      {!d.ai_san_sang && (
        <p className="chu-mo">
          AI đang tắt trên máy chủ. Chỉ cảnh báo cơ bản được ghi nhận khi duyệt tin.
        </p>
      )}
      <div className="thong-ke-ai-luoi">
        <div>
          <span>Lượt gọi AI hôm nay</span>
          <strong>
            {d.hom_nay.da_dung}/{d.hom_nay.gioi_han}
          </strong>
          <small>
            {d.so_ngay} ngày: {d.luot_goi.tong} lượt, {d.luot_goi.thanh_cong} thành công,{' '}
            {d.luot_goi.dang_goi > 0 && `${d.luot_goi.dang_goi} chưa có kết quả, `}
            {d.luot_goi.co_anh} có ảnh
          </small>
        </div>
        <div>
          <span>Trường gợi ý được áp dụng</span>
          <strong>{phanTram(d.goi_y.ti_le_ap_dung)}</strong>
          <small>
            {d.goi_y.so_truong_ap_dung}/{d.goi_y.so_truong_goi_y} trường · {d.goi_y.so_lan} lần lưu
          </small>
        </div>
        <div>
          <span>Bị sửa lại trước khi lưu</span>
          <strong>{phanTram(d.goi_y.ti_le_sua_lai)}</strong>
          <small>{d.goi_y.so_truong_sua_lai} trường người bán đã đổi</small>
        </div>
        <div>
          <span>Tỉ lệ từ chối tin</span>
          <strong>{phanTram(d.kiem_duyet.ti_le_tu_choi_khi_co_canh_bao)}</strong>
          <small>
            khi có cảnh báo ({tongDuyet(d.kiem_duyet.co_canh_bao)} tin) ·{' '}
            {phanTram(d.kiem_duyet.ti_le_tu_choi_khi_khong_canh_bao)} khi không có (
            {tongDuyet(d.kiem_duyet.khong_canh_bao)} tin)
          </small>
        </div>
      </div>
      {loi.length > 0 && (
        <p className="chu-mo">
          Lỗi AI: {loi.map(([loai, so]) => `${tenLoi[loai] ?? loai} ${so}`).join(' · ')}
        </p>
      )}
      <p className="chu-mo">
        Cảnh báo có giá trị khi tỉ lệ từ chối lúc có cảnh báo cao hơn rõ rệt so với lúc không có. Số
        liệu chỉ tính các quyết định duyệt từ khi bật tính năng đo.
      </p>
    </section>
  );
}

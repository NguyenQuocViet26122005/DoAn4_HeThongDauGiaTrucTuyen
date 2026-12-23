import { useEffect, useState } from 'react';
import { Alert, Button } from 'antd';
import AnhDaChe from './anh-da-che';
import {
  boBanXemAnh,
  chuanBiAnhRaSoat,
  raSoatTin,
  type BanXemAnh,
  type KiemDuyetTin,
  type TrangThaiAI,
} from '../services/ho-tro-dang-ban';
import { loiDeDoc } from '../services/api';
import { useDuLieu } from '../hooks/su-dung-du-lieu';
import '../styles/ho-tro-dang-ban.css';

export default function KiemDuyetNoiDung({ id, coBan }: { id: string; coBan?: KiemDuyetTin }) {
  const [ketQua, datKetQua] = useState<KiemDuyetTin>();
  const [banXem, datBanXem] = useState<BanXemAnh>();
  const [dangTai, datDangTai] = useState(false);
  const [loi, datLoi] = useState('');
  const trangThai = useDuLieu<TrangThaiAI>('/listing-support/status');
  const duLieu = ketQua ?? coBan;
  const coCanhBao = !!(duLieu?.canh_bao.length || duLieu?.canh_bao_ai?.length);

  useEffect(() => {
    // Bản đã lưu mới cần xóa kết quả rà soát và ảnh chờ gửi của bản trước đúng một lần.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    datKetQua(undefined);
    datBanXem(undefined);
  }, [coBan]);

  async function chay(congViec: () => Promise<void>) {
    datDangTai(true);
    datLoi('');
    try {
      await congViec();
    } catch (e) {
      datLoi(loiDeDoc(e));
    } finally {
      datDangTai(false);
    }
  }

  const quet = (dungAI: boolean, maAnh?: string) =>
    chay(async () => {
      const kq = await raSoatTin(id, dungAI, maAnh);

      datKetQua(kq);
      // AI chưa trả lời thì giữ ảnh đã xem để thử lại ngay.
      if (kq.anh_ai_da_xem) {
        datBanXem(undefined);
      }
    });
  const tenAI = trangThai.data?.nha_cung_cap ?? 'dịch vụ AI';

  return (
    <div className="kiem-duyet-tin">
      <h3>Cảnh báo nội dung</h3>
      {duLieu && (
        <Alert
          type={coCanhBao ? 'warning' : 'info'}
          title={
            coCanhBao
              ? 'Cần đối chiếu trước khi gửi hoặc duyệt'
              : 'Chưa thấy dấu hiệu trong kiểm tra cơ bản'
          }
          description={
            <>
              <ul>
                {[...duLieu.canh_bao, ...(duLieu.canh_bao_ai ?? [])].map((c) => (
                  <li key={c.ma}>{c.noi_dung}</li>
                ))}
              </ul>
              {!!duLieu.anh_chua_doi_chieu && (
                <p>
                  Một số ảnh không đọc được hoặc không phải ảnh cục bộ nên chưa đối chiếu đầy đủ.
                </p>
              )}
              {!!duLieu.anh_ai_da_xem && (
                <p>AI đã xem {duLieu.anh_ai_da_xem} ảnh sản phẩm đã che chữ.</p>
              )}
              <p>Cảnh báo là tín hiệu tham khảo. Admin vẫn quyết định duyệt hoặc từ chối.</p>
            </>
          }
        />
      )}
      <div className="cac-nut-kiem-dinh">
        <Button loading={dangTai} onClick={() => void quet(false)}>
          Kiểm tra lại bản đã lưu
        </Button>
        {trangThai.data?.ai_san_sang && (
          <>
            <Button loading={dangTai} onClick={() => void quet(true)}>
              Nhờ AI rà soát thêm
            </Button>
            {!banXem && (
              <Button
                loading={dangTai}
                onClick={() => void chay(async () => datBanXem(await chuanBiAnhRaSoat(id)))}
              >
                Rà soát kèm ảnh
              </Button>
            )}
          </>
        )}
      </div>
      {trangThai.data?.ai_san_sang && (
        <small>
          Nội dung tin và thuộc tính được gửi đến {tenAI}; hãy bỏ thông tin liên hệ, địa chỉ trước.
          Ảnh chỉ được gửi khi bạn chọn rà soát kèm ảnh và xem lại ảnh đã che chữ.
        </small>
      )}
      {banXem && (
        <>
          <Alert type="info" title={banXem.thong_bao} />
          <AnhDaChe anh={banXem.anh} ten="Ảnh rà soát đã che chữ" />
          <div className="cac-nut-kiem-dinh">
            <Button type="primary" loading={dangTai} onClick={() => void quet(true, banXem.ma)}>
              Ảnh không còn thông tin cá nhân, gửi {tenAI}
            </Button>
            <Button
              disabled={dangTai}
              onClick={() => {
                void boBanXemAnh(banXem.ma);
                datBanXem(undefined);
              }}
            >
              Không gửi ảnh
            </Button>
          </div>
        </>
      )}
      {duLieu?.thong_bao && <Alert type="info" title={duLieu.thong_bao} />}
      {loi && <Alert type="error" title={loi} />}
    </div>
  );
}

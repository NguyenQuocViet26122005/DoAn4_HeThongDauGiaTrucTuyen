import { App, Button, Empty, Tag } from 'antd';
import { AnhSanPham } from './dung-chung';
import { SO_ANH_TOI_DA, type useAnhCho } from '../hooks/su-dung-anh-cho';
import type { AnhSanPham as DuLieuAnh } from '../types/san-pham';
import { loiDeDoc } from '../services/api';
import { chonAnhChinh, xoaAnh } from '../services/san-pham';

export default function AnhSanPhamNguoiBan({
  sanPhamId,
  danhSach,
  coTheSua,
  dangXuLy,
  datDangXuLy,
  anhCho,
  themAnh,
  thuLai,
  lamMoi,
}: {
  // Chưa có mã khi sản phẩm chưa lưu lần nào; ảnh được giữ lại và tải lên cùng lần lưu.
  sanPhamId?: string;
  danhSach: DuLieuAnh[];
  coTheSua: boolean;
  dangXuLy: boolean;
  datDangXuLy: (giaTri: boolean) => void;
  anhCho: ReturnType<typeof useAnhCho>;
  themAnh: (cacTep: File[]) => void;
  thuLai: () => void;
  lamMoi: () => Promise<unknown>;
}) {
  const { message, modal } = App.useApp();
  const { tepCho, tienDo } = anhCho;

  async function suaAnh(thaoTac: () => Promise<unknown>) {
    datDangXuLy(true);

    try {
      await thaoTac();
      await lamMoi();
      message.success('Đã cập nhật ảnh sản phẩm');
    } catch (loi) {
      message.error(loiDeDoc(loi));
    } finally {
      datDangXuLy(false);
    }
  }

  return (
    <section className="tam-noi-dung anh-nguoi-ban">
      <div className="tieu-de-khoi-san-pham">
        <h2>02. Hình ảnh sản phẩm</h2>
        <span>
          {danhSach.length}/{SO_ANH_TOI_DA} ảnh đã lưu
        </span>
      </div>
      <p>
        Chụp toàn cảnh, các góc chi tiết và điểm trầy xước nếu có. Ảnh đại diện sẽ xuất hiện trong
        danh sách sản phẩm.
      </p>
      {danhSach.length + tepCho.length === 0 && (
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có ảnh sản phẩm" />
      )}
      <div className="luoi-anh-nguoi-ban">
        {danhSach.map((anh, viTri) => (
          <article key={anh.id}>
            <AnhSanPham src={anh.duong_dan_anh} ten={`Ảnh sản phẩm ${viTri + 1}`} />
            <div className="hanh-dong-anh">
              {anh.la_anh_chinh ? (
                <Tag color="gold">Ảnh đại diện</Tag>
              ) : (
                coTheSua && (
                  <Button
                    size="small"
                    disabled={dangXuLy}
                    onClick={() => void suaAnh(() => chonAnhChinh(sanPhamId!, anh.id))}
                  >
                    Đặt làm đại diện
                  </Button>
                )
              )}
              {coTheSua && (
                <Button
                  size="small"
                  danger
                  disabled={dangXuLy}
                  aria-label={`Bỏ ảnh ${viTri + 1}`}
                  onClick={() =>
                    modal.confirm({
                      title: 'Bỏ ảnh khỏi sản phẩm?',
                      content: 'Nếu bỏ ảnh đại diện, ảnh còn lại đầu tiên sẽ được chọn thay thế.',
                      okText: 'Bỏ ảnh',
                      cancelText: 'Giữ lại',
                      onOk: () => suaAnh(() => xoaAnh(sanPhamId!, anh.id)),
                    })
                  }
                >
                  Bỏ ảnh
                </Button>
              )}
            </div>
          </article>
        ))}
      </div>
      {coTheSua && (
        <>
          <label className="chon-tep chon-anh-san-pham">
            <strong>+ Chọn ảnh từ máy tính</strong>
            <small>JPG, PNG hoặc WebP · tối đa 5 MB/ảnh · có thể chọn nhiều ảnh</small>
            <input
              type="file"
              multiple
              aria-label="Chọn ảnh sản phẩm"
              accept="image/png,image/jpeg,image/webp"
              disabled={dangXuLy || danhSach.length + tepCho.length >= SO_ANH_TOI_DA}
              onChange={(suKien) => {
                const tep = Array.from(suKien.target.files || []);

                suKien.target.value = '';
                themAnh(tep);
              }}
            />
          </label>
          {tepCho.length > 0 && (
            <div className="tep-cho-tai">
              {tepCho.map((muc) => (
                <div key={muc.id}>
                  <img src={muc.xem} alt="" />
                  <span>
                    {muc.tep.name}
                    <small className={muc.loi ? 'loi-tep' : ''}>
                      {muc.loi || (sanPhamId ? 'Đang chờ tải lên' : 'Sẽ tải lên khi bạn lưu')}
                    </small>
                  </span>
                  <Button disabled={dangXuLy} onClick={() => anhCho.bo(muc)}>
                    Bỏ chọn
                  </Button>
                </div>
              ))}
              {sanPhamId && !dangXuLy && (
                <Button type="primary" onClick={thuLai}>
                  Tải lại {tepCho.length} ảnh chưa xong
                </Button>
              )}
            </div>
          )}
          <div role="status" aria-live="polite">
            {tienDo}
          </div>
        </>
      )}
    </section>
  );
}

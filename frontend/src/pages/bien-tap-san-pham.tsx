import { useEffect, useState } from 'react';
import { Alert, App, Button, Form, Input, Result, Select } from 'antd';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ChoDuLieu, TieuDe, TrangThai } from '../components/dung-chung';
import QuyenNguoiBan from '../components/quyen-nguoi-ban';
import ThuocTinhSanPham from '../components/thuoc-tinh-san-pham';
import AnhSanPhamNguoiBan from '../components/anh-san-pham-nguoi-ban';
import DangBanTuAnh from '../components/dang-ban-tu-anh';
import KiemDuyetNoiDung from '../components/kiem-duyet-tin';
import { guiPhanHoiGoiY, raSoatTin, type PhanHoiGoiY } from '../services/ho-tro-dang-ban';
import { useAnhCho, type TepCho } from '../hooks/su-dung-anh-cho';
import { useDuLieu } from '../hooks/su-dung-du-lieu';
import { usePhienDangNhap } from '../store/phien-dang-nhap';
import { boNho, loiDeDoc } from '../services/api';
import { capNhatSanPham, guiDuyetSanPham, luuSanPham } from '../services/san-pham';
import type { DanhMuc, SanPham } from '../types/du-lieu';
import type { BieuMauSanPham, ThuocTinhDanhMuc } from '../types/san-pham';
import { nhan } from '../utils/dinh-dang';

// Sản phẩm đã gửi đi: chỉ ra đúng một việc người bán cần làm tiếp, không để tự đi tìm.
function BuocTiepTheo({ sanPham }: { sanPham: SanPham }) {
  const hoSo = sanPham.kiem_dinh_moi_nhat;
  const canGuiHang =
    hoSo?.trang_thai === 'CHO_GUI_TRUNG_TAM' && sanPham.trang_thai_duyet === 'CHO_XU_LY';

  return (
    <>
      <span className="nhan-nho">BƯỚC TIẾP THEO</span>
      <h2>
        {sanPham.co_the_tao_phien
          ? 'Sẵn sàng đấu giá'
          : canGuiHang
            ? 'Gửi hàng đến trung tâm'
            : 'Theo dõi sản phẩm'}
      </h2>
      {sanPham.co_the_tao_phien ? (
        <>
          <p>Sản phẩm đã được duyệt. Đặt giá khởi điểm và lịch để mở phiên.</p>
          <Link className="nut-vang" to={`/nguoi-ban/phien/moi?san_pham_id=${sanPham.id}`}>
            Tạo phiên đấu giá
          </Link>
        </>
      ) : canGuiHang ? (
        <>
          <p>Gửi đúng món hàng rồi khai báo đơn vị vận chuyển và mã vận đơn.</p>
          <Link className="nut-vang" to={`/nguoi-ban/kiem-dinh/${hoSo.id}`}>
            Khai báo gửi hàng
          </Link>
        </>
      ) : (
        <p>{sanPham.ly_do_khong_tao_phien}</p>
      )}
      {hoSo && !canGuiHang && (
        <p>
          <Link className="link-vang" to={`/nguoi-ban/kiem-dinh/${hoSo.id}`}>
            Hồ sơ kiểm định: {nhan(hoSo.trang_thai)} ↗
          </Link>
        </p>
      )}
      {sanPham.phien_lien_quan_id && (
        <p>
          <Link className="link-vang" to={`/nguoi-ban/phien/${sanPham.phien_lien_quan_id}`}>
            Mở phiên #{sanPham.phien_lien_quan_id} ↗
          </Link>
        </p>
      )}
      {sanPham.don_hang_lien_quan_id && (
        <p>
          <Link className="link-vang" to={`/nguoi-ban/don-hang/${sanPham.don_hang_lien_quan_id}`}>
            Mở đơn #{sanPham.don_hang_lien_quan_id} ↗
          </Link>
        </p>
      )}
    </>
  );
}

function BieuMauBienTap({
  sanPham,
  lamMoi,
}: {
  sanPham?: SanPham;
  lamMoi: () => Promise<unknown>;
}) {
  const { message, modal } = App.useApp();
  const diDen = useNavigate();
  const [bieuMau] = Form.useForm<BieuMauSanPham>();
  const [dangXuLy, datDangXuLy] = useState(false);
  const [chuaLuu, datChuaLuu] = useState(false);
  const anhCho = useAnhCho();
  const [loi, datLoi] = useState('');
  // Gợi ý AI đã điền vào form nhưng chưa lưu; gửi phản hồi sau khi lưu thành công.
  const [goiYChoLuu, datGoiYChoLuu] = useState<
    (PhanHoiGoiY & { giaTri: Partial<BieuMauSanPham> })[]
  >([]);
  const danhMuc = useDuLieu<DanhMuc[]>('/categories');
  const danhMucId = Form.useWatch('danh_muc_id', bieuMau) || sanPham?.danh_muc_id;
  const thuocTinh = useDuLieu<ThuocTinhDanhMuc[]>(
    `/categories/${danhMucId}/attributes`,
    undefined,
    !!danhMucId,
  );
  const coTheSua = !sanPham || sanPham.co_the_sua === true;
  const canLuu = chuaLuu || anhCho.tepCho.length > 0 || dangXuLy;
  const coAnh = (sanPham?.hinh_anh.length ?? 0) + anhCho.tepCho.length > 0;
  const giaTriThuocTinh = Form.useWatch('gia_tri', bieuMau);
  const batBuocKiemDinh =
    sanPham?.bat_buoc_kiem_dinh ||
    danhMuc.data?.find((muc) => String(muc.id) === String(danhMucId))?.yeu_cau_kiem_dinh;
  // Xét theo giá trị đang nhập, vì gửi duyệt tự lưu trước.
  const thieuThuocTinh = thuocTinh.data?.filter(
    (muc) => muc.bat_buoc && !String(giaTriThuocTinh?.[muc.id] ?? '').trim(),
  );

  useEffect(() => {
    if (!canLuu) {
      return;
    }

    const canhBao = (suKien: BeforeUnloadEvent) => suKien.preventDefault();

    window.addEventListener('beforeunload', canhBao);

    return () => window.removeEventListener('beforeunload', canhBao);
  }, [canLuu]);

  // Trang của sản phẩm mới mở sau khi lưu, nên lỗi ảnh phải hiện bằng thông báo nổi.
  function baoAnhLoi(tenAnh: string[]) {
    if (tenAnh.length) {
      message.warning(`Chưa tải được ảnh: ${tenAnh.join(', ')}. Vui lòng chọn lại.`, 8);
    }
  }

  async function taiAnh(danhSach: TepCho[]) {
    if (!sanPham || !danhSach.length) {
      return;
    }
    datDangXuLy(true);
    try {
      baoAnhLoi(await anhCho.taiLen(sanPham.id, danhSach));
      await lamMoi();
    } finally {
      datDangXuLy(false);
    }
  }

  // Sản phẩm đã lưu thì tải ảnh ngay; sản phẩm mới thì ảnh đi cùng lần lưu đầu tiên.
  function themAnh(cacTep: File[]) {
    void taiAnh(anhCho.chon(cacTep, sanPham?.hinh_anh.length ?? 0));
  }

  async function luuKemAnh(duLieu: BieuMauSanPham) {
    const ketQua = await luuSanPham(sanPham?.id, duLieu, thuocTinh.data || []);

    capNhatSanPham(ketQua);
    datChuaLuu(false);
    guiPhanHoiSauKhiLuu(ketQua.id, duLieu);

    return ketQua.id;
  }

  async function taiAnhCho(id: string) {
    if (!anhCho.tepCho.length) {
      return true;
    }

    const chuaDuoc = await anhCho.taiLen(id, anhCho.tepCho);

    await boNho.invalidateQueries({ queryKey: [`/products/${id}`] });
    baoAnhLoi(chuaDuoc);

    return !chuaDuoc.length;
  }

  // Sản phẩm mới đã có mã thì giữ khóa nút cho tới khi chuyển trang,
  // để bấm nhanh lần nữa không tạo thêm một sản phẩm trùng.
  function ketThucLuu(id?: string) {
    if (!sanPham && id) {
      diDen(`/nguoi-ban/san-pham/${id}`, { replace: true });
    } else {
      datDangXuLy(false);
    }
  }

  async function luu(duLieu: BieuMauSanPham) {
    let id: string | undefined;

    datDangXuLy(true);
    datLoi('');

    try {
      id = await luuKemAnh(duLieu);
      if (await taiAnhCho(id)) {
        message.success('Đã lưu bản nháp');
      }
    } catch (loi) {
      datLoi(loiDeDoc(loi));
    } finally {
      ketThucLuu(id);
    }
  }

  function guiPhanHoiSauKhiLuu(sanPhamId: string, daLuu: BieuMauSanPham) {
    const chuoi = (v: unknown) => String(v ?? '').trim();

    for (const goiY of goiYChoLuu) {
      const cacTruong = goiY.truong.map((truong) => {
        const [ten, thuocTinhId] = truong.split(':');
        const truocKhiLuu =
          ten === 'thuoc_tinh'
            ? goiY.giaTri.gia_tri?.[thuocTinhId]
            : goiY.giaTri[ten as keyof BieuMauSanPham];
        const sauKhiLuu =
          ten === 'thuoc_tinh' ? daLuu.gia_tri?.[thuocTinhId] : daLuu[ten as keyof BieuMauSanPham];

        return { truong, sua_lai: chuoi(truocKhiLuu) !== chuoi(sauKhiLuu) };
      });

      if (cacTruong.length) {
        void guiPhanHoiGoiY(sanPhamId, goiY.ma_goi_y, cacTruong).catch(() => undefined);
      }
    }
    datGoiYChoLuu([]);
  }

  // Một nút: lưu thay đổi, tải ảnh còn chờ, rà soát rồi mới hỏi xác nhận gửi.
  async function guiDuyet() {
    let duLieu: BieuMauSanPham;

    try {
      duLieu = await bieuMau.validateFields();
    } catch (loiNhap) {
      const truong = (loiNhap as { errorFields?: { name: (string | number)[] }[] }).errorFields;

      if (truong?.length) {
        bieuMau.scrollToField(truong[0].name, { block: 'center' });
      }

      return;
    }

    let id = sanPham?.id;

    datDangXuLy(true);
    datLoi('');

    try {
      if (!id || chuaLuu) {
        id = await luuKemAnh(duLieu);
      }
      if (!(await taiAnhCho(id))) {
        return;
      }

      const raSoat = await raSoatTin(id);

      const tiepTuc = await new Promise<boolean>((resolve) =>
        modal.confirm({
          title: raSoat.canh_bao.length
            ? 'Tin đăng có cảnh báo cần kiểm tra'
            : 'Gửi sản phẩm để xét duyệt?',
          content: (
            <>
              <p>
                Thông tin và ảnh đã lưu sẽ được gửi đến Admin. Bạn không thể chỉnh sửa trong thời
                gian chờ duyệt.
              </p>
              <ul>
                {raSoat.canh_bao.map((c) => (
                  <li key={c.ma}>{c.noi_dung}</li>
                ))}
              </ul>
            </>
          ),
          okText: raSoat.canh_bao.length ? 'Vẫn gửi để Admin xét' : 'Gửi duyệt',
          cancelText: 'Quay lại chỉnh sửa',
          onOk: () => resolve(true),
          onCancel: () => resolve(false),
        }),
      );

      if (!tiepTuc) {
        message.info('Đã lưu bản nháp, chưa gửi duyệt');

        return;
      }

      const ketQua = await guiDuyetSanPham(id);

      capNhatSanPham(ketQua);
      message.success('Đã gửi sản phẩm đến quản trị viên');
    } catch (loi) {
      datLoi(loiDeDoc(loi));
      if (!sanPham && id) {
        message.error(`Đã lưu bản nháp nhưng chưa gửi duyệt: ${loiDeDoc(loi)}`, 8);
      }
    } finally {
      ketThucLuu(id);
    }
  }

  function quayLai() {
    if (canLuu) {
      modal.confirm({
        title: 'Rời trang khi còn nội dung chưa lưu?',
        content: 'Các trường chưa lưu và ảnh đang chờ sẽ không được giữ lại.',
        okText: 'Rời trang',
        cancelText: 'Tiếp tục chỉnh sửa',
        onOk: () => diDen('/nguoi-ban/san-pham'),
      });

      return;
    }
    diDen('/nguoi-ban/san-pham');
  }

  return (
    <div className="bien-tap-san-pham">
      <Button type="text" className="quay-lai-san-pham" disabled={dangXuLy} onClick={quayLai}>
        ← Sản phẩm của tôi
      </Button>
      <TieuDe
        nhanNho={sanPham ? `SẢN PHẨM #${sanPham.id}` : 'BẮT ĐẦU ĐĂNG BÁN'}
        ten={sanPham ? 'Chi tiết sản phẩm' : 'Thêm sản phẩm'}
        moTa="Mô tả trung thực để người mua hiểu rõ món đồ của bạn."
      >
        {sanPham && <TrangThai giaTri={sanPham.trang_thai_duyet} />}
      </TieuDe>
      {sanPham?.ly_do_tu_choi && (
        <Alert type="warning" showIcon title="Lý do từ chối" description={sanPham.ly_do_tu_choi} />
      )}
      {!coTheSua && (
        <Alert
          type="info"
          showIcon
          title="Sản phẩm đang ở chế độ xem"
          description={sanPham?.ly_do_khong_the_sua}
        />
      )}
      {loi && <Alert type="error" showIcon title={loi} />}
      <div className="cot-bien-tap-san-pham">
        <div className="cac-buoc-san-pham">
          <section className="tam-noi-dung">
            <h2>01. Thông tin sản phẩm</h2>
            <Form<BieuMauSanPham>
              form={bieuMau}
              layout="vertical"
              disabled={!coTheSua || dangXuLy}
              initialValues={
                sanPham
                  ? {
                      ...sanPham,
                      danh_muc_id: String(sanPham.danh_muc_id),
                      gia_tri: Object.fromEntries(
                        sanPham.thuoc_tinh.map((t) => [
                          String(t.thuoc_tinh_id),
                          t.kieu_nhap === 'DUNG_SAI'
                            ? String(['1', 'true'].includes(t.gia_tri))
                            : t.gia_tri,
                        ]),
                      ),
                    }
                  : { tinh_trang_san_pham: 'DA_QUA_SU_DUNG_TOT' }
              }
              onValuesChange={(thayDoi) => {
                datChuaLuu(true);
                if ('danh_muc_id' in thayDoi) {
                  bieuMau.setFieldValue('gia_tri', {});
                }
              }}
              onFinish={luu}
              scrollToFirstError
            >
              {coTheSua && (
                <DangBanTuAnh
                  disabled={dangXuLy}
                  apDung={(d, phanHoi, anhGoc) => {
                    if (anhGoc?.length) {
                      themAnh(anhGoc);
                    }
                    if (
                      d.danh_muc_id &&
                      String(d.danh_muc_id) !== String(bieuMau.getFieldValue('danh_muc_id'))
                    ) {
                      bieuMau.setFieldValue('gia_tri', {});
                    }
                    bieuMau.setFieldsValue(d);
                    datChuaLuu(true);
                    if (phanHoi?.truong.length) {
                      datGoiYChoLuu((cu) => [...cu, { ...phanHoi, giaTri: d }]);
                    }
                  }}
                />
              )}
              <Form.Item
                name="tieu_de"
                label="Tên sản phẩm"
                rules={[
                  {
                    required: true,
                    whitespace: true,
                    message: 'Vui lòng nhập tên sản phẩm',
                  },
                  { max: 200, message: 'Tối đa 200 ký tự' },
                ]}
              >
                <Input
                  maxLength={200}
                  showCount
                  placeholder="Ví dụ: Đồng hồ Seiko Presage, mặt xanh"
                />
              </Form.Item>
              <div className="luoi-truong-san-pham">
                <Form.Item
                  name="danh_muc_id"
                  label="Danh mục"
                  rules={[{ required: true, message: 'Vui lòng chọn danh mục' }]}
                >
                  <Select
                    placeholder="Chọn danh mục"
                    loading={danhMuc.isPending}
                    showSearch
                    optionFilterProp="label"
                    options={danhMuc.data?.map((muc) => ({
                      value: String(muc.id),
                      label: muc.ten,
                    }))}
                  />
                </Form.Item>
                <Form.Item
                  name="tinh_trang_san_pham"
                  label="Tình trạng"
                  rules={[{ required: true, message: 'Vui lòng chọn tình trạng' }]}
                >
                  <Select
                    options={[
                      'MOI',
                      'NHU_MOI',
                      'DA_QUA_SU_DUNG_TOT',
                      'DA_QUA_SU_DUNG',
                      'LAY_LINH_KIEN',
                    ].map((value) => ({ value, label: nhan(value) }))}
                  />
                </Form.Item>
              </div>
              {danhMuc.isError && (
                <Alert
                  type="error"
                  title="Chưa tải được danh mục"
                  action={<Button onClick={() => void danhMuc.refetch()}>Thử lại</Button>}
                />
              )}
              <Form.Item
                name="thuong_hieu"
                label="Thương hiệu"
                rules={[{ max: 100, message: 'Tối đa 100 ký tự' }]}
              >
                <Input maxLength={100} placeholder="Nếu có" />
              </Form.Item>
              <Form.Item
                name="mo_ta"
                label="Mô tả chi tiết"
                rules={[
                  {
                    required: true,
                    whitespace: true,
                    message: 'Vui lòng mô tả sản phẩm',
                  },
                  { max: 20000, message: 'Tối đa 20.000 ký tự' },
                ]}
                extra="Nêu nguồn gốc, thời gian sử dụng, phụ kiện đi kèm và khuyết điểm. Không đưa thông tin liên hệ hoặc giấy tờ cá nhân vào ảnh/mô tả công khai."
              >
                <Input.TextArea
                  rows={7}
                  maxLength={20000}
                  showCount
                  placeholder="Kể rõ tình trạng và những điểm đặc biệt của sản phẩm…"
                />
              </Form.Item>
              <h3>Thuộc tính theo danh mục</h3>
              {danhMucId ? (
                <ChoDuLieu truyVan={thuocTinh}>
                  {thuocTinh.data?.length ? (
                    <ThuocTinhSanPham key={String(danhMucId)} danhSach={thuocTinh.data} />
                  ) : (
                    <p>Danh mục này chưa yêu cầu thêm thuộc tính.</p>
                  )}
                </ChoDuLieu>
              ) : (
                <p>Chọn danh mục để xem các thông tin cần bổ sung.</p>
              )}
              {coTheSua && (
                <div className="nut-luu-san-pham">
                  <Button
                    type="primary"
                    htmlType="submit"
                    loading={dangXuLy}
                    disabled={
                      !danhMucId || thuocTinh.isPending || thuocTinh.isError || danhMuc.isError
                    }
                  >
                    Lưu bản nháp
                  </Button>
                  <span role="status">
                    {chuaLuu
                      ? 'Có thay đổi chưa lưu'
                      : sanPham
                        ? 'Thông tin đã lưu'
                        : 'Có thể lưu trước, gửi duyệt sau'}
                  </span>
                </div>
              )}
            </Form>
          </section>
          <AnhSanPhamNguoiBan
            sanPhamId={sanPham?.id}
            danhSach={sanPham?.hinh_anh ?? []}
            coTheSua={coTheSua}
            dangXuLy={dangXuLy}
            datDangXuLy={datDangXuLy}
            anhCho={anhCho}
            themAnh={themAnh}
            thuLai={() => void taiAnh(anhCho.tepCho)}
            lamMoi={lamMoi}
          />
        </div>
        <aside className="kiem-tra-gui-duyet tam-noi-dung">
          {sanPham && !coTheSua ? (
            <BuocTiepTheo sanPham={sanPham} />
          ) : (
            <>
              <span className="nhan-nho">TRƯỚC KHI ĐĂNG BÁN</span>
              <h2>Sẵn sàng gửi duyệt?</h2>
            </>
          )}
          {sanPham && (
            <KiemDuyetNoiDung
              key={sanPham.id}
              id={sanPham.id}
              coBan={sanPham.kiem_duyet_noi_dung}
            />
          )}
          {coTheSua && (
            <ul>
              <li>Điền đầy đủ tên, mô tả và tình trạng.</li>
              <li>Thêm ít nhất một ảnh thật, tối đa 12 ảnh.</li>
              <li>Điền các thuộc tính bắt buộc của danh mục.</li>
            </ul>
          )}
          {coTheSua && <p>Sản phẩm chỉ được tạo phiên đấu giá sau khi quản trị viên duyệt.</p>}
          {coTheSua && !!batBuocKiemDinh && (
            <Alert
              type="info"
              showIcon
              title="Sản phẩm cần kiểm định"
              description="Quản trị viên sẽ kiểm tra hồ sơ và hướng dẫn gửi hàng về trung tâm. Ảnh sản phẩm không thay thế kết quả kiểm định."
            />
          )}
          {coTheSua && (
            <>
              {!!thieuThuocTinh?.length && (
                <p className="nhac-gui-duyet">
                  Còn thiếu: {thieuThuocTinh.map((t) => t.ten_thuoc_tinh).join(', ')}.
                </p>
              )}
              <Button
                block
                type="primary"
                size="large"
                loading={dangXuLy}
                disabled={
                  !danhMucId ||
                  !coAnh ||
                  thuocTinh.isPending ||
                  thuocTinh.isError ||
                  !!thieuThuocTinh?.length
                }
                onClick={() => void guiDuyet()}
              >
                {canLuu || !sanPham ? 'Lưu và gửi duyệt' : 'Gửi duyệt sản phẩm'}
              </Button>
              {!coAnh && (
                <small className="nhac-gui-duyet">Thêm ít nhất một ảnh để gửi duyệt.</small>
              )}
            </>
          )}
          <Link to="/huong-dan#nguoi-ban">Xem hướng dẫn bán hàng ↗</Link>
        </aside>
      </div>
    </div>
  );
}

function SanPhamDaLuu({ id }: { id: string }) {
  const truyVan = useDuLieu<SanPham>(`/products/${id}`);
  const nguoiDung = usePhienDangNhap((s) => s.nguoiDung);

  async function lamMoi() {
    await boNho.invalidateQueries({ queryKey: ['/products/mine'] });

    return truyVan.refetch();
  }

  return (
    <ChoDuLieu truyVan={{ ...truyVan, isError: truyVan.isError && !truyVan.data }}>
      {truyVan.isError && truyVan.data && (
        <Alert
          type="warning"
          title="Chưa cập nhật được dữ liệu mới nhất"
          action={<Button onClick={() => void truyVan.refetch()}>Thử lại</Button>}
        />
      )}
      {truyVan.data &&
        (String(truyVan.data.nguoi_ban_id) === String(nguoiDung?.id) ? (
          <BieuMauBienTap key={id} sanPham={truyVan.data} lamMoi={lamMoi} />
        ) : (
          <Result status="403" title="Sản phẩm không thuộc tài khoản của bạn" />
        ))}
    </ChoDuLieu>
  );
}

export default function BienTapSanPham() {
  const { id } = useParams();

  return (
    <QuyenNguoiBan>
      {id ? (
        <SanPhamDaLuu key={id} id={id} />
      ) : (
        <BieuMauBienTap key="moi" lamMoi={async () => {}} />
      )}
    </QuyenNguoiBan>
  );
}

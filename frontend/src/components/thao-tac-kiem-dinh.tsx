import { useState } from 'react';
import type { ReactNode } from 'react';
import { Alert, App, Button, Form, Input, InputNumber, Modal, Select } from 'antd';
import dayjs from 'dayjs';
import ChonTepKiemDinh from './chon-tep-kiem-dinh';
import { ganTepHoSo, lamMoiDuyetVaKiemDinh, xuLyHoSo } from '../services/kiem-dinh';
import { loiDeDoc, taiTep } from '../services/api';
import type { BanGhi } from '../types/du-lieu';
import type { HoSoKiemDinh } from '../types/kiem-dinh';
import { mocThoiGian, nhan } from '../utils/dinh-dang';

const batBuoc = [
  {
    required: true,
    whitespace: true,
    message: 'Vui lòng nhập thông tin này',
  },
];
const tenThaoTac: Record<string, string> = {
  shipping: 'Khai báo gửi hàng',
  received: 'Ghi nhận tiếp nhận',
  start: 'Bắt đầu kiểm định',
  result: 'Ghi kết quả kiểm định',
  return: 'Ghi nhận trả người bán',
};

// Loại tệp gửi kèm ngay trong biểu mẫu của từng bước.
const tepTheoBuoc: Record<string, string> = {
  received: 'BIEN_BAN_TIEP_NHAN',
  result: 'BAO_CAO_KIEM_DINH',
};

function TruongKiemDinh({
  thaoTac,
  hoSo,
  oTep,
}: {
  thaoTac: string;
  hoSo: HoSoKiemDinh;
  oTep: ReactNode;
}) {
  if (thaoTac === 'shipping') {
    return (
      <>
        <Alert
          type="info"
          title="Gửi hàng đến"
          description={
            hoSo.dia_chi_trung_tam ||
            'Admin chưa cấu hình địa chỉ trung tâm. Vui lòng liên hệ Admin trước khi gửi hàng.'
          }
        />
        <Form.Item name="don_vi_van_chuyen" label="Đơn vị vận chuyển" rules={batBuoc}>
          <Input maxLength={100} />
        </Form.Item>
        <Form.Item name="ma_van_don" label="Mã vận đơn đến trung tâm" rules={batBuoc}>
          <Input maxLength={100} />
        </Form.Item>
      </>
    );
  }
  if (thaoTac === 'received') {
    return (
      <>
        <Form.Item name="tinh_trang_khi_nhan" label="Tình trạng khi nhận" rules={batBuoc}>
          <Input.TextArea rows={3} maxLength={5000} showCount />
        </Form.Item>
        <div className="luoi-truong-san-pham">
          <Form.Item
            name="serial_khi_nhan"
            label="Serial / mã nhận dạng"
            extra="Nhập serial in trên hàng nếu có. Để trống, hệ thống tự cấp mã tem niêm phong để đối chiếu khi bàn giao hoặc nhận hàng hoàn."
          >
            <Input maxLength={150} placeholder="Để trống để tự cấp mã tem" />
          </Form.Item>
          <Form.Item
            name="so_kien"
            label="Số kiện"
            initialValue={1}
            rules={[
              {
                required: true,
                type: 'number',
                min: 1,
                max: 1000,
                message: 'Số kiện từ 1 đến 1.000',
              },
            ]}
          >
            <InputNumber min={1} max={1000} precision={0} />
          </Form.Item>
        </div>
        <Form.Item name="ghi_chu" label="Ghi chú tiếp nhận">
          <Input.TextArea rows={2} maxLength={5000} />
        </Form.Item>
        {oTep}
      </>
    );
  }
  if (thaoTac === 'result') {
    return (
      <>
        <Alert
          type="warning"
          showIcon
          title="Kết quả phải khớp báo cáo đính kèm"
          description="Ghi đạt sẽ chuyển hàng sang lưu giữ tại trung tâm. Sản phẩm vẫn cần Admin duyệt nội dung; thay kết quả có thể đưa sản phẩm về chờ duyệt."
        />
        {oTep}
        <Form.Item name="ket_qua" label="Kết quả" rules={batBuoc}>
          <Select
            options={['DAT', 'KHONG_DAT', 'CAN_BO_SUNG'].map((value) => ({
              value,
              label: nhan(value),
            }))}
          />
        </Form.Item>
        <div className="luoi-truong-san-pham">
          <Form.Item name="ten_chuyen_gia" label="Tên chuyên gia" rules={batBuoc}>
            <Input maxLength={150} />
          </Form.Item>
          <Form.Item name="don_vi_kiem_dinh" label="Đơn vị kiểm định" rules={batBuoc}>
            <Input maxLength={200} />
          </Form.Item>
        </div>
        <Form.Item
          name="ngay_kiem_dinh"
          label="Ngày, giờ kiểm định"
          rules={batBuoc}
          extra="Chọn từ thời điểm tiếp nhận đến hiện tại."
        >
          <Input
            type="datetime-local"
            step={1}
            min={
              hoSo.ngay_nhan_trung_tam
                ? dayjs(mocThoiGian(hoSo.ngay_nhan_trung_tam)).format('YYYY-MM-DDTHH:mm:ss')
                : undefined
            }
          />
        </Form.Item>
        <Form.Item name="ma_chung_nhan" label="Mã chứng nhận (nếu có)">
          <Input maxLength={150} />
        </Form.Item>
        <Form.Item name="nhan_xet" label="Nhận xét của chuyên gia" rules={batBuoc}>
          <Input.TextArea rows={4} maxLength={10000} showCount />
        </Form.Item>
      </>
    );
  }

  return (
    <Form.Item name="ly_do" label="Lý do trả hàng" rules={batBuoc}>
      <Input.TextArea rows={4} maxLength={1000} showCount />
    </Form.Item>
  );
}

export default function ThaoTacKiemDinh({
  hoSo,
  quanTri,
  dangBan,
  datDangBan,
}: {
  hoSo: HoSoKiemDinh;
  quanTri: boolean;
  dangBan: boolean;
  datDangBan: (giaTri: boolean) => void;
}) {
  const { message } = App.useApp();
  const [bieuMau] = Form.useForm<BanGhi>();
  const [thaoTac, datThaoTac] = useState('');
  const [loi, datLoi] = useState('');
  const [tep, datTep] = useState<File>();
  // Giữ đường dẫn đã tải để lần thử lại không tải trùng tệp.
  const [duongDanTep, datDuongDanTep] = useState('');
  const coBaoCao = hoSo.tep_dinh_kem.some((tep) => tep.loai_tep === 'BAO_CAO_KIEM_DINH');
  const sanPhamChoDuyet = hoSo.trang_thai_duyet_san_pham === 'CHO_XU_LY';
  const daCoKetQua = ['DANG_LUU_GIU', 'KIEM_DINH_KHONG_DAT'].includes(hoSo.trang_thai);
  const cacThaoTac: string[] = [];
  // Mỗi bước chỉ mở khi bước trước đã xong; khớp với điều kiện kiểm ở backend.
  let choBuocTruoc = '';

  if (quanTri) {
    if (hoSo.trang_thai === 'CHO_GUI_TRUNG_TAM') {
      choBuocTruoc =
        'Chờ người bán khai báo gửi hàng (đơn vị vận chuyển, mã vận đơn) rồi mới tiếp nhận.';
    }
    if (hoSo.trang_thai === 'DANG_VAN_CHUYEN_DEN_TRUNG_TAM') {
      cacThaoTac.push('received');
    }
    if (['DA_NHAN_TAI_TRUNG_TAM', 'CAN_BO_SUNG'].includes(hoSo.trang_thai)) {
      cacThaoTac.push('start');
    }
    if (['DANG_KIEM_DINH', 'DANG_LUU_GIU', 'KIEM_DINH_KHONG_DAT'].includes(hoSo.trang_thai)) {
      cacThaoTac.push('result');
    }
    if (
      ['CAN_BO_SUNG', 'KIEM_DINH_KHONG_DAT'].includes(hoSo.trang_thai) ||
      (hoSo.trang_thai === 'DANG_LUU_GIU' && hoSo.trang_thai_duyet_san_pham === 'TU_CHOI')
    ) {
      cacThaoTac.push('return');
    }
  } else if (hoSo.trang_thai === 'CHO_GUI_TRUNG_TAM') {
    if (sanPhamChoDuyet) {
      cacThaoTac.push('shipping');
    } else {
      choBuocTruoc = 'Sản phẩm cần được gửi duyệt lại trước khi gửi hàng đến trung tâm.';
    }
  }

  function mo(ten: string) {
    datLoi('');
    datTep(undefined);
    datDuongDanTep('');
    datThaoTac(ten);
  }

  async function luu(ten: string, duLieu: BanGhi = {}) {
    if (ten === 'result' && !coBaoCao && !tep) {
      datLoi('Hãy chọn báo cáo kiểm định trước khi ghi kết quả.');

      return;
    }

    datDangBan(true);
    datLoi('');

    let daTiepNhan = false;

    try {
      const url = tep ? duongDanTep || (await taiTep(tep, 'inspection')) : '';

      datDuongDanTep(url);

      // Báo cáo phải có trong hồ sơ trước khi ghi kết quả; biên bản chỉ gắn được sau khi tiếp nhận.
      if (url && ten === 'result') {
        await ganTepHoSo(hoSo.id, tepTheoBuoc.result, url);
      }

      const noiDung =
        ten === 'result'
          ? {
              ...duLieu,
              ngay_kiem_dinh: dayjs(String(duLieu.ngay_kiem_dinh)).toISOString(),
            }
          : duLieu;

      await xuLyHoSo(hoSo.id, ten, noiDung);
      daTiepNhan = ten === 'received';
      if (url && ten === 'received') {
        await ganTepHoSo(hoSo.id, tepTheoBuoc.received, url);
      }
      datThaoTac('');
      message.success('Đã cập nhật hồ sơ kiểm định');
      await lamMoiDuyetVaKiemDinh();
    } catch (loi) {
      if (daTiepNhan) {
        // Hàng đã ghi nhận xong, chỉ thiếu biên bản: không bắt tiếp nhận lại.
        datThaoTac('');
        datLoi(
          `Đã tiếp nhận hàng nhưng chưa gắn được biên bản: ${loiDeDoc(loi)} Hãy gắn lại ở phần Tệp hồ sơ.`,
        );
      } else {
        datLoi(loiDeDoc(loi));
      }
      await lamMoiDuyetVaKiemDinh();
    } finally {
      datDangBan(false);
    }
  }

  return (
    <section className="tam-noi-dung">
      <h2>Bước xử lý tiếp theo</h2>
      {!hoSo.co_the_cap_nhat ? (
        <Alert
          type="info"
          showIcon
          title="Hồ sơ chỉ xem"
          description={hoSo.ly_do_khong_the_cap_nhat || 'Bạn không có quyền cập nhật hồ sơ này.'}
        />
      ) : (
        <>
          {loi && <Alert type="error" showIcon title={loi} />}
          <div className="cac-nut-kiem-dinh">
            {cacThaoTac.map((ten) => (
              <Button
                key={ten}
                type={ten === 'return' || (ten === 'result' && daCoKetQua) ? 'default' : 'primary'}
                danger={ten === 'return'}
                disabled={dangBan}
                onClick={() => (ten === 'start' ? void luu('start') : mo(ten))}
              >
                {ten === 'result' && daCoKetQua ? 'Đính chính kết quả' : tenThaoTac[ten]}
              </Button>
            ))}
          </div>
          {choBuocTruoc && <Alert type="info" showIcon title={choBuocTruoc} />}
          {!cacThaoTac.length && !choBuocTruoc && (
            <p className="chu-mo">Theo dõi cập nhật của trung tâm trong hồ sơ này.</p>
          )}
        </>
      )}
      <Modal
        open={Boolean(thaoTac)}
        title={tenThaoTac[thaoTac]}
        footer={null}
        width={640}
        destroyOnHidden
        closable={!dangBan}
        mask={{ closable: !dangBan }}
        onCancel={() => !dangBan && datThaoTac('')}
      >
        <Form
          key={thaoTac}
          form={bieuMau}
          layout="vertical"
          disabled={dangBan}
          onFinish={(duLieu) =>
            luu(thaoTac, thaoTac === 'received' ? { ...duLieu, bat_dau_ngay: true } : duLieu)
          }
          initialValues={
            thaoTac === 'result'
              ? {
                  ket_qua: ['DAT', 'KHONG_DAT', 'CAN_BO_SUNG'].includes(hoSo.ket_qua || '')
                    ? hoSo.ket_qua
                    : undefined,
                  ten_chuyen_gia: hoSo.ten_chuyen_gia || '',
                  don_vi_kiem_dinh: hoSo.don_vi_kiem_dinh || '',
                  ngay_kiem_dinh: dayjs().format('YYYY-MM-DDTHH:mm:ss'),
                  ma_chung_nhan: hoSo.ma_chung_nhan || '',
                  nhan_xet: hoSo.nhan_xet || '',
                }
              : undefined
          }
        >
          <TruongKiemDinh
            thaoTac={thaoTac}
            hoSo={hoSo}
            oTep={
              <ChonTepKiemDinh
                tep={tep}
                nhan={thaoTac === 'result' ? 'Chọn báo cáo kiểm định' : 'Chọn biên bản tiếp nhận'}
                loiNhac={
                  thaoTac === 'result'
                    ? coBaoCao
                      ? '+ Thêm báo cáo mới (hồ sơ đã có báo cáo)'
                      : '+ Chọn báo cáo kiểm định (bắt buộc)'
                    : '+ Đính kèm biên bản hoặc ảnh tiếp nhận (nếu có)'
                }
                disabled={dangBan}
                chon={(moi) => {
                  datTep(moi);
                  datDuongDanTep('');
                  datLoi('');
                }}
              />
            }
          />
          {loi && <Alert type="error" showIcon title={loi} />}
          <div className="cac-nut-kiem-dinh nut-luu-kiem-dinh">
            <Button
              type="primary"
              danger={thaoTac === 'return'}
              htmlType="submit"
              loading={dangBan}
              disabled={!hoSo.co_the_cap_nhat}
            >
              {thaoTac === 'received' ? 'Tiếp nhận và bắt đầu kiểm định' : 'Xác nhận lưu hồ sơ'}
            </Button>
            {thaoTac === 'received' && (
              <Button
                disabled={dangBan || !hoSo.co_the_cap_nhat}
                onClick={() =>
                  void bieuMau
                    .validateFields()
                    .then((duLieu) => luu('received', duLieu))
                    .catch(() => undefined)
                }
              >
                Chỉ tiếp nhận, kiểm định sau
              </Button>
            )}
          </div>
        </Form>
      </Modal>
    </section>
  );
}

import { useId, useRef, useState, type ReactNode } from 'react';
import { Alert, Button, Form, Modal } from 'antd';
import { loiDeDoc } from '../services/api';

export default function BieuMauThaoTac<T extends object>({
  ten,
  children,
  xacNhan,
  onGui,
  banDau,
  khoa = false,
  motBuoc = false,
}: {
  ten: string;
  children: ReactNode;
  // Thao tác nhẹ, sửa lại được: gửi ngay sau khi điền, không qua màn xác nhận thứ hai.
  motBuoc?: boolean;
  xacNhan?: (duLieu: T) => ReactNode;
  onGui: (duLieu: T) => Promise<void>;
  banDau?: Partial<T>;
  khoa?: boolean;
}) {
  const [bieuMau] = Form.useForm<T>();
  const maBieuMau = useId();
  const [mo, datMo] = useState(false);
  const [duLieu, datDuLieu] = useState<T>();
  const [dangGui, datDangGui] = useState(false);
  const [loi, datLoi] = useState('');
  const dangXuLy = useRef(false);

  function dong() {
    if (dangXuLy.current) {
      return;
    }

    datMo(false);
    datDuLieu(undefined);
    datLoi('');
  }

  async function gui(giaTri = duLieu) {
    if (!giaTri || khoa || dangXuLy.current) {
      return;
    }

    dangXuLy.current = true;
    datDangGui(true);
    datLoi('');

    try {
      await onGui(giaTri);
      datMo(false);
      datDuLieu(undefined);
      bieuMau.resetFields();
    } catch (loiGui) {
      datLoi(loiDeDoc(loiGui));
    } finally {
      dangXuLy.current = false;
      datDangGui(false);
    }
  }

  return (
    <>
      <Button
        disabled={khoa}
        onClick={() => {
          datDuLieu(undefined);
          datLoi('');
          datMo(true);
        }}
      >
        {ten}
      </Button>
      <Modal
        title={ten}
        open={mo}
        onCancel={dong}
        keyboard={!dangGui}
        closable={!dangGui}
        mask={{ closable: !dangGui }}
        footer={
          <>
            <Button
              disabled={dangGui}
              onClick={() => {
                datLoi('');

                if (duLieu) {
                  datDuLieu(undefined);
                } else {
                  dong();
                }
              }}
            >
              {duLieu ? 'Quay lại' : 'Đóng'}
            </Button>
            <Button
              type="primary"
              disabled={khoa}
              loading={dangGui}
              onClick={() => (duLieu ? void gui() : bieuMau.submit())}
            >
              {duLieu ? 'Xác nhận' : motBuoc ? 'Gửi' : 'Tiếp tục'}
            </Button>
          </>
        }
      >
        <div hidden={!!duLieu}>
          <Form
            name={maBieuMau}
            form={bieuMau}
            layout="vertical"
            initialValues={banDau}
            disabled={dangGui || khoa}
            onFinish={(giaTri: T) => (motBuoc ? void gui(giaTri) : datDuLieu(giaTri))}
          >
            {children}
          </Form>
        </div>
        {duLieu && xacNhan && <div className="noi-dung-xac-nhan">{xacNhan(duLieu)}</div>}
        {loi && <Alert type="error" title={loi} />}
      </Modal>
    </>
  );
}

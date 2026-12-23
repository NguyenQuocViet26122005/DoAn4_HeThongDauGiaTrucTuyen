import { useState } from 'react';
import { Alert } from 'antd';

const cacLoaiAnhPdf = ['image/png', 'image/jpeg', 'image/webp', 'application/pdf'];

// Ô chọn một tệp ảnh/PDF của hồ sơ kiểm định; đổi key từ ngoài để xóa lựa chọn cũ.
export default function ChonTepKiemDinh({
  tep,
  chon,
  nhan,
  loiNhac = '+ Chọn ảnh hoặc PDF',
  disabled,
}: {
  tep?: File;
  chon: (tep?: File) => void;
  nhan: string;
  loiNhac?: string;
  disabled: boolean;
}) {
  const [loi, datLoi] = useState('');

  return (
    <>
      <label className="chon-tep-kiem-dinh">
        <span>{tep ? `Đã chọn: ${tep.name} · Chọn lại` : loiNhac}</span>
        <small>JPG, PNG, WebP hoặc PDF · tối đa 10 MB</small>
        <input
          aria-label={nhan}
          type="file"
          accept={cacLoaiAnhPdf.join(',')}
          disabled={disabled}
          onChange={(suKien) => {
            const moi = suKien.target.files?.[0];

            datLoi('');
            chon(undefined);
            if (!moi) {
              return;
            }
            if (moi.size > 10 * 1024 * 1024 || !cacLoaiAnhPdf.includes(moi.type)) {
              datLoi('Chỉ nhận JPG, PNG, WebP hoặc PDF, tối đa 10 MB.');
              suKien.target.value = '';

              return;
            }
            chon(moi);
          }}
        />
      </label>
      {loi && <Alert type="error" showIcon title={loi} />}
    </>
  );
}

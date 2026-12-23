import { useState } from 'react';
import { App } from 'antd';
import { loiDeDoc, taiTep } from '../services/api';
import { ganAnh } from '../services/san-pham';
import { maNgauNhien } from '../utils/ma-ngau-nhien';

export const SO_ANH_TOI_DA = 12;

export interface TepCho {
  id: string;
  tep: File;
  // Ảnh xem trước tại máy; thu hồi khi tệp rời danh sách chờ.
  xem: string;
  url?: string;
  loi?: string;
}

// Ảnh đã chọn nhưng chưa gắn vào sản phẩm: chờ lưu lần đầu, hoặc tải lỗi cần thử lại.
export function useAnhCho() {
  const { message } = App.useApp();
  const [tepCho, datTepCho] = useState<TepCho[]>([]);
  const [tienDo, datTienDo] = useState('');

  function chon(cacTep: File[], daLuu: number): TepCho[] {
    const conTrong = SO_ANH_TOI_DA - daLuu - tepCho.length;

    if (cacTep.length > conTrong) {
      message.error(`Mỗi sản phẩm tối đa ${SO_ANH_TOI_DA} ảnh. Vui lòng chọn ít ảnh hơn.`);

      return [];
    }

    const moi = cacTep
      .filter((tep) => {
        const hopLe =
          ['image/png', 'image/jpeg', 'image/webp'].includes(tep.type) &&
          tep.size > 0 &&
          tep.size <= 5 * 1024 * 1024;

        if (!hopLe) {
          message.error(`${tep.name}: cần ảnh JPG, PNG hoặc WebP không quá 5 MB.`);
        }

        return hopLe;
      })
      .map((tep) => ({
        id: maNgauNhien(),
        tep,
        xem: URL.createObjectURL(tep),
      }));

    datTepCho((cu) => [...cu, ...moi]);

    return moi;
  }

  function bo(muc: TepCho) {
    URL.revokeObjectURL(muc.xem);
    datTepCho((cu) => cu.filter((t) => t.id !== muc.id));
  }

  // Tải lần lượt để giữ đúng thứ tự ảnh; trả tên những ảnh chưa gắn được.
  async function taiLen(sanPhamId: string, danhSach: TepCho[]): Promise<string[]> {
    const chuaDuoc: string[] = [];

    for (const [viTri, muc] of danhSach.entries()) {
      datTienDo(`Đang tải ảnh ${viTri + 1}/${danhSach.length}…`);

      let url = muc.url;

      try {
        url ??= await taiTep(muc.tep, 'product');
        await ganAnh(sanPhamId, url);
        bo(muc);
      } catch (loi) {
        chuaDuoc.push(muc.tep.name);
        // Giữ URL đã tải để thử lại bước gắn ảnh mà không tạo thêm tệp.
        datTepCho((cu) =>
          cu.map((t) =>
            t.id === muc.id
              ? {
                  ...t,
                  url,
                  loi: loiDeDoc(loi),
                }
              : t,
          ),
        );
      }
    }

    datTienDo('');

    return chuaDuoc;
  }

  return {
    tepCho,
    tienDo,
    chon,
    bo,
    taiLen,
  };
}

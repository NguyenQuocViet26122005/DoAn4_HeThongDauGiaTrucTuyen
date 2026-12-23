import { Image } from 'antd';

// Người dùng phải tìm chữ còn sót trước khi đồng ý gửi, nên bấm vào ảnh sẽ mở toàn màn hình để phóng to.
export default function AnhDaChe({ anh, ten }: { anh: string[]; ten: string }) {
  return (
    <>
      <p>Bấm vào từng ảnh để phóng to và kiểm tra chữ nhỏ.</p>
      <div className="anh-da-che">
        <Image.PreviewGroup>
          {anh.map((url, i) => (
            <Image key={i} src={url} alt={`${ten} ${i + 1}`} />
          ))}
        </Image.PreviewGroup>
      </div>
    </>
  );
}

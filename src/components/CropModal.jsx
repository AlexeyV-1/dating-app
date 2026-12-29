import { useState, useEffect, useCallback } from "react";
import Cropper from "react-easy-crop";
import "./CropModal.css";

function getCroppedImg(imageSrc, crop, maxSide = 800) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxSide / Math.max(crop.width, crop.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(crop.width * scale);
      canvas.height = Math.round(crop.height * scale);
      canvas
        .getContext("2d")
        .drawImage(
          img,
          crop.x, crop.y, crop.width, crop.height,
          0, 0, canvas.width, canvas.height
        );
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error("Не удалось обрезать фото"))),
        "image/jpeg",
        0.85
      );
    };
    img.onerror = () => reject(new Error("Не удалось прочитать файл"));
    img.src = imageSrc;
  });
}

export default function CropModal({ file, onCropped, onCancel }) {
  const [imageSrc, setImageSrc] = useState(null);
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [area, setArea] = useState(null);
  const [processing, setProcessing] = useState(false);

  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setImageSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const onCropComplete = useCallback((_, croppedArea) => setArea(croppedArea), []);

  const handleDone = async () => {
    if (!area) return;
    setProcessing(true);
    try {
      const blob = await getCroppedImg(imageSrc, area);
      onCropped(blob);
    } catch (err) {
      console.error("Ошибка обрезки:", err);
      onCancel();
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="crop-overlay" onClick={processing ? undefined : onCancel}>
      <div className="crop-modal" onClick={(e) => e.stopPropagation()}>
        <h3>Выбери область фото</h3>

        <div className="crop-area">
          {imageSrc && (
            <Cropper
              image={imageSrc}
              crop={crop}
              zoom={zoom}
              aspect={3 / 4}
              onCropChange={setCrop}
              onZoomChange={setZoom}
              onCropComplete={onCropComplete}
              showGrid
            />
          )}
        </div>

        <label className="crop-zoom">
          Приближение
          <input
            type="range"
            min={1}
            max={3}
            step={0.05}
            value={zoom}
            onChange={(e) => setZoom(Number(e.target.value))}
          />
        </label>

        <div className="crop-row">
          <button className="btn btn-gradient" onClick={handleDone} disabled={processing || !area}>
            {processing ? "Обрезаю..." : "Готово"}
          </button>
          <button className="btn btn-outline" onClick={onCancel} disabled={processing}>
            Отмена
          </button>
        </div>
      </div>
    </div>
  );
}
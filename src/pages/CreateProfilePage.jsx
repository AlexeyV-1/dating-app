import { useState } from "react";
import { supabase } from "../lib/supabaseClient";
import "./CreateProfilePage.css";

const REQUEST_TIMEOUT = 4000;
const MAX_ATTEMPTS = 6;

async function withRetry(queryFn, label) {
  let lastError;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const { data, error } = await queryFn().abortSignal(
        AbortSignal.timeout(REQUEST_TIMEOUT)
      );
      if (error) throw error;
      return data;
    } catch (err) {
      if (err.code) throw err;
      lastError = err;
      console.warn(
        `${label}: попытка ${attempt} не удалась (${err.message || err.name}), повтор...`
      );
      if (attempt < MAX_ATTEMPTS) {
        await new Promise((r) => setTimeout(r, attempt * 500));
      }
    }
  }
  throw lastError;
}

async function withRetryUpload(fn, label) {
  let lastError;
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      console.warn(
        `${label}: попытка ${attempt} не удалась (${err.message || err.name}), повтор...`
      );
      if (attempt < 4) {
        await new Promise((r) => setTimeout(r, attempt * 1000));
      }
    }
  }
  throw lastError;
}

function compressImage(file, maxSide = 800, quality = 0.8) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
      const w = Math.round(img.width * scale);
      const h = Math.round(img.height * scale);
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      canvas.getContext("2d").drawImage(img, 0, 0, w, h);
      canvas.toBlob(
        (blob) => {
          URL.revokeObjectURL(url);
          if (blob) {
            resolve(new File([blob], `photo_${Date.now()}.jpg`, { type: "image/jpeg" }));
          } else {
            reject(new Error("Не удалось сжать фото"));
          }
        },
        "image/jpeg",
        quality
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Не удалось прочитать файл"));
    };
    img.src = url;
  });
}

export default function CreateProfilePage({ myId, onCreated }) {
  const [name, setName] = useState("");
  const [age, setAge] = useState("");
  const [bio, setBio] = useState("");
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  const handleFile = (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    if (f.size > 5 * 1024 * 1024) {
      setError("Файл больше 5 МБ — выбери поменьше");
      return;
    }
    setFile(f);
    setPreview(URL.createObjectURL(f));
    setError(null);
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    // App подписан на onAuthStateChange и сам переключит экран на LoginPage
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!file) {
      setError("Добавьте фото — без него анкету создать нельзя");
      return;
    }
    if (!name.trim()) {
      setError("Имя не может быть пустым");
      return;
    }

    const ageNum = Number(age);
    if (!age || Number.isNaN(ageNum) || ageNum < 18 || ageNum > 99) {
      setError("Возраст должен быть от 18 до 99");
      return;
    }

    setSaving(true);
    setError(null);

    try {
      // Фото обязательно: при неудаче загрузки анкету не создаём,
      // чтобы не было анкет без фото
      const prepared = await compressImage(file);
      const path = `${myId}/${Date.now()}.jpg`;

      await withRetryUpload(
        () =>
          supabase.storage.from("avatars").upload(path, prepared, {
            upsert: true,
          }),
        "Загрузка фото"
      );

      const photoUrl = supabase.storage
        .from("avatars")
        .getPublicUrl(path).data.publicUrl;

      const data = await withRetry(
        () =>
          supabase
            .from("dating_info")
            .insert({
              user_id: myId,
              name: name.trim(),
              age: ageNum,
              bio: bio.trim(),
              photo_url: photoUrl,
            })
            .select(),
        "Создание анкеты"
      );

      if (data && data[0]) {
        onCreated();
      } else {
        setError("Не удалось создать анкету — попробуй ещё раз");
      }
    } catch (err) {
      console.error("Ошибка создания анкеты:", err);
      setError(
        err.code
          ? err.message
          : "Проблема с соединением. Проверь интернет и попробуй ещё раз."
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="create-page">
      <div className="create-header">
        <h1 className="create-title">Создание анкеты</h1>
        <button className="admin-btn" onClick={handleLogout}>
          Выйти
        </button>
      </div>

      <form onSubmit={handleSubmit} noValidate>
        <div className="photo-block">
          <label className="photo-label">
            {preview ? (
              <img className="photo-preview" src={preview} alt="Превью фото" />
            ) : (
              <span className="photo-add">+</span>
            )}
          </label>
          <input
            type="file"
            accept="image/*"
            onChange={handleFile}
            style={{ display: "none" }}
            id="photo-input"
          />
          <div className="photo-text">
            <button
              type="button"
              className="admin-btn primary"
              onClick={() => document.getElementById("photo-input").click()}
            >
              {preview ? "Заменить фото" : "Добавить фото *"}
            </button>
            <p className="photo-hint">
              {preview
                ? "Фото добавлено ✓"
                : "Фото обязательно — так анкеты получают больше лайков"}
            </p>
          </div>
        </div>

        <div className="field">
          <label>Имя *</label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={50}
            placeholder="Как вас зовут?"
          />
        </div>

        <div className="field">
          <label>Возраст *</label>
          <input
            type="number"
            min={18}
            max={99}
            value={age}
            onChange={(e) => setAge(e.target.value)}
            placeholder="18"
          />
        </div>

        <div className="field">
          <label>О себе</label>
          <textarea
            rows={4}
            maxLength={500}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            placeholder="Расскажи о себе..."
          />
          <div className="counter">{bio.length}/500</div>
        </div>

        {error && <div className="field-error">{error}</div>}

        <button
          className="create-submit"
          type="submit"
          disabled={saving}
        >
          {saving ? "Создаю..." : "Создать анкету"}
        </button>
      </form>
    </div>
  );
}
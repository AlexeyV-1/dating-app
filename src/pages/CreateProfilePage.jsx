import { useState } from "react";
import { supabase } from "../lib/supabaseClient";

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
    if (!name.trim()) {
      setError("Имя не может быть пустым");
      return;
    }

    setSaving(true);
    setError(null);

    try {
      const insert = {
        user_id: myId,
        name: name.trim(),
        age: age ? Number(age) : null,
        bio: bio.trim(),
      };

      let photoFailed = false;
      if (file) {
        const prepared = await compressImage(file);
        const path = `${myId}/${Date.now()}.jpg`;

        try {
          const { error: uploadError } = await withRetryUpload(
            () =>
              supabase.storage.from("avatars").upload(path, prepared, {
                upsert: true,
              }),
            "Загрузка фото"
          );
          if (uploadError) throw uploadError;

          insert.photo_url = supabase.storage
            .from("avatars")
            .getPublicUrl(path).data.publicUrl;
        } catch (uploadErr) {
          console.warn("Фото не загрузилось, создаём анкету без него:", uploadErr);
          photoFailed = true;
        }
      }

      const data = await withRetry(
        () => supabase.from("dating_info").insert(insert).select(),
        "Создание анкеты"
      );

      if (data && data[0]) {
        if (photoFailed) {
          window.alert(
            "Анкета создана, но фото не загрузилось из-за сети. " +
              "Добавить его можно позже через редактирование профиля."
          );
        }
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
    <div style={{ padding: "20px", maxWidth: "500px", margin: "0 auto" }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        <h2 style={{ margin: 0 }}>Создание анкеты</h2>
        <button
          onClick={handleLogout}
          style={{
            padding: "8px 14px",
            border: "1px solid #ddd",
            borderRadius: "8px",
            background: "#fff",
            cursor: "pointer",
          }}
        >
          Выйти
        </button>
      </div>

      <form
        onSubmit={handleSubmit}
        style={{ display: "flex", flexDirection: "column", gap: "12px", marginTop: "16px" }}
      >
        <label
          style={{
            display: "flex",
            alignItems: "center",
            gap: "12px",
            cursor: "pointer",
          }}
        >
          {preview ? (
            <img
              src={preview}
              alt="Превью фото"
              style={{
                width: "80px",
                height: "80px",
                borderRadius: "12px",
                objectFit: "cover",
              }}
            />
          ) : (
            <div
              style={{
                width: "80px",
                height: "80px",
                borderRadius: "12px",
                background: "#fce4ec",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "28px",
                color: "#e91e63",
              }}
            >
              +
            </div>
          )}
          <span style={{ color: "#666" }}>
            {preview ? "Заменить фото" : "Добавить фото (необязательно)"}
          </span>
          <input
            type="file"
            accept="image/*"
            onChange={handleFile}
            style={{ display: "none" }}
          />
        </label>

        <label style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
          Имя *
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={50}
            style={{
              padding: "10px",
              border: "1px solid #ddd",
              borderRadius: "8px",
              outline: "none",
            }}
          />
        </label>

        <label style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
          Возраст
          <input
            type="number"
            min={14}
            max={99}
            value={age}
            onChange={(e) => setAge(e.target.value)}
            style={{
              padding: "10px",
              border: "1px solid #ddd",
              borderRadius: "8px",
              outline: "none",
            }}
          />
        </label>

        <label style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
          О себе
          <textarea
            rows={4}
            maxLength={500}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            placeholder="Расскажи о себе..."
            style={{
              padding: "10px",
              border: "1px solid #ddd",
              borderRadius: "8px",
              outline: "none",
              resize: "vertical",
              fontFamily: "inherit",
            }}
          />
          <span style={{ fontSize: "0.75em", color: "#999", textAlign: "right" }}>
            {bio.length}/500
          </span>
        </label>

        {error && (
          <div style={{ color: "#d32f2f", fontSize: "0.9em" }}>{error}</div>
        )}

        <button
          type="submit"
          disabled={saving}
          style={{
            padding: "12px",
            background: saving ? "#f8a5b0" : "#fd5068",
            color: "#fff",
            border: "none",
            borderRadius: "8px",
            cursor: saving ? "default" : "pointer",
          }}
        >
          {saving ? "Создаю..." : "Создать анкету"}
        </button>
      </form>
    </div>
  );
}
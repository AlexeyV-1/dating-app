import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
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

export default function ProfilePage({ myId, onDeleteProfile }) {
  const navigate = useNavigate();
  const [profile, setProfile] = useState(null);
  const [stats, setStats] = useState({
    likesReceived: 0,
    likesSent: 0,
    messagesSent: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);

  // Состояние редактирования
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ name: "", age: "", description: "" });
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);

  // Состояние смены фото
  const [newFile, setNewFile] = useState(null);
  const [newPreview, setNewPreview] = useState(null);

  // Состояние удаления
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    let cancelled = false;

    const fetchProfile = async () => {
      setLoading(true);
      setError(null);

      try {
        const profiles = await withRetry(
          () => supabase.from("dating_info").select("*").eq("user_id", myId),
          "Моя анкета"
        );

        if (cancelled) return;
        const myProfile = profiles[0] ?? null;
        setProfile(myProfile);

        const myProfileId = myProfile?.id ?? null;

        if (myProfileId) {
          const reactions = await withRetry(
            () =>
              supabase
                .from("reactions")
                .select("from_user, to_profile_id, action")
                .or(`from_user.eq.${myId},to_profile_id.eq.${myProfileId}`),
            "Реакции"
          );

          if (cancelled) return;

          setStats((s) => ({
            ...s,
            likesSent: reactions.filter(
              (r) => r.from_user === myId && r.action === "like"
            ).length,
            likesReceived: reactions.filter(
              (r) => r.to_profile_id === myProfileId && r.action === "like"
            ).length,
          }));
        }

        const myMessages = await withRetry(
          () =>
            supabase
              .from("messages")
              .select("id")
              .eq("from_user", myId),
          "Мои сообщения"
        );

        if (cancelled) return;
        setStats((s) => ({ ...s, messagesSent: myMessages?.length ?? 0 }));
      } catch (err) {
        if (cancelled) return;
        console.error("ERROR:", err);
        setError(
          err.code
            ? err.message
            : "Проблема с соединением к серверу. Проверь интернет и попробуй ещё раз."
        );
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    fetchProfile();

    return () => {
      cancelled = true;
    };
  }, [myId, reloadKey]);

  const startEditing = () => {
    setForm({
      name: profile.name ?? "",
      age: profile.age ?? "",
      description: profile.bio ?? "",
    });
    setNewFile(null);
    setNewPreview(null);
    setSaveError(null);
    setEditing(true);
  };

  const handleEditFile = (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    if (f.size > 5 * 1024 * 1024) {
      setSaveError("Файл больше 5 МБ — выбери поменьше");
      return;
    }
    setNewFile(f);
    setNewPreview(URL.createObjectURL(f));
    setSaveError(null);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) {
      setSaveError("Имя не может быть пустым");
      return;
    }

    setSaving(true);
    setSaveError(null);

    try {
      const updates = {
        name: form.name.trim(),
        age: form.age ? Number(form.age) : null,
        bio: form.description.trim(),
      };

      let photoFailed = false;
      if (newFile) {
        const prepared = await compressImage(newFile);
        const ext = "jpg";
        const path = `${myId}/${Date.now()}.${ext}`;

        try {
          const { error: uploadError } = await withRetryUpload(
            () =>
              supabase.storage.from("avatars").upload(path, prepared, {
                upsert: true,
              }),
            "Загрузка фото"
          );
          if (uploadError) throw uploadError;

          updates.photo_url = supabase.storage
            .from("avatars")
            .getPublicUrl(path).data.publicUrl;
        } catch (uploadErr) {
          console.warn("Фото не загрузилось, сохраняем анкету со старым:", uploadErr);
          photoFailed = true;
        }
      }

      const data = await withRetry(
        () =>
          supabase
            .from("dating_info")
            .update(updates)
            .eq("user_id", myId)
            .select(),
        "Сохранение анкеты"
      );

      if (data && data[0]) {
        setProfile(data[0]);
        setEditing(false);
        if (photoFailed) {
          window.alert(
            "Новое фото не загрузилось из-за сети — в анкете осталось прежнее. " +
              "Попробуй загрузить его ещё раз через редактирование."
          );
        }
      } else {
        setSaveError("Не удалось сохранить — попробуй ещё раз");
      }
    } catch (err) {
      console.error("Ошибка сохранения:", err);
      setSaveError(
        err.code
          ? err.message
          : "Проблема с соединением. Проверь интернет и попробуй ещё раз."
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteClick = () => {
    setConfirmDelete(true);
  };

  const handleDelete = async () => {
    setConfirmDelete(false);
    setDeleting(true);
    try {
      // 1. Чистим реакции, связанные с этой анкетой (входящие и исходящие)
      const myProfileId = profile?.id ?? null;
      if (myProfileId) {
        await withRetry(
          () =>
            supabase
              .from("reactions")
              .delete()
              .or(`from_user.eq.${myId},to_profile_id.eq.${myProfileId}`),
          "Удаление реакций"
        );
      }

      // 2. Удаляем саму анкету
      await withRetry(
        () => supabase.from("dating_info").delete().eq("user_id", myId),
        "Удаление анкеты"
      );

      // 3. Сообщаем App: анкеты больше нет — там откроется форма создания
      if (onDeleteProfile) onDeleteProfile();
    } catch (err) {
      console.error("Ошибка удаления:", err);
      window.alert(
        err.code
          ? `Не удалось удалить: ${err.message}`
          : "Проблема с соединением. Проверь интернет и попробуй ещё раз."
      );
    } finally {
      setDeleting(false);
    }
  };

  if (loading) return <div style={{ padding: "20px" }}>Загрузка профиля...</div>;

  if (error) {
    return (
      <div style={{ padding: "20px" }}>
        <p style={{ color: "#555" }}>{error}</p>
        <button onClick={() => setReloadKey((k) => k + 1)}>Обновить</button>
      </div>
    );
  }

  if (!profile) {
    return (
      <div style={{ padding: "20px", maxWidth: "500px", margin: "0 auto" }}>
        <h2>Мой профиль</h2>
        <p style={{ color: "#888" }}>
          У тебя пока нет анкеты. Создай её, чтобы попасть в чужие ленты!
        </p>
        <button
          onClick={() => (onDeleteProfile ? onDeleteProfile() : navigate("/create-profile"))}
          style={{
            padding: "10px 20px",
            background: "#fd5068",
            color: "#fff",
            border: "none",
            borderRadius: "8px",
            cursor: "pointer",
          }}
        >
          Создать анкету
        </button>
      </div>
    );
  }

  // ---------- Форма редактирования ----------
  if (editing) {
    return (
      <div style={{ padding: "20px", maxWidth: "500px", margin: "0 auto" }}>
        <h2 style={{ marginTop: 0 }}>Редактирование анкеты</h2>

        <form
          onSubmit={handleSave}
          style={{ display: "flex", flexDirection: "column", gap: "12px" }}
        >
          <label
            style={{
              display: "flex",
              alignItems: "center",
              gap: "12px",
              cursor: "pointer",
            }}
          >
            {newPreview ? (
              <img
                src={newPreview}
                alt="Новое фото"
                style={{
                  width: "80px",
                  height: "80px",
                  borderRadius: "12px",
                  objectFit: "cover",
                }}
              />
            ) : profile.photo_url ? (
              <img
                src={profile.photo_url}
                alt="Текущее фото"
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
              {newPreview
                ? "Заменить фото"
                : profile.photo_url
                  ? "Изменить фото"
                  : "Добавить фото"}
            </span>
            <input
              type="file"
              accept="image/*"
              onChange={handleEditFile}
              style={{ display: "none" }}
            />
          </label>

          <label style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
            Имя *
            <input
              type="text"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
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
              value={form.age}
              onChange={(e) => setForm({ ...form, age: e.target.value })}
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
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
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
              {form.description.length}/500
            </span>
          </label>

          {saveError && (
            <div style={{ color: "#d32f2f", fontSize: "0.9em" }}>{saveError}</div>
          )}

          <div style={{ display: "flex", gap: "8px" }}>
            <button
              type="submit"
              disabled={saving}
              style={{
                flex: 1,
                padding: "10px",
                background: saving ? "#f8a5b0" : "#fd5068",
                color: "#fff",
                border: "none",
                borderRadius: "8px",
                cursor: saving ? "default" : "pointer",
              }}
            >
              {saving ? "Сохраняю..." : "Сохранить"}
            </button>
            <button
              type="button"
              onClick={() => setEditing(false)}
              disabled={saving}
              style={{
                flex: 1,
                padding: "10px",
                border: "1px solid #ddd",
                borderRadius: "8px",
                background: "#fff",
                cursor: "pointer",
              }}
            >
              Отмена
            </button>
          </div>
        </form>
      </div>
    );
  }

  // ---------- Просмотр анкеты ----------
  return (
    <div style={{ padding: "20px", maxWidth: "500px", margin: "0 auto" }}>
      <h2 style={{ marginTop: 0 }}>Мой профиль</h2>

      <div
        style={{
          background: "#fff",
          borderRadius: "16px",
          boxShadow: "0 2px 8px rgba(0,0,0,0.08)",
          overflow: "hidden",
        }}
      >
        {profile.photo_url ? (
          <img
            src={profile.photo_url}
            alt="Аватар"
            style={{ width: "100%", height: "280px", objectFit: "cover" }}
          />
        ) : (
          <div
            style={{
              height: "120px",
              background: "#fce4ec",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: "48px",
              color: "#e91e63",
            }}
          >
            {profile.name?.charAt(0).toUpperCase() ?? "?"}
          </div>
        )}

        <div style={{ padding: "16px" }}>
          <div style={{ fontWeight: "bold", fontSize: "20px" }}>
            {profile.name}
            {profile.age && (
              <span style={{ color: "#888", fontWeight: "normal" }}>
                , {profile.age}
              </span>
            )}
          </div>
          {profile.bio ? (
            <div style={{ marginTop: "8px", color: "#555" }}>
              {profile.bio}
            </div>
          ) : (
            <div style={{ marginTop: "8px", color: "#aaa", fontStyle: "italic" }}>
              О себе пока ничего не написано
            </div>
          )}
        </div>
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1fr 1fr 1fr",
          gap: "10px",
          marginTop: "16px",
        }}
      >
        <StatCard label="Лайков получил" value={stats.likesReceived} />
        <StatCard label="Лайков поставил" value={stats.likesSent} />
        <StatCard label="Сообщений отправил" value={stats.messagesSent} />
      </div>

      <button
        onClick={startEditing}
        style={{
          marginTop: "16px",
          width: "100%",
          padding: "10px",
          border: "1px solid #ddd",
          borderRadius: "8px",
          background: "#fff",
          cursor: "pointer",
        }}
      >
        Редактировать анкету
      </button>

      <button
        onClick={handleDeleteClick}
        disabled={deleting}
        style={{
          marginTop: "8px",
          width: "100%",
          padding: "10px",
          border: "1px solid #f3c1c1",
          borderRadius: "8px",
          background: deleting ? "#fdecec" : "#fff",
          color: "#d32f2f",
          cursor: deleting ? "default" : "pointer",
        }}
      >
        {deleting ? "Удаляю..." : "Удалить анкету"}
      </button>

      {confirmDelete && (
        <div
          onClick={() => !deleting && setConfirmDelete(false)}
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.5)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 1000,
            padding: "20px",
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: "#fff",
              borderRadius: "16px",
              padding: "24px",
              maxWidth: "380px",
              width: "100%",
              boxShadow: "0 8px 32px rgba(0,0,0,0.2)",
            }}
          >
            <div style={{ fontSize: "36px", textAlign: "center" }}>⚠️</div>
            <h3 style={{ margin: "12px 0 8px", textAlign: "center" }}>
              Удалить анкету?
            </h3>
            <p style={{ margin: 0, color: "#666", fontSize: "0.9em", textAlign: "center" }}>
              Она исчезнет из чужих лент, а все твои лайки и реакции сотрутся.
              Действие необратимо.
            </p>
            <div style={{ display: "flex", gap: "8px", marginTop: "20px" }}>
              <button
                onClick={handleDelete}
                disabled={deleting}
                style={{
                  flex: 1,
                  padding: "10px",
                  border: "none",
                  borderRadius: "8px",
                  background: deleting ? "#f8a5b0" : "#fd5068",
                  color: "#fff",
                  cursor: deleting ? "default" : "pointer",
                }}
              >
                {deleting ? "Удаляю..." : "Удалить"}
              </button>
              <button
                onClick={() => setConfirmDelete(false)}
                disabled={deleting}
                style={{
                  flex: 1,
                  padding: "10px",
                  border: "1px solid #ddd",
                  borderRadius: "8px",
                  background: "#fff",
                  cursor: deleting ? "default" : "pointer",
                }}
              >
                Отмена
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function StatCard({ label, value }) {
  return (
    <div
      style={{
        background: "#fff",
        borderRadius: "12px",
        boxShadow: "0 1px 4px rgba(0,0,0,0.08)",
        padding: "12px",
        textAlign: "center",
      }}
    >
      <div style={{ fontSize: "22px", fontWeight: "bold", color: "#e91e63" }}>
        {value}
      </div>
      <div style={{ fontSize: "0.75em", color: "#888", marginTop: "4px" }}>
        {label}
      </div>
    </div>
  );
}

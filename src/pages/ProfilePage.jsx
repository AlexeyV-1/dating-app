import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../lib/supabaseClient";
import CropModal from "../components/CropModal";
import "./ProfilePage.css";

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

  // Галерея: [{ type: 'url', url } | { type: 'file', file, preview }]
  const [photoList, setPhotoList] = useState([]);
  const [cropFile, setCropFile] = useState(null); // файл, ожидающий обрезки

  // Какое фото показываем крупно в режиме просмотра
  const [viewIndex, setViewIndex] = useState(0);

  // Состояние удаления
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    let cancelled = false;

    const fetchProfile = async () => {
      setLoading(true);
      setError(null);
      setViewIndex(0); // после перезагрузки показываем главное фото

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
    // Существующие фото анкеты + fallback на старое одиночное photo_url
    const existing =
      profile.photos?.length
        ? profile.photos
        : profile.photo_url
          ? [profile.photo_url]
          : [];
    setPhotoList(existing.map((url) => ({ type: "url", url })));
    setSaveError(null);
    setEditing(true);
  };

  const handleEditFile = (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    if (f.size > 15 * 1024 * 1024) {
      setSaveError("Файл больше 15 МБ — выбери поменьше");
      return;
    }
    setCropFile(f); // открываем обрезку вместо немедленного выбора
    setSaveError(null);
  };

  const handleCropped = (blob) => {
    setPhotoList((list) => [
      ...list,
      { type: "file", file: blob, preview: URL.createObjectURL(blob) },
    ]);
    setCropFile(null);
  };

  const handleRemovePhoto = (index) => {
    setPhotoList((list) => {
      const item = list[index];
      if (item.type === "file") URL.revokeObjectURL(item.preview);
      return list.filter((_, i) => i !== index);
    });
  };

  const handleMakeMain = (index) => {
    setPhotoList((list) => {
      const copy = [...list];
      const [item] = copy.splice(index, 1);
      return [item, ...copy];
    });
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
      // Загружаем новые файлы, собираем итоговый список ссылок
      const urls = [];
      let photoFailed = false;
      let uploadedIndex = 0;

      for (const item of photoList) {
        if (item.type === "url") {
          urls.push(item.url);
          continue;
        }

        const path = `${myId}/${Date.now()}_${uploadedIndex++}.jpg`;
        try {
          const { error: uploadError } = await withRetryUpload(
            () =>
              supabase.storage.from("avatars").upload(path, item.file, {
                upsert: true,
              }),
            "Загрузка фото"
          );
          if (uploadError) throw uploadError;
          urls.push(supabase.storage.from("avatars").getPublicUrl(path).data.publicUrl);
        } catch (uploadErr) {
          console.warn("Фото не загрузилось:", uploadErr);
          photoFailed = true;
        }
      }

      const updates = {
        name: form.name.trim(),
        age: form.age ? Number(form.age) : null,
        bio: form.description.trim(),
        photo_url: urls[0] ?? null, // главное фото — первое
        photos: urls,
      };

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
        setViewIndex(0);
        setEditing(false);
        if (photoFailed) {
          window.alert(
            "Часть новых фото не загрузилась из-за сети — они не попали в галерею. " +
              "Попробуй добавить их ещё раз через редактирование."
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
      <div className="page">
        <p className="muted-text">{error}</p>
        <button className="btn btn-outline" onClick={() => setReloadKey((k) => k + 1)}>
          Обновить
        </button>
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="page">
        <h2 className="page-title">Мой профиль</h2>
        <p className="muted-text">
          У тебя пока нет анкеты. Создай её, чтобы попасть в чужие ленты!
        </p>
        <button
          className="btn btn-gradient btn-gap-top"
          onClick={() => (onDeleteProfile ? onDeleteProfile() : navigate("/create-profile"))}
        >
          Создать анкету
        </button>
      </div>
    );
  }

  // ---------- Форма редактирования ----------
  if (editing) {
    return (
      <div className="page">
        <h2 className="page-title" style={{ marginTop: 0 }}>Редактирование анкеты</h2>

        <form onSubmit={handleSave} className="edit-form">
          <div className="gallery-edit">
            {photoList.map((item, i) => (
              <div key={item.type === "url" ? item.url : item.preview} className="gallery-item">
                <img
                  src={item.type === "url" ? item.url : item.preview}
                  alt={i === 0 ? "Главное фото" : "Фото"}
                  className="gallery-thumb"
                />
                {i === 0 && <span className="gallery-badge">Главное</span>}
                {i !== 0 && (
                  <button
                    type="button"
                    className="gallery-btn"
                    title="Сделать главным"
                    onClick={() => handleMakeMain(i)}
                  >
                    ★
                  </button>
                )}
                <button
                  type="button"
                  className="gallery-btn gallery-btn-remove"
                  title="Удалить"
                  onClick={() => handleRemovePhoto(i)}
                >
                  ✕
                </button>
              </div>
            ))}

            {photoList.length < 6 && (
              <label className="gallery-add">
                +
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleEditFile}
                  style={{ display: "none" }}
                />
              </label>
            )}

            <span className="gallery-hint">
              Плюс — добавить фото и выбрать область. Звёздочка — сделать главным,
              крестик — удалить. Главное фото видно в ленте первым. До 6 фото.
            </span>
          </div>

          {cropFile && (
            <CropModal
              file={cropFile}
              onCropped={handleCropped}
              onCancel={() => setCropFile(null)}
            />
          )}

          <label className="field">
            Имя *
            <input
              type="text"
              className="input"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              maxLength={50}
            />
          </label>

          <label className="field">
            Возраст
            <input
              type="number"
              className="input"
              min={14}
              max={99}
              value={form.age}
              onChange={(e) => setForm({ ...form, age: e.target.value })}
            />
          </label>

          <label className="field">
            О себе
            <textarea
              rows={4}
              maxLength={500}
              className="input textarea"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Расскажи о себе..."
            />
            <span className={`char-counter${form.description.length >= 500 ? " limit" : ""}`}>
              {form.description.length}/500
            </span>
          </label>

          {saveError && <div className="field-error">{saveError}</div>}

          <div className="form-row">
            <button type="submit" className="btn btn-gradient" disabled={saving}>
              {saving ? "Сохраняю..." : "Сохранить"}
            </button>
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => setEditing(false)}
              disabled={saving}
            >
              Отмена
            </button>
          </div>
        </form>
      </div>
    );
  }

  // ---------- Просмотр анкеты ----------
  // Галерея для просмотра: photos из базы либо старое одиночное фото
  const galleryPhotos = profile.photos?.length
    ? profile.photos
    : profile.photo_url
      ? [profile.photo_url]
      : [];
  // Страховка от «висячего» индекса, если фото стало меньше
  const currentPhoto = galleryPhotos[Math.min(viewIndex, galleryPhotos.length - 1)];

  return (
    <div className="page">
      <h2 className="page-title" style={{ marginTop: 0 }}>Мой профиль</h2>

      <div className="profile-card">
        {currentPhoto ? (
          <img src={currentPhoto} alt="Фото профиля" className="profile-photo" />
        ) : (
          <div className="photo-fallback">
            {profile.name?.charAt(0).toUpperCase() ?? "?"}
          </div>
        )}

        {galleryPhotos.length > 0 && (
          <div className="profile-thumbs">
            {galleryPhotos.map((url, i) => (
              <button
                key={url}
                type="button"
                className={`profile-thumb${i === Math.min(viewIndex, galleryPhotos.length - 1) ? " active" : ""}`}
                onClick={() => setViewIndex(i)}
                title={`Фото ${i + 1}`}
              >
                <img src={url} alt={`Фото ${i + 1}`} />
              </button>
            ))}
          </div>
        )}

        <div className="profile-info">
          <div className="profile-name">
            {profile.name}
            {profile.age && <span className="profile-age">, {profile.age}</span>}
          </div>
          {profile.bio ? (
            <div className="profile-bio">{profile.bio}</div>
          ) : (
            <div className="bio-empty">О себе пока ничего не написано</div>
          )}
        </div>
      </div>

      <div className="stats-grid">
        <StatCard label="Лайков получил" value={stats.likesReceived} />
        <StatCard label="Лайков поставил" value={stats.likesSent} />
        <StatCard label="Сообщений отправил" value={stats.messagesSent} />
      </div>

      <button className="btn btn-outline btn-gap-top" onClick={startEditing}>
        Редактировать анкету
      </button>

      <button
        className="btn btn-danger btn-gap-sm"
        onClick={handleDeleteClick}
        disabled={deleting}
      >
        {deleting ? "Удаляю..." : "Удалить анкету"}
      </button>

      {confirmDelete && (
        <div className="modal-overlay" onClick={() => !deleting && setConfirmDelete(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-icon">⚠️</div>
            <h3 className="modal-title">Удалить анкету?</h3>
            <p className="modal-text">
              Она исчезнет из чужих лент, а все твои лайки и реакции сотрутся.
              Действие необратимо.
            </p>
            <div className="modal-row">
              <button className="btn btn-gradient" onClick={handleDelete} disabled={deleting}>
                {deleting ? "Удаляю..." : "Удалить"}
              </button>
              <button
                className="btn btn-outline"
                onClick={() => setConfirmDelete(false)}
                disabled={deleting}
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
    <div className="stat-card">
      <div className="stat-value">{value}</div>
      <div className="stat-label">{label}</div>
    </div>
  );
}
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "../lib/supabaseClient";
import SwipeCard from "../components/SwipeCard";

const REQUEST_TIMEOUT = 8000;
const MAX_ATTEMPTS = 3;

// Повторяем запрос при сетевых сбоях (Failed to fetch, обрыв соединения, таймаут).
// Настоящие ошибки базы (с кодом вроде PGRST..., 42501) пробрасываем сразу — их повторять бессмысленно.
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
      if (err.code) throw err; // ошибка БД — сразу наверх
      lastError = err;
      console.warn(
        `${label}: попытка ${attempt} не удалась (${err.message || err.name}), повтор...`
      );
      if (attempt < MAX_ATTEMPTS) {
        await new Promise((r) => setTimeout(r, attempt * 1000)); // 1с, 2с, 3с
      }
    }
  }
  throw lastError;
}

// Забаненные анкеты в ленту не попадают; анкеты без роли не теряем
const NOT_BANNED = "role.is.null,role.neq.banned";

export default function FeedPage({ myId }) {
  const [profiles, setProfiles] = useState([]);
  const [likedMe, setLikedMe] = useState([]); // [{ from_user, name }]
  const [currentIndex, setCurrentIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [direction, setDirection] = useState(null); // 'right' | 'left' — откуда въезжает карточка

  useEffect(() => {
    let cancelled = false;

    const fetchData = async () => {
      setLoading(true);
      setError(null);
      setCurrentIndex(0);
      setDirection(null);

      try {
        const allProfiles = await withRetry(
          () =>
            supabase
              .from("dating_info")
              .select("*")
              .or(NOT_BANNED)
              .order("created_at", { ascending: false }),
          "Лента анкет"
        );

        if (cancelled) return;

        // Моя анкета — лайки ищем на её ID, а не на мой user ID
        const myProfile = allProfiles.find((p) => p.user_id === myId);
        const myProfileId = myProfile?.id ?? null;

        // Один запрос вместо двух: свои реакции + лайки на мою анкету
        const allReactions = await withRetry(
          () =>
            supabase
              .from("reactions")
              .select("to_profile_id, from_user, action")
              .or(
                myProfileId
                  ? `from_user.eq.${myId},to_profile_id.eq.${myProfileId}`
                  : `from_user.eq.${myId}`
              ),
          "Реакции"
        );

        const myReactions = allReactions.filter((r) => r.from_user === myId);
        const seenIds = new Set(myReactions.map((r) => r.to_profile_id));
        const freshProfiles = allProfiles.filter(
          (p) => !seenIds.has(p.id) && p.user_id !== myId
        );

        // «Меня лайкнули» = like на МОЮ анкету
        if (myProfileId) {
          const peopleWhoLikedMe = allReactions.filter(
            (r) =>
              r.to_profile_id === myProfileId &&
              r.from_user !== myId &&
              r.action === "like"
          );

          // Подтягиваем имена лайкнувших из уже загруженных анкет
          const namesById = new Map(allProfiles.map((p) => [p.user_id, p.name]));
          const likedMeList = peopleWhoLikedMe.map((r) => ({
            from_user: r.from_user,
            name: namesById.get(r.from_user) ?? "Собеседник",
          }));

          if (!cancelled) setLikedMe(likedMeList);
        } else {
          console.log("Моей анкеты нет в dating_info — взаимность не проверить");
          if (!cancelled) setLikedMe([]);
        }

        if (cancelled) return;

        if (freshProfiles.length > 0) {
          setProfiles(freshProfiles);
        } else {
          setError("Анкеты закончились — ты уже оценил всё!");
        }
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

    fetchData();

    return () => {
      cancelled = true; // защита от гонок при размонтировании
    };
  }, [myId, reloadKey]);

  const handleAction = async (action) => {
    const target = profiles[currentIndex];
    if (!target) return;

    setDirection(action === "like" ? "right" : "left");
    setCurrentIndex((i) => i + 1);

    // upsert вместо insert: если реакция уже есть (второй круг ленты
    // или откат назад) — обновляем действие, а не падаем с 409.
    const { error: saveError } = await supabase
      .from("reactions")
      .upsert(
        { from_user: myId, to_profile_id: target.id, action },
        { onConflict: "from_user,to_profile_id" }
      );

    if (saveError) {
      console.error("Не удалось сохранить реакцию:", saveError.message);
    } else {
      console.log(`Сохранено: ${action} → ${target.name}`);
    }
  };

  // Откат на предыдущую анкету: возвращаем индекс и стираем последнюю реакцию,
  // чтобы выбор можно было сделать заново. Карточка въезжает слева.
  const goBack = async () => {
    if (currentIndex === 0) return;
    const prev = profiles[currentIndex - 1];

    setDirection("left");
    setCurrentIndex((i) => i - 1);

    try {
      await supabase
        .from("reactions")
        .delete()
        .match({ from_user: myId, to_profile_id: prev.id });
      console.log(`Реакция на ${prev.name} отменена`);
    } catch (err) {
      console.error("Не удалось отменить реакцию:", err.message);
    }
  };

  // Показать все анкеты заново: реакции в базе не трогаем,
  // просто перезагружаем ленту целиком. Работает и как «повторить
  // запрос» при сетевом сбое, и как «просмотреть заново» после конца ленты.
  const restartFeed = async () => {
    setLoading(true);
    setError(null);
    setCurrentIndex(0);
    setDirection(null);

    try {
      const all = await withRetry(
        () =>
          supabase
            .from("dating_info")
            .select("*")
            .or(NOT_BANNED)
            .order("created_at", { ascending: false }),
        "Лента анкет"
      );
      setProfiles(all.filter((p) => p.user_id !== myId));
    } catch (err) {
      console.error("Не удалось перезагрузить ленту:", err);
      setError("Не удалось перезагрузить анкеты. Попробуй ещё раз.");
    } finally {
      setLoading(false);
    }
  };

  if (loading) return <div style={{ padding: "20px" }}>Загрузка ленты...</div>;

  if (error) {
    return (
      <div style={{ padding: "20px", textAlign: "center" }}>
        <p style={{ color: "#555" }}>{error}</p>

        <button
          onClick={restartFeed}
          style={{
            marginTop: "12px",
            padding: "10px 24px",
            borderRadius: "24px",
            border: "1px solid #e0e0e0",
            background: "#fff",
            color: "#555",
            fontSize: "14px",
            cursor: "pointer",
            transition: "transform 0.15s ease, box-shadow 0.15s ease",
          }}
          onMouseOver={(e) => {
            e.currentTarget.style.transform = "translateY(-1px)";
            e.currentTarget.style.boxShadow = "0 4px 14px rgba(0,0,0,0.12)";
          }}
          onMouseOut={(e) => {
            e.currentTarget.style.transform = "translateY(0)";
            e.currentTarget.style.boxShadow = "none";
          }}
        >
          🔄 Посмотреть анкеты заново
        </button>
      </div>
    );
  }

  const currentProfile = profiles[currentIndex];
  if (!currentProfile) {
    return (
      <div style={{ padding: "20px", textAlign: "center" }}>
        <p>Анкеты закончились 🎉</p>

        <button
          onClick={restartFeed}
          style={{
            marginTop: "12px",
            padding: "10px 24px",
            borderRadius: "24px",
            border: "1px solid #e0e0e0",
            background: "#fff",
            color: "#555",
            fontSize: "14px",
            cursor: "pointer",
            transition: "transform 0.15s ease, box-shadow 0.15s ease",
          }}
          onMouseOver={(e) => {
            e.currentTarget.style.transform = "translateY(-1px)";
            e.currentTarget.style.boxShadow = "0 4px 14px rgba(0,0,0,0.12)";
          }}
          onMouseOut={(e) => {
            e.currentTarget.style.transform = "translateY(0)";
            e.currentTarget.style.boxShadow = "none";
          }}
        >
          🔄 Посмотреть анкеты заново
        </button>

        {likedMe.length > 0 && (
          <p style={{ color: "#e91e63" }}>
            Кстати, тебя лайкнули: {likedMe.map((l) => l.name).join(", ")}.{" "}
            <Link to="/chats">Перейти в чаты</Link>
          </p>
        )}
      </div>
    );
  }

  // Плашка взаимности: этот человек лайкнул мою анкету
  const isMutual = likedMe.some((l) => l.from_user === currentProfile.user_id);

  return (
    <div style={{ position: "relative", minHeight: "80vh" }}>
      {likedMe.length > 0 && (
        <div
          style={{
            margin: "10px auto",
            maxWidth: "400px",
            padding: "10px 14px",
            background: "#fce4ec",
            borderRadius: "10px",
            color: "#880e4f",
            textAlign: "center",
          }}
        >
          💕 Тебя лайкнули: {likedMe.map((l) => l.name).join(", ")} —{" "}
          <Link to="/chats">открыть чаты</Link>
        </div>
      )}

      {/* Счётчик анкет: текущий номер — в фирменном градиенте */}
      <div
        style={{
          textAlign: "center",
          margin: "10px 0",
          fontSize: "14px",
          color: "#666",
          userSelect: "none",
        }}
      >
        <span
          style={{
            background: "linear-gradient(45deg, #ff512f, #dd2476)",
            WebkitBackgroundClip: "text",
            WebkitTextFillColor: "transparent",
            fontWeight: "bold",
          }}
        >
          {currentIndex + 1}
        </span>{" "}
        / {profiles.length}
      </div>

      <SwipeCard
        key={currentProfile.id}
        profile={currentProfile}
        isMutual={isMutual}
        enterFrom={direction}
        onLike={() => handleAction("like")}
        onDislike={() => handleAction("dislike")}
        onBack={goBack}
        canBack={currentIndex > 0}
      />
    </div>
  );
}
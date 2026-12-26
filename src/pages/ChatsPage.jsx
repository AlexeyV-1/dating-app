import { useEffect, useState } from "react";
import { supabase } from "../lib/supabaseClient";
import ChatWindow from "../components/ChatWindow";

const REQUEST_TIMEOUT = 8000;
const MAX_ATTEMPTS = 3;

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
        await new Promise((r) => setTimeout(r, attempt * 1000));
      }
    }
  }
  throw lastError;
}

export default function ChatsPage({ myId }) {
  const [matches, setMatches] = useState([]); // [{ from_user, name }]
  const [activeChat, setActiveChat] = useState(null); // { partnerId, partnerName }
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;

    const fetchChats = async () => {
      setLoading(true);
      setError(null);

      try {
        const allProfiles = await withRetry(
          () => supabase.from("dating_info").select("*"),
          "Анкеты"
        );

        if (cancelled) return;

        const myProfile = allProfiles.find((p) => p.user_id === myId);
        const myProfileId = myProfile?.id ?? null;

        if (!myProfileId) {
          console.log("Моей анкеты нет в dating_info — список чатов пуст");
          setMatches([]);
          return;
        }

        const peopleWhoLikedMe = await withRetry(
          () =>
            supabase
              .from("reactions")
              .select("from_user")
              .eq("to_profile_id", myProfileId)
              .eq("action", "like"),
          "Кто меня лайкнул"
        );

        if (cancelled) return;

        const namesById = new Map(allProfiles.map((p) => [p.user_id, p.name]));
        const list = peopleWhoLikedMe
          .filter((r) => r.from_user !== myId)
          .map((r) => ({
            from_user: r.from_user,
            name: namesById.get(r.from_user) ?? "Собеседник",
          }));

        setMatches(list);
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

    fetchChats();

    return () => {
      cancelled = true;
    };
  }, [myId, reloadKey]);

  if (loading) return <div style={{ padding: "20px" }}>Загрузка чатов...</div>;

  if (error) {
    return (
      <div style={{ padding: "20px" }}>
        <p style={{ color: "#555" }}>{error}</p>
        <button onClick={() => setReloadKey((k) => k + 1)}>Обновить</button>
      </div>
    );
  }

  if (activeChat) {
    return (
      <ChatWindow
        myId={myId}
        partnerId={activeChat.partnerId}
        partnerName={activeChat.partnerName}
        fullPage
        onClose={() => setActiveChat(null)}
      />
    );
  }

  return (
    <div style={{ padding: "20px", maxWidth: "500px", margin: "0 auto" }}>
      <h2 style={{ marginTop: 0 }}>Чаты</h2>

      {matches.length === 0 ? (
        <div style={{ color: "#888", padding: "20px 0" }}>
          Пока никого 💔
          <br />
          Когда кто-то лайкнет твою анкету, он появится здесь.
        </div>
      ) : (
        matches.map((m) => (
          <div
            key={m.from_user}
            onClick={() => setActiveChat({ partnerId: m.from_user, partnerName: m.name })}
            style={{
              display: "flex",
              alignItems: "center",
              gap: "12px",
              padding: "14px",
              marginBottom: "8px",
              background: "#fff",
              borderRadius: "12px",
              boxShadow: "0 1px 4px rgba(0,0,0,0.08)",
              cursor: "pointer",
            }}
          >
            <div
              style={{
                width: "44px",
                height: "44px",
                borderRadius: "50%",
                background: "#fce4ec",
                color: "#e91e63",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontWeight: "bold",
                fontSize: "18px",
                flexShrink: 0,
              }}
            >
              {m.name.charAt(0).toUpperCase()}
            </div>
            <div>
              <div style={{ fontWeight: "bold" }}>{m.name}</div>
              <div style={{ fontSize: "0.85em", color: "#999" }}>
                Лайкнул(а) твою анкету
              </div>
            </div>
          </div>
        ))
      )}
    </div>
  );
}
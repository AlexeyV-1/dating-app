import { useEffect, useState } from "react";
import { supabase } from "../lib/supabaseClient";
import SwipeCard from "../components/SwipeCard";

export default function FeedPage() {
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    const fetchProfile = async () => {
      try {
        // Делаем запрос к таблице dating_info
        const { data, error } = await supabase
          .from("dating_info")
          .select("*")
          .limit(1); // Берем только одну анкету для теста

        if (error) throw error;

        if (data && data.length > 0) {
          console.log("DATA:", data);
          setProfile(data[0]); // Достаём первую анкету из массива
        } else {
          console.warn("Нет анкет в базе данных");
          setError("Нет анкет в базе данных");
        }
      } catch (err) {
        console.error("ERROR:", err);
        setError(err.message);
      } finally {
        setLoading(false);
      }
    };

    fetchProfile();
  }, []); // ← пустой массив: эффект срабатывает один раз при монтировании

  if (loading) return <div style={{ padding: "20px" }}>Загрузка ленты...</div>;
  if (error) return <div style={{ color: "red", padding: "20px" }}>Ошибка: {error}</div>;
  if (!profile) return <div style={{ padding: "20px" }}>Анкет пока нет</div>;

  // Передаем данные в карточку
  return (
    <div style={{ position: "relative", minHeight: "100vh", background: "#f0f2f5" }}>
      <SwipeCard
        profile={profile}
        onLike={() => console.log("Лайк!")}
        onDislike={() => console.log("Дизлайк!")}
      />
    </div>
  );
}
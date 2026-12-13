import { useEffect, useState } from "react";
import { supabase } from "../lib/supabaseClient";
import SwipeCard from "../components/SwipeCard";
import ChatWindow from "../components/ChatWindow";

export default function FeedPage({ myId }) {
  const [profiles, setProfiles] = useState([]);
  const [mutualLikes, setMutualLikes] = useState(new Set());
  const [currentIndex, setCurrentIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [activeChat, setActiveChat] = useState(null);

  useEffect(() => {
    const fetchData = async () => {
      try {
        const { data: allProfiles, error: profilesError } = await supabase
          .from("dating_info")
          .select("*")
          .order("created_at", { ascending: false });

        if (profilesError) throw profilesError;

        // Моя анкета — лайки ищем на её ID, а не на мой user ID
        const myProfile = allProfiles.find((p) => p.user_id === myId);
        const myProfileId = myProfile?.id ?? null;

        const { data: myReactions, error: reactionsError } = await supabase
          .from("reactions")
          .select("to_profile_id")
          .eq("from_user", myId);

        if (reactionsError) throw reactionsError;

        const seenIds = new Set(myReactions.map((r) => r.to_profile_id));
        const freshProfiles = allProfiles.filter(
          (p) => !seenIds.has(p.id) && p.user_id !== myId
        );

        // «Меня лайкнули» = like на МОЮ анкету
        if (myProfileId) {
          const { data: peopleWhoLikedMe, error: mutualError } = await supabase
            .from("reactions")
            .select("from_user")
            .eq("to_profile_id", myProfileId)
            .eq("action", "like");

          if (mutualError) throw mutualError;

          setMutualLikes(new Set(peopleWhoLikedMe.map((r) => r.from_user)));
        } else {
          console.log("Моей анкеты нет в dating_info — взаимность не проверить");
          setMutualLikes(new Set());
        }

        if (freshProfiles.length > 0) {
          setProfiles(freshProfiles);
        } else {
          setError("Анкеты закончились — ты уже оценил всё!");
        }
      } catch (err) {
        console.error("ERROR:", err);
        setError(err.message);
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, [myId]);

  useEffect(() => {
    if (mutualLikes.size > 0 && !activeChat) {
      const partnerId = [...mutualLikes][0];
      setActiveChat({ partnerId, partnerName: "Собеседник" });
    }
  }, [mutualLikes, activeChat]);

  const handleAction = async (action) => {
    const target = profiles[currentIndex];
    if (!target) return;

    setCurrentIndex((i) => i + 1);

    try {
      await supabase.from("reactions").insert({
        from_user: myId,
        to_profile_id: target.id,
        action: action,
      });
      console.log(`Сохранено: ${action} → ${target.name}`);
    } catch (err) {
      console.error("Не удалось сохранить реакцию:", err.message);
    }
  };

  if (loading) return <div style={{ padding: "20px" }}>Загрузка ленты...</div>;
  if (error) return <div style={{ padding: "20px", color: "#555" }}>{error}</div>;

  const currentProfile = profiles[currentIndex];
  if (!currentProfile) {
    return (
      <div style={{ padding: "20px" }}>
        Анкеты закончились 🎉
        {activeChat && (
          <ChatWindow
            myId={myId}
            partnerId={activeChat.partnerId}
            partnerName={activeChat.partnerName}
            onClose={() => setActiveChat(null)}
          />
        )}
      </div>
    );
  }

  // Плашка взаимности: этот человек лайкнул мою анкету
  const isMutual = mutualLikes.has(currentProfile.user_id);

  return (
    <div style={{ position: "relative", minHeight: "100vh", background: "#f0f2f5" }}>
      <SwipeCard
        key={currentProfile.id}
        profile={currentProfile}
        isMutual={isMutual}
        onLike={() => handleAction("like")}
        onDislike={() => handleAction("dislike")}
      />

      <div style={{ textAlign: "center", marginTop: "220px", color: "#666" }}>
        {currentIndex + 1} / {profiles.length}
      </div>

      {activeChat && (
        <ChatWindow
          myId={myId}
          partnerId={activeChat.partnerId}
          partnerName={activeChat.partnerName}
          onClose={() => setActiveChat(null)}
        />
      )}
    </div>
  );
}
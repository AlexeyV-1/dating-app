import { useEffect, useState } from "react";
import { supabase } from "../lib/supabaseClient";
import { logAdmin } from "./logAdmin";
import "./Admin.css";

const REASONS = ["Спам", "Оскорбления", "Фейковый профиль", "Другое"];

const ACTION_LABELS = {
    ban: "Бан",
    unban: "Разбан",
    resolve: "Жалоба решена",
    reject: "Жалоба отклонена",
    reopen: "Жалоба возвращена в работу",
};

const overlay = {
    position: "fixed",
    inset: 0,
    background: "rgba(0, 0, 0, 0.5)",
    backdropFilter: "blur(3px)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 1000,
};

const dialog = {
    background: "#fff",
    borderRadius: 20,
    padding: "24px 28px",
    width: "min(480px, 92vw)",
    maxHeight: "85vh",
    overflowY: "auto",
    boxShadow: "0 20px 60px rgba(0, 0, 0, 0.3)",
    display: "flex",
    flexDirection: "column",
    gap: 16,
};

const chipRow = {
    display: "flex",
    flexWrap: "wrap",
    gap: 8,
};

const chip = (active) => ({
    padding: "8px 16px",
    borderRadius: 999,
    border: active ? "1px solid #e5484d" : "1px solid #ddd",
    background: active ? "#fdecec" : "#fff",
    color: active ? "#c53030" : "#444",
    cursor: "pointer",
    fontSize: 14,
});

export default function BanDialog({ userId, name, onClose, onDone }) {
    const [role, setRole] = useState(null);
    const [reason, setReason] = useState(REASONS[0]);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const [history, setHistory] = useState([]);

    useEffect(() => {
        (async () => {
            const { data: prof } = await supabase
                .from("dating_info")
                .select("role")
                .eq("user_id", userId)
                .maybeSingle();
            setRole(prof?.role ?? null);

            const { data: logs } = await supabase
                .from("admin_logs")
                .select("*")
                .eq("target_user", userId)
                .order("created_at", { ascending: false })
                .limit(10);
            setHistory(logs ?? []);
        })();
    }, [userId]);

    if (!userId) return null;

    const isBanned = role === "banned";

    const setRoleTo = async (newRole, action) => {
        setBusy(true);
        setError(null);

        const { error: updError } = await supabase
            .from("dating_info")
            .update({ role: newRole })
            .eq("user_id", userId);

        if (updError) {
            console.error("Не удалось изменить роль:", updError);
            setError(updError.message);
            setBusy(false);
            return;
        }

        await logAdmin(action, {
            targetUser: userId,
            details: action === "ban" ? reason : undefined,
        });

        setBusy(false);
        if (action === "ban") {
            onDone(reason);
        } else {
            onClose();
        }
    };

    return (
        <div style={overlay} onClick={onClose}>
            <div style={dialog} onClick={(e) => e.stopPropagation()}>
                <div>
                    <h3 style={{ margin: "0 0 4px" }}>
                        {isBanned ? `Разбанить ${name}?` : `Забанить ${name}?`}
                    </h3>
                    {role && (
                        <span
                            style={{
                                fontSize: 13,
                                color: isBanned ? "#c53030" : "#555",
                                background: isBanned ? "#fdecec" : "#f4f4f5",
                                padding: "3px 10px",
                                borderRadius: 999,
                            }}
                        >
                            {isBanned
                                ? "Сейчас забанен"
                                : role === "admin"
                                ? "Админ"
                                : "Обычный пользователь"}
                        </span>
                    )}
                </div>

                {!isBanned && (
                    <div>
                        <div style={{ fontSize: 14, marginBottom: 8, color: "#333" }}>
                            Причина
                        </div>
                        <div style={chipRow}>
                            {REASONS.map((r) => (
                                <button
                                    key={r}
                                    style={chip(reason === r)}
                                    onClick={() => setReason(r)}
                                >
                                    {r}
                                </button>
                            ))}
                        </div>
                    </div>
                )}

                {error && <div style={{ color: "crimson", fontSize: 14 }}>{error}</div>}

                <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
                    <button
                        onClick={onClose}
                        disabled={busy}
                        style={{
                            padding: "8px 16px",
                            borderRadius: 10,
                            border: "1px solid #ddd",
                            background: "#fff",
                            cursor: "pointer",
                        }}
                    >
                        Отмена
                    </button>
                    {isBanned ? (
                        <button
                            onClick={() => setRoleTo("user", "unban")}
                            disabled={busy}
                            style={{
                                padding: "8px 20px",
                                borderRadius: 10,
                                border: "none",
                                background: "#2e7d32",
                                color: "#fff",
                                cursor: "pointer",
                                opacity: busy ? 0.6 : 1,
                            }}
                        >
                            {busy ? "Разбаниваем..." : "Разбанить"}
                        </button>
                    ) : (
                        <button
                            onClick={() => setRoleTo("banned", "ban")}
                            disabled={busy}
                            style={{
                                padding: "8px 20px",
                                borderRadius: 10,
                                border: "none",
                                background: "#e5484d",
                                color: "#fff",
                                cursor: "pointer",
                                opacity: busy ? 0.6 : 1,
                            }}
                        >
                            {busy ? "Баним..." : "Забанить"}
                        </button>
                    )}
                </div>

                {history.length > 0 && (
                    <>
                        <h4 style={{ margin: "4px 0 0" }}>История действий</h4>
                        {history.map((h) => (
                            <div
                                key={h.id}
                                style={{
                                    display: "flex",
                                    justifyContent: "space-between",
                                    alignItems: "center",
                                    padding: "10px 14px",
                                    border: "1px solid #eee",
                                    borderRadius: 12,
                                    fontSize: 14,
                                }}
                            >
                                <span>
                                    {ACTION_LABELS[h.action] ?? h.action}
                                    {h.details && (
                                        <span style={{ color: "#888" }}> — «{h.details}»</span>
                                    )}
                                </span>
                                <span style={{ color: "#999", fontSize: 13 }}>
                                    {new Date(h.created_at).toLocaleString("ru-RU", {
                                        day: "numeric",
                                        month: "short",
                                        hour: "2-digit",
                                        minute: "2-digit",
                                    })}
                                </span>
                            </div>
                        ))}
                    </>
                )}
            </div>
        </div>
    );
}
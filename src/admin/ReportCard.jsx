import { useState } from "react";
import { supabase } from "../lib/supabaseClient";

const REASON_LABELS = {
    spam: "Спам", fake: "Фейк", abuse: "Оскорбления",
    nudity: "Непристойный контент", other: "Другое",
};

// Стоп-слова для подсветки в переписке — расширяй под свои правила
const BAD_WORDS = ["дурак", "идиот", "казино", "ставки", "крипта"];

function escapeRegex(s) {
    return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
const BAD_PATTERN = new RegExp(`(${BAD_WORDS.map(escapeRegex).join("|")})`, "gi");

function markBadWords(text) {
    return text.split(BAD_PATTERN).map((part, i) =>
        i % 2 === 1 ? <mark key={i} className="msg-flagged">{part}</mark> : part
    );
}

export default function ReportCard({ report, onBan, onResolve, onReject }) {
    const [open, setOpen] = useState(false);
    const [tab, setTab] = useState("chat");
    const [messages, setMessages] = useState(null);
    const [loading, setLoading] = useState(false);
    const [loadError, setLoadError] = useState(null);

    // Защита: совсем пустой объект — не рисуем
    if (!report) return null;

    const reporterId = report.reporter_id ?? null;
    const reportedId = report.reported_id ?? null;
    const name = report.reported?.name || "Неизвестный";
    const photo = report.reported?.photo_url;
    const reporterName = report.reporter?.name || "Неизвестный";
    const detailText = report.details || report.comment;

    const load = async () => {
        if (!reporterId || !reportedId) {
            setMessages([]);
            return;
        }
        setLoading(true);
        setLoadError(null);
        try {
            const { data, error } = await supabase
                .from("messages")
                .select("*")
                .or(
                    `and(from_user.eq.${reporterId},to_user.eq.${reportedId}),` +
                    `and(from_user.eq.${reportedId},to_user.eq.${reporterId})`
                )
                .order("created_at", { ascending: true });
            if (error) throw error;
            setMessages(data);
        } catch (err) {
            console.error("Не удалось загрузить детали жалобы:", err);
            setLoadError("Не удалось загрузить переписку");
        } finally {
            setLoading(false);
        }
    };

    const toggle = () => {
        const next = !open;
        setOpen(next);
        if (next && !messages && !loading) load();
    };

    return (
        <div className="report-card">
            <div className="report-head">
                {photo ? (
                    <img className="report-avatar" src={photo} alt={name} />
                ) : (
                    <div className="report-avatar report-avatar-empty">
                        {name.charAt(0)}
                    </div>
                )}

                <div className="report-head-main" onClick={toggle}>
                    <div className="report-reason">
                        {REASON_LABELS[report.reason] ?? report.reason} — {name}
                    </div>
                    {detailText && (
                        <div className="report-comment">«{detailText}»</div>
                    )}
                    <div className="report-reporter">
                        Пожаловался: {reporterName}
                    </div>
                </div>

                <div className="report-actions">
                    <button className="pill pill-danger" onClick={onBan}>Бан</button>
                    <button className="pill pill-ok" onClick={onResolve}>Решено</button>
                    <button className="pill pill-ghost" onClick={onReject}>Отклонить</button>
                    <button className="pill pill-ghost" onClick={toggle}>
                        {open ? "Свернуть ▴" : "Подробнее ▾"}
                    </button>
                </div>
            </div>

            {open && (
                <div className="report-body">
                    <div className="report-tabs">
                        <button
                            className={`report-tab ${tab === "chat" ? "active" : ""}`}
                            onClick={() => setTab("chat")}
                        >
                            Переписка
                        </button>
                        <button
                            className={`report-tab ${tab === "profile" ? "active" : ""}`}
                            onClick={() => setTab("profile")}
                        >
                            Анкета
                        </button>
                    </div>

                    {loading && <div className="report-loading">Загрузка...</div>}
                    {loadError && <div className="report-loading">{loadError}</div>}

                    {!loading && tab === "chat" && (
                        <div className="chat-box">
                            {messages?.length ? (
                                messages.map((m) => (
                                    <div
                                        key={m.id}
                                        className={`msg-bubble ${
                                            m.from_user === reporterId ? "msg-other" : "msg-reported"
                                        }`}
                                    >
                                        <div className="msg-meta">
                                            {m.from_user === reporterId ? `Инициатор жалобы (${reporterName})` : name},{" "}
                                            {new Date(m.created_at).toLocaleString("ru-RU", {
                                                day: "numeric",
                                                month: "short",
                                                hour: "2-digit",
                                                minute: "2-digit",
                                            })}
                                        </div>
                                        <div className="msg-text">{markBadWords(m.text)}</div>
                                    </div>
                                ))
                            ) : (
                                <div className="report-loading">Переписки между ними нет</div>
                            )}
                        </div>
                    )}

                    {!loading && tab === "profile" && (
                        <div className="profile-preview">
                            {photo ? (
                                <img className="profile-photo-single" src={photo} alt={name} />
                            ) : (
                                <div className="report-loading">Фото нет</div>
                            )}
                            <div className="profile-info">
                                <strong>
                                    {name}
                                    {report.reported?.age ? `, ${report.reported.age}` : ""}
                                </strong>
                                <p>{report.reported?.bio || "Без описания"}</p>
                            </div>
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}
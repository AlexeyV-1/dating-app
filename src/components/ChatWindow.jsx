import { useState, useEffect, useRef } from "react";
import { supabase } from "../lib/supabaseClient";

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

// Подпись разделителя: Сегодня / Вчера / «29 декабря» (с годом, если не текущий)
const dayLabel = (dateStr) => {
    const d = new Date(dateStr);
    const today = new Date();
    const yesterday = new Date();
    yesterday.setDate(today.getDate() - 1);

    const same = (a, b) => a.toDateString() === b.toDateString();

    if (same(d, today)) return "Сегодня";
    if (same(d, yesterday)) return "Вчера";
    return d.toLocaleDateString("ru-RU", {
        day: "numeric",
        month: "long",
        year: d.getFullYear() === today.getFullYear() ? undefined : "numeric",
    });
};

const sameDay = (a, b) =>
    new Date(a).toDateString() === new Date(b).toDateString();

// Круговой индикатор прогресса поверх миниатюры
function ProgressRing({ progress }) {
    const r = 18;
    const c = 2 * Math.PI * r;
    return (
        <svg width="46" height="46" viewBox="0 0 46 46">
            <circle cx="23" cy="23" r={r} stroke="rgba(255,255,255,0.35)" strokeWidth="4" fill="none" />
            <circle
                cx="23"
                cy="23"
                r={r}
                stroke="#fff"
                strokeWidth="4"
                fill="none"
                strokeLinecap="round"
                strokeDasharray={c}
                strokeDashoffset={c * (1 - progress)}
                transform="rotate(-90 23 23)"
                style={{ transition: "stroke-dashoffset 0.15s linear" }}
            />
            <text
                x="23"
                y="27"
                textAnchor="middle"
                fontSize="11"
                fill="#fff"
                fontWeight="bold"
            >
                {Math.round(progress * 100)}
            </text>
        </svg>
    );
}

export default function ChatWindow({ myId, partnerId, partnerName, fullPage = false, onClose }) {
    const [messages, setMessages] = useState([]);
    const [inputText, setInputText] = useState("");
    const [loading, setLoading] = useState(true);
    const [sending, setSending] = useState(false);
    // Призрачное вложение: { previewUrl, progress }
    const [uploading, setUploading] = useState(null);
    const [previewUrl, setPreviewUrl] = useState(null);
    const messagesEndRef = useRef(null);
    const fileInputRef = useRef(null);

    useEffect(() => {
        let cancelled = false;

        const loadHistory = async () => {
            try {
                const data = await withRetry(
                    () =>
                        supabase
                            .from("messages")
                            .select("*")
                            .or(
                                `and(from_user.eq.${myId},to_user.eq.${partnerId}),and(from_user.eq.${partnerId},to_user.eq.${myId})`
                            )
                            .order("created_at", { ascending: true }),
                    "История сообщений"
                );

                if (!cancelled) setMessages(data ?? []);
            } catch (err) {
                console.error("Ошибка загрузки истории:", err.message);
            } finally {
                if (!cancelled) setLoading(false);
            }
        };

        loadHistory();

        const channel = supabase
            .channel(`chat-${myId}-${partnerId}`)
            .on(
                "postgres_changes",
                {
                    event: "INSERT",
                    schema: "public",
                    table: "messages",
                },
                (payload) => {
                    const newMsg = payload.new;
                    const isMyChat =
                        (newMsg.from_user === myId && newMsg.to_user === partnerId) ||
                        (newMsg.from_user === partnerId && newMsg.to_user === myId);

                    if (isMyChat) {
                        setMessages((prev) =>
                            prev.some((m) => m.id === newMsg.id) ? prev : [...prev, newMsg]
                        );
                    }
                }
            )
            .subscribe((status) => {
                console.log("Realtime статус:", status);
            });

        return () => {
            cancelled = true;
            supabase.removeChannel(channel);
        };
    }, [myId, partnerId]);

    const scrollToBottom = () => {
        messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    };

    useEffect(() => {
        scrollToBottom();
    }, [messages, uploading]);

    const insertMessage = async (payload) => {
        const { error } = await supabase.from("messages").insert(payload);
        if (error) throw error;
    };

    const handleSend = async (e) => {
        e.preventDefault();
        if (!inputText.trim() || sending) return;

        const text = inputText.trim();
        setInputText("");
        setSending(true);

        try {
            await insertMessage({ from_user: myId, to_user: partnerId, text });
        } catch (err) {
            console.error("Не удалось отправить сообщение:", err.message);
            setInputText(text);
        } finally {
            setSending(false);
        }
    };

    // Ручная загрузка через XHR — чтобы видеть прогресс
    const uploadWithProgress = (file, path) =>
        new Promise((resolve, reject) => {
            const xhr = new XMLHttpRequest();
            xhr.open("POST", `${supabase.supabaseUrl}/storage/v1/object/chat-images/${path}`);
            xhr.setRequestHeader("x-upsert", "false");

            xhr.upload.onprogress = (e) => {
                if (e.lengthComputable) {
                    setUploading((prev) =>
                        prev ? { ...prev, progress: e.loaded / e.total } : prev
                    );
                }
            };

            xhr.onload = () => {
                if (xhr.status >= 200 && xhr.status < 300) resolve();
                else {
                    let msg = `HTTP ${xhr.status}`;
                    try {
                        msg = JSON.parse(xhr.responseText).message || msg;
                    } catch { }
                    reject(new Error(msg));
                }
            };
            xhr.onerror = () => reject(new Error("Сетевая ошибка"));
            xhr.ontimeout = () => reject(new Error("Таймаут загрузки"));

            (async () => {
                const { data: sessionData } = await supabase.auth.getSession();
                const token = sessionData?.session?.access_token;
                if (!token) {
                    reject(new Error("Нет активной сессии"));
                    return;
                }
                xhr.setRequestHeader("Authorization", `Bearer ${token}`);
                xhr.send(file);
            })();
        });

    // Выбор фото: призрак с прогрессом -> загрузка -> реальное сообщение
    const handleFilePicked = async (e) => {
        const file = e.target.files?.[0];
        e.target.value = ""; // позволяет выбрать тот же файл второй раз
        if (!file || sending || uploading) return;

        if (!file.type.startsWith("image/")) {
            alert("Можно отправлять только картинки");
            return;
        }
        if (file.size > 10 * 1024 * 1024) {
            alert("Файл больше 10 МБ — слишком тяжёлый");
            return;
        }

        const localPreview = URL.createObjectURL(file);
        setUploading({ previewUrl: localPreview, progress: 0 });

        try {
            const ext = file.name.split(".").pop() || "jpg";
            const path = encodeURIComponent(`${myId}/${Date.now()}.${ext}`);

            await uploadWithProgress(file, path);

            const { data: urlData } = supabase.storage
                .from("chat-images")
                .getPublicUrl(decodeURIComponent(path));

            await insertMessage({
                from_user: myId,
                to_user: partnerId,
                text: inputText.trim() || null,
                image_url: urlData.publicUrl,
            });
            setInputText("");
        } catch (err) {
            console.error("Не удалось отправить фото:", err.message);
            alert("Не получилось отправить фото: " + err.message);
        } finally {
            URL.revokeObjectURL(localPreview);
            setUploading(null);
        }
    };

    // Закрытие лайтбокса по Esc
    useEffect(() => {
        if (!previewUrl) return;
        const onKey = (e) => {
            if (e.key === "Escape") setPreviewUrl(null);
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [previewUrl]);

    if (loading) return <div style={{ padding: "12px" }}>Загрузка переписки...</div>;

    const containerStyle = fullPage
        ? {
            position: "fixed",
            inset: 0,
            background: "#fff",
            display: "flex",
            flexDirection: "column",
            zIndex: 1000,
        }
        : {
            position: "fixed",
            bottom: "20px",
            right: "20px",
            width: "350px",
            height: "480px",
            border: "1px solid #ddd",
            borderRadius: "12px",
            background: "#fff",
            boxShadow: "0 4px 12px rgba(0,0,0,0.15)",
            display: "flex",
            flexDirection: "column",
            zIndex: 1000,
        };

    return (
        <div style={containerStyle}>
            <div
                style={{
                    padding: "12px",
                    background: "#f8f9fa",
                    borderBottom: "1px solid #eee",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                }}
            >
                <strong>{partnerName || "Собеседник"}</strong>
                <button
                    onClick={onClose}
                    style={{ border: "none", background: "none", cursor: "pointer", color: "#999", fontSize: "16px" }}
                >
                    ✕
                </button>
            </div>

            <div style={{ flex: 1, overflowY: "auto", padding: "10px" }}>
                {messages.length === 0 && !uploading ? (
                    <div style={{ color: "#888", fontStyle: "italic" }}>Здесь пока пусто. Напишите первым!</div>
                ) : (
                    <>
                        {messages.map((msg, i) => {
                            const prev = messages[i - 1];
                            const showDate = !prev || !sameDay(prev.created_at, msg.created_at);

                            return (
                                <div key={msg.id}>
                                    {showDate && (
                                        <div
                                            style={{
                                                textAlign: "center",
                                                margin: "14px 0 8px",
                                                fontSize: 12,
                                                color: "#888",
                                                userSelect: "none",
                                            }}
                                        >
                                            {dayLabel(msg.created_at)}
                                        </div>
                                    )}
                                    <div
                                        style={{
                                            display: "flex",
                                            justifyContent: msg.from_user === myId ? "flex-end" : "flex-start",
                                            marginBottom: "8px",
                                        }}
                                    >
                                        <div
                                            style={{
                                                padding: msg.image_url ? 4 : "8px 12px",
                                                borderRadius: "12px",
                                                background: msg.from_user === myId ? "#e3f2fd" : "#f5f5f5",
                                                maxWidth: "80%",
                                            }}
                                        >
                                            {msg.image_url && (
                                                <img
                                                    src={msg.image_url}
                                                    alt="Фото"
                                                    onClick={() => setPreviewUrl(msg.image_url)}
                                                    style={{
                                                        display: "block",
                                                        maxWidth: 220,
                                                        maxHeight: 260,
                                                        borderRadius: 10,
                                                        objectFit: "cover",
                                                        cursor: "zoom-in",
                                                    }}
                                                />
                                            )}
                                            {msg.text && (
                                                <div style={{ fontSize: "0.95em", padding: msg.image_url ? "6px 8px 2px" : 0 }}>
                                                    {msg.text}
                                                </div>
                                            )}
                                            <div style={{ fontSize: "0.7em", color: "#aaa", marginTop: "2px", padding: msg.image_url ? "0 8px 2px" : 0 }}>
                                                {new Date(msg.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            );
                        })}

                        {/* Призрачное вложение во время загрузки */}
                        {uploading && (
                            <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: "8px" }}>
                                <div
                                    style={{
                                        padding: 4,
                                        borderRadius: "12px",
                                        background: "#e3f2fd",
                                        opacity: 0.75,
                                    }}
                                >
                                    <div style={{ position: "relative" }}>
                                        <img
                                            src={uploading.previewUrl}
                                            alt="Загрузка..."
                                            style={{
                                                display: "block",
                                                maxWidth: 220,
                                                maxHeight: 260,
                                                borderRadius: 10,
                                                objectFit: "cover",
                                                filter: "brightness(0.55)",
                                            }}
                                        />
                                        <div
                                            style={{
                                                position: "absolute",
                                                inset: 0,
                                                display: "flex",
                                                alignItems: "center",
                                                justifyContent: "center",
                                            }}
                                        >
                                            <ProgressRing progress={uploading.progress} />
                                        </div>
                                    </div>
                                </div>
                            </div>
                        )}
                    </>
                )}
                <div ref={messagesEndRef} />
            </div>

            <form onSubmit={handleSend} style={{ padding: "8px", display: "flex", gap: "8px", alignItems: "center" }}>
                <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    style={{ display: "none" }}
                    onChange={handleFilePicked}
                />
                <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={sending || !!uploading}
                    title="Прикрепить фото"
                    style={{
                        border: "none",
                        background: "none",
                        fontSize: "20px",
                        cursor: sending || uploading ? "wait" : "pointer",
                        padding: "4px 6px",
                    }}
                >
                    📎
                </button>
                <input
                    type="text"
                    value={inputText}
                    onChange={(e) => setInputText(e.target.value)}
                    placeholder="Напишите сообщение..."
                    style={{ flex: 1, padding: "8px", border: "1px solid #ddd", borderRadius: "8px", outline: "none" }}
                />
                <button
                    type="submit"
                    disabled={sending}
                    style={{
                        padding: "8px 16px",
                        background: "#fd5068",
                        color: "#fff",
                        border: "none",
                        borderRadius: "8px",
                        cursor: sending ? "wait" : "pointer",
                        opacity: sending ? 0.6 : 1,
                    }}
                >
                    ➤
                </button>
            </form>

            {/* Лайтбокс: картинка на весь экран */}
            {previewUrl && (
                <div
                    onClick={() => setPreviewUrl(null)}
                    style={{
                        position: "fixed",
                        inset: 0,
                        background: "rgba(0, 0, 0, 0.85)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        zIndex: 2000,
                        cursor: "zoom-out",
                    }}
                >
                    <img
                        src={previewUrl}
                        alt="Просмотр"
                        style={{
                            maxWidth: "90vw",
                            maxHeight: "90vh",
                            objectFit: "contain",
                            borderRadius: 8,
                        }}
                    />
                    <button
                        onClick={() => setPreviewUrl(null)}
                        style={{
                            position: "fixed",
                            top: 16,
                            right: 20,
                            border: "none",
                            background: "none",
                            color: "#fff",
                            fontSize: 28,
                            cursor: "pointer",
                        }}
                    >
                        ✕
                    </button>
                </div>
            )}
        </div>
    );
}

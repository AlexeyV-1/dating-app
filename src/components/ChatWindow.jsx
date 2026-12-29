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

export default function ChatWindow({ myId, partnerId, partnerName, fullPage = false, onClose }) {
    const [messages, setMessages] = useState([]);
    const [inputText, setInputText] = useState("");
    const [loading, setLoading] = useState(true);
    const messagesEndRef = useRef(null);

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
    }, [messages]);

    const handleSend = async (e) => {
        e.preventDefault();
        if (!inputText.trim()) return;

        const text = inputText.trim();
        setInputText("");

        try {
            const { error } = await supabase
                .from("messages")
                .insert({ from_user: myId, to_user: partnerId, text });

            if (error) throw error;
        } catch (err) {
            console.error("Не удалось отправить сообщение:", err.message);
            setInputText(text);
        }
    };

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
                {messages.length === 0 ? (
                    <div style={{ color: "#888", fontStyle: "italic" }}>Здесь пока пусто. Напишите первым!</div>
                ) : (
                    messages.map((msg) => (
                        <div
                            key={msg.id}
                            style={{
                                display: "flex",
                                justifyContent: msg.from_user === myId ? "flex-end" : "flex-start",
                                marginBottom: "8px",
                            }}
                        >
                            <div
                                style={{
                                    padding: "8px 12px",
                                    borderRadius: "12px",
                                    background: msg.from_user === myId ? "#e3f2fd" : "#f5f5f5",
                                    maxWidth: "80%",
                                }}
                            >
                                <div style={{ fontSize: "0.95em" }}>{msg.text}</div>
                                <div style={{ fontSize: "0.7em", color: "#aaa", marginTop: "2px" }}>
                                    {new Date(msg.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                                </div>
                            </div>
                        </div>
                    ))
                )}
                <div ref={messagesEndRef} />
            </div>

            <form onSubmit={handleSend} style={{ padding: "8px", display: "flex", gap: "8px" }}>
                <input
                    type="text"
                    value={inputText}
                    onChange={(e) => setInputText(e.target.value)}
                    placeholder="Напишите сообщение..."
                    style={{ flex: 1, padding: "8px", border: "1px solid #ddd", borderRadius: "8px", outline: "none" }}
                />
                <button
                    type="submit"
                    style={{
                        padding: "8px 16px",
                        background: "#fd5068",
                        color: "#fff",
                        border: "none",
                        borderRadius: "8px",
                        cursor: "pointer",
                    }}
                >
                    ➤
                </button>
            </form>
        </div>
    );
}
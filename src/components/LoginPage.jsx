import { useState } from "react";
import { supabase } from "../lib/supabaseClient";

export default function LoginPage({ onLogin }) {
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [message, setMessage] = useState("");
    const [loading, setLoading] = useState(false);

    const handleSubmit = async (e) => {
        e.preventDefault();
        setLoading(true);
        setMessage("");

        // Сначала пробуем войти
        const { data, error } = await supabase.auth.signInWithPassword({
            email,
            password,
        });

        if (error) {
            // Если пользователя нет — регистрируем
            if (error.message.includes("Invalid login credentials")) {
                const { data: signUpData, error: signUpError } =
                    await supabase.auth.signUp({ email, password });

                if (signUpError) {
                    setMessage("Ошибка регистрации: " + signUpError.message);
                } else if (signUpData?.session) {
                    // Подтверждение почты выключено — сессия уже создана, сразу входим
                    onLogin(signUpData.user);
                } else {
                    // Подтверждение включено — сессии нет, просим войти ещё раз
                    setMessage("Аккаунт создан! Нажми кнопку ещё раз, чтобы войти.");
                }
            } else {
                setMessage("Ошибка входа: " + error.message);
            }
        } else {
            onLogin(data.user); // передаём наверх залогиненного юзера
        }

        setLoading(false);
    };

    return (
        <div
            style={{
                minHeight: "100vh",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                gap: "12px",
                padding: "20px",
            }}
        >
            <h1 style={{ color: "#fd5068" }}>Знакомства 💘</h1>
            <form
                onSubmit={handleSubmit}
                style={{ display: "flex", flexDirection: "column", gap: "10px", width: "300px" }}
            >
                <input
                    type="email"
                    placeholder="Email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    style={{ padding: "10px", border: "1px solid #ddd", borderRadius: "8px" }}
                />
                <input
                    type="password"
                    placeholder="Пароль (мин. 6 символов)"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    minLength={6}
                    style={{ padding: "10px", border: "1px solid #ddd", borderRadius: "8px" }}
                />
                <button
                    type="submit"
                    disabled={loading}
                    style={{
                        padding: "10px",
                        background: "#fd5068",
                        color: "#fff",
                        border: "none",
                        borderRadius: "8px",
                        cursor: "pointer",
                    }}
                >
                    {loading ? "Загрузка..." : "Войти / Зарегистрироваться"}
                </button>
            </form>
            {message && <p style={{ color: "#666" }}>{message}</p>}
        </div>
    );
}
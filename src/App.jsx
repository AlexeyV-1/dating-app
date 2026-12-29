import { useState, useEffect } from "react";
import { BrowserRouter, Routes, Route, NavLink, Navigate } from "react-router-dom";
import { supabase } from "./lib/supabaseClient";
import LoginPage from "./components/LoginPage";
import FeedPage from "./pages/FeedPage";
import ProfilePage from "./pages/ProfilePage";
import ChatsPage from "./pages/ChatsPage";
import CreateProfilePage from "./pages/CreateProfilePage";
import "./components/Navbar.css"; // стили шапки теперь живут здесь

export default function App() {
    const [user, setUser] = useState(null);
    const [checking, setChecking] = useState(true);
    const [hasProfile, setHasProfile] = useState(null); // null = ещё проверяем

    useEffect(() => {
        // Прогрев: лёгкий реальный запрос заранее открывает соединение с Supabase,
        // чтобы первый запрос страниц не упирался в холодный канал
        ; (async () => {
            try {
                await supabase.from("dating_info").select("id").limit(1);
            } catch {
                // прогрев не удался — не страшно, страницы справятся ретраями
            }
        })();

        supabase.auth.getSession().then(({ data: { session } }) => {
            setUser(session?.user ?? null)
            setChecking(false)
        })

        const { data: { subscription } } = supabase.auth.onAuthStateChange(
            (_event, session) => {
                setUser(session?.user ?? null)
            }
        )

        return () => subscription.unsubscribe()
    }, [])

    // Проверяем анкету, когда пользователь определён
    useEffect(() => {
        if (!user) {
            setHasProfile(null)
            return
        }

        setHasProfile(null) // пока не знаем — считаем, что нет

            ; (async () => {
                try {
                    const { data, error } = await supabase
                        .from("dating_info")
                        .select("id")
                        .eq("user_id", user.id)
                        .limit(1)

                    if (!error) setHasProfile(!!(data && data[0]))
                } catch (err) {
                    console.warn("Проверка анкеты не удалась:", err)
                    // при сбое сети держим hasProfile = null: покажем «Загрузка...», а не пустую форму
                }
            })()
    }, [user])

    const handleLogout = async () => {
        await supabase.auth.signOut()
    }

    if (checking) {
        return <div style={{ padding: 20 }}>Загрузка...</div>
    }

    if (!user) {
        return <LoginPage onLogin={setUser} />
    }

    // Пользователь есть, но анкету ещё проверяем
    if (hasProfile === null) {
        return <div style={{ padding: 20 }}>Загрузка...</div>
    }

    // Пользователь есть, анкеты нет — только форма создания, без навигации
    if (!hasProfile) {
        return (
            <CreateProfilePage
                myId={user.id}
                onCreated={() => setHasProfile(true)}
            />
        )
    }

    return (
        <BrowserRouter>
            <nav className="nav">
                <NavLink to="/" end>Лента</NavLink>
                <NavLink to="/chats">Чаты</NavLink>
                <NavLink to="/profile">Мой профиль</NavLink>
                <button className="logout-btn" onClick={handleLogout}>
                    Выйти
                </button>
            </nav>
            <Routes>
                <Route path="/" element={<FeedPage myId={user.id} />} />
                <Route path="/chats" element={<ChatsPage myId={user.id} />} />
                <Route
                    path="/profile"
                    element={
                        <ProfilePage
                            myId={user.id}
                            onDeleteProfile={() => setHasProfile(false)}
                        />
                    }
                />
                <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
        </BrowserRouter>
    )
}
import { useState, useEffect } from 'react'
import { BrowserRouter, Routes, Route, NavLink } from 'react-router-dom'
import { supabase } from './lib/supabaseClient'
import LoginPage from './components/LoginPage'
import FeedPage from './pages/FeedPage'
import ProfilePage from './pages/ProfilePage'
import ChatsPage from './pages/ChatsPage'

export default function App() {
    const [user, setUser] = useState(null)
    const [checking, setChecking] = useState(true)

    useEffect(() => {
        supabase.auth.getSession().then(({ data: { session } }) => {
            setUser(session?.user ?? null)
            setChecking(false)
            // Вот здесь лог уместен — сессия уже известна:
            console.log('=== ТВОЙ USER ID ===', session?.user?.id ?? 'нет сессии')
        })

        const { data: { subscription } } = supabase.auth.onAuthStateChange(
            (_event, session) => {
                setUser(session?.user ?? null)
            }
        )

        return () => subscription.unsubscribe()
    }, [])

    if (checking) {
        return <div style={{ padding: 20 }}>Загрузка...</div>
    }

    if (!user) {
        return <LoginPage onLogin={setUser} />
    }

    const handleLogout = async () => {
        await supabase.auth.signOut()
    }

    return (
        <BrowserRouter>
            <nav className="nav">
                <NavLink to="/">Лента</NavLink>
                <NavLink to="/chats">Чаты</NavLink>
                <NavLink to="/profile">Мой профиль</NavLink>
                <button onClick={handleLogout} style={{ marginLeft: 'auto' }}>
                    Выйти
                </button>
            </nav>
            <Routes>
                <Route path="/" element={<FeedPage myId={user.id} />} />
                <Route path="/chats" element={<ChatsPage myId={user.id} />} />
                <Route path="/profile" element={<ProfilePage myId={user.id} />} />
            </Routes>
        </BrowserRouter>
    )
}
import { BrowserRouter, Routes, Route, NavLink } from 'react-router-dom'
import FeedPage from './pages/FeedPage'
import ProfilePage from './pages/ProfilePage'
import ChatsPage from './pages/ChatsPage'

export default function App() {
  return (
    <BrowserRouter>
      <nav className="nav">
        <NavLink to="/">Лента</NavLink>
        <NavLink to="/chats">Чаты</NavLink>
        <NavLink to="/profile">Мой профиль</NavLink>
      </nav>
      <Routes>
        <Route path="/" element={<FeedPage />} />
        <Route path="/chats" element={<ChatsPage />} />
        <Route path="/profile" element={<ProfilePage />} />
      </Routes>
    </BrowserRouter>
  )
}
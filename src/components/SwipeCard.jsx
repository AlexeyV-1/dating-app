import { useEffect, useRef, useState } from 'react'
import ReportButton from './ReportButton'

export default function SwipeCard({ profile, onLike, onDislike, isMutual, onBack, canBack, enterFrom }) {
    const cardRef = useRef(null)
    const isSwiping = useRef(false)
    const isAnimating = useRef(false)
    const startPos = useRef({ x: 0, y: 0 })
    const lastX = useRef(0)

    // Галерея: какое фото сейчас показано
    const [photoIndex, setPhotoIndex] = useState(0)

    const photos = profile.photos?.length
        ? profile.photos
        : profile.photo_url
            ? [profile.photo_url]
            : []

    const getX = (e) => (e.type.includes('touch') ? e.touches[0].clientX : e.clientX)

    const handleStart = (e) => {
        // Клик по кнопке (стрелки галереи, жалоба) — не запускаем перетаскивание
        if (e.target.closest('button')) return
        if (isAnimating.current) return
        isSwiping.current = true
        startPos.current = { x: getX(e), y: 0 }
        lastX.current = 0
        cardRef.current.style.transition = 'none'
    }

    const handleMove = (e) => {
        if (!isSwiping.current) return
        const dx = getX(e) - startPos.current.x
        lastX.current = dx
        cardRef.current.style.transform = `translate(${dx}px, 0) rotate(${dx * 0.1}deg)`
    }

    const handleEnd = () => {
        if (!isSwiping.current) return
        isSwiping.current = false
        const dx = lastX.current

        if (dx > 100) {
            animateSwipe(1)
        } else if (dx < -100) {
            animateSwipe(-1)
        } else {
            cardRef.current.style.transition = 'transform 0.3s ease-out'
            cardRef.current.style.transform = 'translate(0, 0) rotate(0deg)'
        }
    }

    // Анимация вылета карточки + вызов колбэка
    const animateSwipe = (direction) => {
        if (isAnimating.current) return
        isAnimating.current = true
        cardRef.current.style.transition = 'transform 0.3s ease-out'
        cardRef.current.style.transform = `translate(${direction * 600}px, 0) rotate(${direction * 30}deg)`
        setTimeout(() => {
            direction > 0 ? onLike() : onDislike()
        }, 300)
    }

    // Драг мышкой
    useEffect(() => {
        const el = cardRef.current
        el.addEventListener('mousedown', handleStart)
        window.addEventListener('mousemove', handleMove)
        window.addEventListener('mouseup', handleEnd)

        return () => {
            el.removeEventListener('mousedown', handleStart)
            window.removeEventListener('mousemove', handleMove)
            window.removeEventListener('mouseup', handleEnd)
        }
    }, [])

    // Анимация появления: карточка въезжает с нужной стороны
    // enterFrom: 'right' — после лайка/дизлайка, 'left' — после возврата назад
    useEffect(() => {
        if (!enterFrom || !cardRef.current) return

        const offset = enterFrom === 'left' ? -500 : 500
        const el = cardRef.current

        // стартовая позиция за экраном — без transition
        el.style.transition = 'none'
        el.style.transform = `translate(${offset}px, 0) rotate(${offset * 0.05}deg)`

        // на следующем кадре плавно возвращаем в центр
        requestAnimationFrame(() => {
            requestAnimationFrame(() => {
                el.style.transition = 'transform 0.35s ease-out'
                el.style.transform = 'translate(0, 0) rotate(0deg)'
            })
        })
    }, [enterFrom])

    return (
        <>
            <div
                ref={cardRef}
                className="swipe-card"
                style={{
                    position: 'absolute',
                    width: '300px',
                    height: '400px',
                    background: '#fff',
                    borderRadius: '12px',
                    boxShadow: '0 4px 12px rgba(0,0,0,0.1)',
                    overflow: 'hidden',
                    top: '50%',
                    left: '50%',
                    marginLeft: '-150px',
                    marginTop: '-200px',
                    cursor: 'grab',
                    userSelect: 'none',
                }}
            >
                {/* Фото с перелистыванием */}
                <div style={{ position: 'relative', height: '70%', background: '#f5f5f5' }}>
                    {photos.length > 0 ? (
                        <img
                            src={photos[photoIndex]}
                            alt={profile.name}
                            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                            draggable={false}
                        />
                    ) : (
                        <div style={{
                            height: '100%',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: 48,
                            color: '#dd2476',
                        }}>
                            ?
                        </div>
                    )}

                    {/* Кнопка жалобы — поверх фото, уезжает вместе с карточкой */}
                    <ReportButton reportedId={profile.user_id} />

                    {photos.length > 1 && (
                        <>
                            <button
                                onClick={(e) => {
                                    e.stopPropagation()
                                    setPhotoIndex((i) => (i - 1 + photos.length) % photos.length)
                                }}
                                style={{
                                    position: 'absolute',
                                    top: '50%',
                                    transform: 'translateY(-50%)',
                                    left: 8,
                                    width: 34,
                                    height: 34,
                                    borderRadius: '50%',
                                    border: 'none',
                                    background: 'rgba(255,255,255,0.85)',
                                    fontSize: 20,
                                    color: '#333',
                                    cursor: 'pointer',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                }}
                            >
                                ‹
                            </button>
                            <button
                                onClick={(e) => {
                                    e.stopPropagation()
                                    setPhotoIndex((i) => (i + 1) % photos.length)
                                }}
                                style={{
                                    position: 'absolute',
                                    top: '50%',
                                    transform: 'translateY(-50%)',
                                    right: 8,
                                    width: 34,
                                    height: 34,
                                    borderRadius: '50%',
                                    border: 'none',
                                    background: 'rgba(255,255,255,0.85)',
                                    fontSize: 20,
                                    color: '#333',
                                    cursor: 'pointer',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                }}
                            >
                                ›
                            </button>
                            <div style={{
                                position: 'absolute',
                                bottom: 8,
                                left: 0,
                                right: 0,
                                display: 'flex',
                                justifyContent: 'center',
                                gap: 5,
                            }}>
                                {photos.map((_, i) => (
                                    <span
                                        key={i}
                                        style={{
                                            width: 7,
                                            height: 7,
                                            borderRadius: '50%',
                                            background: i === photoIndex ? '#fff' : 'rgba(255,255,255,0.6)',
                                        }}
                                    />
                                ))}
                            </div>
                        </>
                    )}
                </div>

                <div style={{ padding: '16px' }}>
                    {isMutual && (
                        <div style={{
                            display: 'inline-block',
                            background: 'linear-gradient(45deg, #ff512f, #dd2476)',
                            color: 'white',
                            padding: '4px 12px',
                            borderRadius: '20px',
                            fontSize: '12px',
                            fontWeight: 'bold',
                            marginBottom: '8px',
                            boxShadow: '0 2px 4px rgba(0,0,0,0.2)'
                        }}>
                            ❤️ Взаимный лайк!
                        </div>
                    )}

                    <h3 style={{ margin: 0 }}>{profile.name}, {profile.age}</h3>
                    <p style={{ marginTop: 8, color: '#555' }}>{profile.bio}</p>
                </div>
            </div>

            {/* Панель кнопок */}
            <div style={{
                position: 'absolute',
                top: 'calc(50% + 220px)',
                left: '50%',
                transform: 'translateX(-50%)',
                display: 'flex',
                gap: '24px',
                zIndex: 10,
            }}>
                {/* Дизлайк */}
                <button
                    onClick={() => animateSwipe(-1)}
                    style={{
                        width: '56px',
                        height: '56px',
                        borderRadius: '50%',
                        border: '1px solid #e0e0e0',
                        background: '#fff',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        transition: 'transform 0.15s ease, box-shadow 0.15s ease',
                    }}
                    onMouseOver={(e) => {
                        e.currentTarget.style.transform = 'scale(1.1)'
                        e.currentTarget.style.boxShadow = '0 4px 12px rgba(0,0,0,0.15)'
                    }}
                    onMouseOut={(e) => {
                        e.currentTarget.style.transform = 'scale(1)'
                        e.currentTarget.style.boxShadow = 'none'
                    }}
                >
                    <svg width="26" height="26" viewBox="0 0 24 24" fill="none">
                        <path d="M6 6L18 18M6 18L18 6" stroke="#9e9e9e" strokeWidth="2.5" strokeLinecap="round" />
                    </svg>
                </button>

                {/* Назад */}
                <button
                    onClick={onBack}
                    disabled={!canBack}
                    title="Вернуть предыдущую анкету"
                    style={{
                        width: '56px',
                        height: '56px',
                        borderRadius: '50%',
                        border: '1px solid #e0e0e0',
                        background: '#fff',
                        cursor: canBack ? 'pointer' : 'not-allowed',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        opacity: canBack ? 1 : 0.4,
                        transition: 'transform 0.15s ease, box-shadow 0.15s ease',
                    }}
                    onMouseOver={(e) => {
                        if (!canBack) return
                        e.currentTarget.style.transform = 'scale(1.1)'
                        e.currentTarget.style.boxShadow = '0 4px 12px rgba(0,0,0,0.15)'
                    }}
                    onMouseOut={(e) => {
                        e.currentTarget.style.transform = 'scale(1)'
                        e.currentTarget.style.boxShadow = 'none'
                    }}
                >
                    <svg width="26" height="26" viewBox="0 0 24 24" fill="none">
                        <path
                            d="M9 14L4 9l5-5"
                            stroke="#f5a623"
                            strokeWidth="2.5"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                        />
                        <path
                            d="M4 9h9a7 7 0 0 1 0 14h-2"
                            stroke="#f5a623"
                            strokeWidth="2.5"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                        />
                    </svg>
                </button>

                {/* Лайк */}
                <button
                    onClick={() => animateSwipe(1)}
                    style={{
                        width: '56px',
                        height: '56px',
                        borderRadius: '50%',
                        border: '1px solid #e0e0e0',
                        background: '#fff',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        transition: 'transform 0.15s ease, box-shadow 0.15s ease',
                    }}
                    onMouseOver={(e) => {
                        e.currentTarget.style.transform = 'scale(1.1)'
                        e.currentTarget.style.boxShadow = '0 4px 12px rgba(0,0,0,0.15)'
                    }}
                    onMouseOut={(e) => {
                        e.currentTarget.style.transform = 'scale(1)'
                        e.currentTarget.style.boxShadow = 'none'
                    }}
                >
                    <svg width="26" height="26" viewBox="0 0 24 24" fill="none">
                        <path
                            d="M12 21s-7.5-4.9-9.7-9.1C.7 8.9 2.4 5.5 5.7 5c2-.3 3.9.7 5 2.3a5 5 0 0 1 5-2.3c3.3.5 5 3.9 3.4 6.9C17.5 16.1 12 21 12 21z"
                            fill="#dd2476"
                        />
                    </svg>
                </button>
            </div>
        </>
    )
}
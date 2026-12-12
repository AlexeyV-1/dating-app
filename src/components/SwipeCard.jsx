import { useEffect, useRef } from 'react'

export default function SwipeCard({ profile, onLike, onDislike, isMutual }) {
    const cardRef = useRef(null)
    const isSwiping = useRef(false)
    const startPos = useRef({ x: 0, y: 0 })
    const lastX = useRef(0)

    const getX = (e) => (e.type.includes('touch') ? e.touches[0].clientX : e.clientX)

    const handleStart = (e) => {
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

        cardRef.current.style.transition = 'transform 0.3s ease-out'

        if (dx > 100) {
            onLike()
        } else if (dx < -100) {
            onDislike()
        } else {
            cardRef.current.style.transform = 'translate(0, 0) rotate(0deg)'
        }
    }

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

    return (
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
            <img
                src={profile.photo_url}
                alt={profile.name}
                style={{ width: '100%', height: '70%', objectFit: 'cover' }}
            />

            {/* ОДИН блок padding: сюда вставляем и бейджик, и имя */}
            <div style={{ padding: '16px' }}>
                {/* Бейджик взаимного лайка */}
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
    )

}
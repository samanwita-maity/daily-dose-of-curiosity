
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../supabaseClient'
import './Profile.css'

function Profile() {
  const navigate = useNavigate()

  const [user, setUser] = useState(null)
  const [totalXP, setTotalXP] = useState(0)
  const [gamesPlayed, setGamesPlayed] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    async function loadProfile() {
      try {
        const { data: { user }, error: userError } =
          await supabase.auth.getUser()

        if (userError) throw userError

        if (!user) {
          navigate('/sign-in')
          return
        }

        setUser(user)

        const { data, error: scoreError } = await supabase
          .from('game_scores')
          .select('xp_earned')
          .eq('user_id', user.id)

        if (scoreError) throw scoreError

        const scores = data || []

        const xp = scores.reduce(
          (total, item) => total + Number(item.xp_earned || 0),
          0
        )

        setTotalXP(xp)
        setGamesPlayed(scores.length)

      } catch (err) {
        console.error('Profile loading error:', err)
        setError('Unable to load your statistics. Please try again.')
      } finally {
        setLoading(false)
      }
    }

    loadProfile()
  }, [navigate])

  if (loading) {
    return <div className="profile-page">Loading profile...</div>
  }

  if (!user) return null

  const name = user.user_metadata?.full_name || 'Curious Explorer'

  return (
    <div className="profile-page">
      <div className="profile-card">
        <h1>My Profile 👤</h1>

        <div className="profile-user">
          <div className="profile-avatar">👤</div>
          <div>
            <h2>{name}</h2>
            <p>{user.email}</p>
          </div>
        </div>

        <div className="profile-stats">
          <div className="profile-stat">
            <h2>⚡ {totalXP} XP</h2>
            <p>Total Experience</p>
          </div>

          <div className="profile-stat">
            <h2>🎮 {gamesPlayed}</h2>
            <p>Games Played</p>
          </div>
        </div>

        {error && <p>{error}</p>}

        <button onClick={() => navigate('/')}>
          Back to Home
        </button>
      </div>
    </div>
  )
}

export default Profile

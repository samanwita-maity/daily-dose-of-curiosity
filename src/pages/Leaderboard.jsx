import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../supabaseClient'
import './Leaderboard.css'

function Leaderboard() {
  const navigate = useNavigate()

  const [players, setPlayers] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [user, setUser] = useState(null)

  useEffect(() => {
    async function loadLeaderboard() {
      try {
        const {
          data: { user },
          error: authError,
        } = await supabase.auth.getUser()

        if (authError) throw authError

        setUser(user)

        if (!user) {
          setLoading(false)
          return
        }

        const { data, error: leaderboardError } =
          await supabase.rpc('get_leaderboard')

        if (leaderboardError) throw leaderboardError

        setPlayers(data || [])
      } catch (err) {
        console.error('Leaderboard error:', err)
        setError('Unable to load leaderboard. Please try again.')
      } finally {
        setLoading(false)
      }
    }

    loadLeaderboard()
  }, [])

  const getMedal = (index) => {
    if (index === 0) return '🥇'
    if (index === 1) return '🥈'
    if (index === 2) return '🥉'
    return `#${index + 1}`
  }

  if (loading) {
    return (
      <div className="leaderboard-page">
        <div className="leaderboard-card">
          <h1>🏆 Global Leaderboard</h1>
          <p className="leaderboard-loading">
            Loading Leaderboard... ⏳
          </p>
        </div>
      </div>
    )
  }

  if (!user) {
    return (
      <div className="leaderboard-page">
        <div className="leaderboard-card">
          <h1>🏆 Global Leaderboard</h1>
          <p>Please sign in to view player rankings.</p>

          <button onClick={() => navigate('/sign-in')}>
            Sign In
          </button>

          <button onClick={() => navigate('/')}>
            Back to Home
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="leaderboard-page">
      <div className="leaderboard-card">
        <h1>🏆 Global Leaderboard</h1>

        <p className="leaderboard-subtitle">
          Discover who's leading the curiosity challenge!
        </p>

        {error && <p className="leaderboard-error">{error}</p>}

        {!error && players.length === 0 && (
          <p>No players yet. Start playing to earn XP!</p>
        )}

        {!error && players.length > 0 && (
          <div className="leaderboard-table-wrapper">
            <table className="leaderboard-table">
              <thead>
                <tr>
                  <th>Rank</th>
                  <th>Player</th>
                  <th>Total XP</th>
                  <th>Games Played</th>
                </tr>
              </thead>

              <tbody>
                {players.map((player, index) => (
                  <tr
                    key={`${player.player_name}-${index}`}
                    className={index < 3 ? 'top-player' : ''}
                  >
                    <td className="leaderboard-rank">
                      {getMedal(index)}
                    </td>

                    <td>{player.player_name}</td>

                    <td className="leaderboard-xp">
                      ⚡ {Number(player.total_xp)}
                    </td>

                    <td>
                      🎮 {Number(player.games_played)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <button
          className="leaderboard-home-btn"
          onClick={() => navigate('/')}
        >
          ← Back to Home
        </button>
      </div>
    </div>
  )
}

export default Leaderboard
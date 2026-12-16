import { useState, useEffect } from 'react'
import { supabase } from './supabaseClient'
import './App.css'
import { Routes, Route, useNavigate } from 'react-router-dom'

import DailyQuiz from './pages/DailyQuiz'
import DailyFact from './pages/DailyFact'
import BrainChallenge from './pages/BrainChallenge'
import MysteryOfDay from './pages/MysteryOfDay'
import SignUp from './pages/SignUp'
import SignIn from './pages/SignIn'
import Profile from './pages/Profile'
import Leaderboard from './pages/Leaderboard'
import AdminDashboard from './pages/AdminDashboard'

function HomePage() {
  const navigate = useNavigate()
  const [user, setUser] = useState(null)

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setUser(session?.user ?? null)
    })

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null)
    })

    return () => subscription.unsubscribe()
  }, [])

  return (
    <div className="website">

      {/* NAVIGATION BAR */}
      <nav className="navbar">

        <img
          src="/ddc-logo.png"
          alt="Daily Dose of Curiosity"
          className="logo"
          style={{
            width: '75px',
            height: '75px',
            objectFit: 'contain',
          }}
        />

        <div className="nav-links">
          <a href="#home">Home</a>
          <a href="#games">Explore Games</a>
          <a href="#about">About</a>
        </div>

        <div className="auth-buttons">

          <button
            className="login-btn leaderboard-btn"
            onClick={() => navigate('/leaderboard')}
          >
            🏆 Leaderboard
          </button>

          {user ? (
            <>
              <span className="welcome-user">
                Welcome, {user.user_metadata?.full_name || user.email} 👋
              </span>

              {user.app_metadata?.role === 'admin' && (
                <button
                  className="login-btn"
                  onClick={() => navigate('/admin')}
                >
                  ⚙️ Admin Dashboard
                </button>
              )}

              <button
                className="login-btn"
                onClick={() => navigate('/profile')}
              >
                My Profile
              </button>

              <button
                className="login-btn"
                onClick={() => supabase.auth.signOut()}
              >
                Sign Out
              </button>
            </>
          ) : (
            <>
              <button
                className="login-btn"
                onClick={() => navigate('/sign-in')}
              >
                Sign In
              </button>

              <button
                className="login-btn"
                onClick={() => navigate('/sign-up')}
              >
                Sign Up
              </button>
            </>
          )}

        </div>
      </nav>

      {/* HERO SECTION */}
      <section className="hero" id="home">

        <div className="hero-content">

          <p className="welcome-text">
            WELCOME TO YOUR DAILY LEARNING ADVENTURE
          </p>

          <h1>
            Play. Discover.<span> Grow.</span>
          </h1>

          <p className="hero-description">
            Make every day more interesting! Solve puzzles, explore mysteries
            and discover something new in just 5 minutes a day.
          </p>

          <a href="#games" className="explore-btn">
            Start Exploring →
          </a>

        </div>

        <div className="hero-emoji">
          🌍✨
        </div>

      </section>

      {/* GAMES SECTION */}
      <section className="games-section" id="games">

        <div className="section-heading">
          <p>YOUR DAILY CHALLENGE</p>
          <h2>Choose Your Adventure</h2>
          <span>Learn something new while having fun!</span>
        </div>

        <div className="game-container">

          <div className="game-card quiz-card">
            <div className="game-icon">💡</div>
            <h3>Daily Quiz</h3>
            <p>
              Test your knowledge with five interesting questions every day.
            </p>
            <button onClick={() => navigate('/daily-quiz')}>
              Play Quiz →
            </button>
          </div>

          <div className="game-card brain-card">
            <div className="game-icon">🌍</div>
            <h3>Daily Fact</h3>
            <p>
              Discover fascinating facts about science, space, nature and more.
            </p>
            <button onClick={() => navigate('/daily-fact')}>
              Discover Facts →
            </button>
          </div>

          <div className="game-card challenge-card">
            <div className="game-icon">🧩</div>
            <h3>Brain Challenge</h3>
            <p>
              Challenge your logical thinking with puzzles, patterns and brain teasers.
            </p>
            <button onClick={() => navigate('/brain-challenge')}>
              Start Challenge →
            </button>
          </div>

          <div className="game-card mystery-card">
            <div className="game-icon">🔍</div>
            <h3>Mystery of the Day</h3>
            <p>
              Follow the clues, solve the mystery and uncover the truth.
            </p>
            <button onClick={() => navigate('/mystery-of-day')}>
              Solve Mystery →
            </button>
          </div>

        </div>
      </section>

      {/* ABOUT SECTION */}
      <section className="about-section" id="about">
        <h2>Learning Can Be an Adventure!</h2>
        <p>
          Daily Dose of Curiosity is a playful learning platform where
          curiosity meets fun. Spend just five minutes a day exploring,
          thinking and growing.
        </p>
      </section>

      {/* FOOTER */}
      <footer className="footer">

        <img
          src="/ddc-logo.png"
          alt="Daily Dose of Curiosity"
          style={{
            width: '100px',
            height: '100px',
            objectFit: 'contain',
          }}
        />

        <p>Play. Discover. Grow.</p>
        <p>© 2026 Daily Dose of Curiosity. All rights reserved.</p>

      </footer>

    </div>
  )
}

function App() {
  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/daily-quiz" element={<DailyQuiz />} />
      <Route path="/daily-fact" element={<DailyFact />} />
      <Route path="/brain-challenge" element={<BrainChallenge />} />
      <Route path="/mystery-of-day" element={<MysteryOfDay />} />
      <Route path="/sign-up" element={<SignUp />} />
      <Route path="/sign-in" element={<SignIn />} />
      <Route path="/profile" element={<Profile />} />
      <Route path="/leaderboard" element={<Leaderboard />} />
      <Route path="/admin" element={<AdminDashboard />} />
    </Routes>
  )
}

export default App
import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../supabaseClient'
import './DailyFact.css'

// Get today's date according to Indian Standard Time
function getIndiaDate() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date())

  const date = {}

  parts.forEach((part) => {
    date[part.type] = part.value
  })

  return `${date.year}-${date.month}-${date.day}`
}

function DailyFact() {
  const navigate = useNavigate()

  const [facts, setFacts] = useState([])
  const [currentFact, setCurrentFact] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const todayDate = new Date().toLocaleDateString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })

  const emojiMap = {
    SPACE: '🪐',
    SCIENCE: '🔬',
    ANIMALS: '🐙',
    NATURE: '🌳',
    TECHNOLOGY: '💻',
    FOOD: '🍓',
    HISTORY: '📜',
    GENERAL: '✨',
  }

  useEffect(() => {
    async function fetchFacts() {
      setLoading(true)
      setError('')

      try {
        const today = getIndiaDate()

        const { data, error } = await supabase
          .from('daily_facts')
          .select('*')
          .eq('content_date', today)
          .order('created_at', { ascending: true })

        if (error) throw error

        const formattedFacts = (data || [])
          .filter((item) => item.title && item.content)
          .map((item) => {
            const category = (item.category || 'GENERAL').toUpperCase()

            return {
              id: item.id,
              category,
              title: item.title,
              description: item.content,
              emoji: emojiMap[category] || '✨',
            }
          })

        setFacts(formattedFacts)
        setCurrentFact(0)
      } catch (error) {
        console.error('Error fetching daily facts:', error)
        setError('Unable to load today’s facts. Please try again.')
      } finally {
        setLoading(false)
      }
    }

    fetchFacts()
  }, [])

  const fact = facts[currentFact]

  async function shareFact() {
    if (!fact) return

    const shareText = `${fact.title}\n\n${fact.description}\n\n— Daily Dose of Curiosity`

    try {
      if (navigator.share) {
        await navigator.share({
          title: fact.title,
          text: shareText,
        })
      } else {
        await navigator.clipboard.writeText(shareText)
        alert('Fact copied! You can share it with your friends.')
      }
    } catch (error) {
      if (error.name !== 'AbortError') {
        console.error('Sharing failed:', error)
      }
    }
  }

  function nextFact() {
    if (facts.length === 0) return

    setCurrentFact((previous) => (previous + 1) % facts.length)
  }

  if (loading) {
    return (
      <div className="daily-fact-page">
        <div className="daily-fact-card">
          <h2>Loading today's facts... ✨</h2>
        </div>
      </div>
    )
  }

  if (error || facts.length === 0) {
    return (
      <div className="daily-fact-page">
        <div className="daily-fact-card">
          <h2>{error || 'No facts available for today!'}</h2>

          <p>
            Today's facts may not have been generated yet.
            Please check back later.
          </p>

          <button onClick={() => window.location.reload()}>
            Try Again
          </button>

          <button onClick={() => navigate('/')}>
            Back to Home
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="daily-fact-page">
      <div className="daily-fact-card">
        <span className="fact-label">✨ DAILY DOSE OF CURIOSITY</span>

        <h2 className="daily-heading">FACT OF THE DAY</h2>

        <p className="fact-date">📅 {todayDate}</p>

        <div className="fact-emoji">{fact.emoji}</div>

        <span className="fact-category">{fact.category}</span>

        <h1>{fact.title}</h1>

        <p>{fact.description}</p>

        <span className="fact-counter">
          Fact {currentFact + 1} of {facts.length}
        </span>

        <div className="fact-progress-track">
          <div
            className="fact-progress-fill"
            style={{
              width: `${((currentFact + 1) / facts.length) * 100}%`,
            }}
          ></div>
        </div>

        <button onClick={nextFact}>
          Next Fact →
        </button>

        <button onClick={shareFact} className="share-fact-btn">
          📤 Share This Fact
        </button>

        <button onClick={() => navigate('/')}>
          Back to Home
        </button>
      </div>
    </div>
  )
}

export default DailyFact
import { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../supabaseClient'
import './MysteryOfDay.css'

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

  return date.year + '-' + date.month + '-' + date.day
}

function MysteryOfDay() {
  const navigate = useNavigate()

  const [mysteries, setMysteries] = useState([])
  const [currentMystery, setCurrentMystery] = useState(0)
  const [selectedAnswer, setSelectedAnswer] = useState(null)
  const [answerCorrect, setAnswerCorrect] = useState(null)
  const [answerExplanation, setAnswerExplanation] = useState('')
  const [checkingAnswer, setCheckingAnswer] = useState(false)
  const [answerError, setAnswerError] = useState('')

  const [score, setScore] = useState(0)
  const [timeLeft, setTimeLeft] = useState(45)
  const [saveStatus, setSaveStatus] = useState('')
  const [awardedXP, setAwardedXP] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const hasSavedScore = useRef(false)

  // Fetch today's public mystery.
  // Correct answers and explanations are not downloaded.
  async function fetchMysteries() {
    setLoading(true)
    setError('')

    try {
      const today = getIndiaDate()

      const { data, error } = await supabase
        .from('daily_mystery_public')
        .select('id, title, description, options')
        .eq('content_date', today)
        .order('created_at', { ascending: true })
        .limit(1)

      if (error) throw error

      const formattedMysteries = (data || [])
        .filter((item) => (
          item.title &&
          item.description &&
          Array.isArray(item.options) &&
          item.options.length > 1
        ))
        .map((item) => ({
          id: item.id,
          title: item.title,
          story: item.description,
          question: 'What is the most likely explanation?',
          options: item.options,
        }))

      setMysteries(formattedMysteries)
      setCurrentMystery(0)
      setSelectedAnswer(null)
      setAnswerCorrect(null)
      setAnswerExplanation('')
      setCheckingAnswer(false)
      setAnswerError('')
      setTimeLeft(45)
    } catch (error) {
      console.error('Error fetching mysteries:', error)
      setError('Unable to load today’s mystery. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchMysteries()
  }, [])

  const mystery = mysteries[currentMystery]

  const isComplete =
    !loading &&
    mysteries.length > 0 &&
    currentMystery >= mysteries.length

  // Timer
  useEffect(() => {
    if (
      loading ||
      selectedAnswer !== null ||
      checkingAnswer ||
      isComplete ||
      !mystery
    ) {
      return
    }

    if (timeLeft === 0) {
      setSelectedAnswer('TIME_UP')
      setAnswerCorrect(false)
      setAnswerExplanation('Time is up! Keep investigating and stay curious.')
      return
    }

    const timer = setTimeout(() => {
      setTimeLeft((previous) => previous - 1)
    }, 1000)

    return () => clearTimeout(timer)
  }, [
    timeLeft,
    selectedAnswer,
    checkingAnswer,
    isComplete,
    loading,
    mystery,
  ])

  // Save result and receive actual XP awarded
  useEffect(() => {
    if (!isComplete || hasSavedScore.current) return

    hasSavedScore.current = true

    async function saveScore() {
      try {
        setSaveStatus('saving')
        setAwardedXP(null)

        const {
  data: { session },
  error: authError,
} = await supabase.auth.getSession()

if (authError) throw authError

if (!session?.user) {
  setSaveStatus('login')
  return
}

        const { data, error } = await supabase.rpc('save_game_score', {
          p_game_name: 'Mystery of the Day',
          p_score: score,
          p_xp_earned: score,
        })

        if (error) throw error

        const actualXP = Number(data)

        if (!Number.isFinite(actualXP)) {
          throw new Error('Invalid XP response from server.')
        }

        setAwardedXP(actualXP)
        setSaveStatus(actualXP > 0 ? 'success' : 'already-earned')
      } catch (error) {
        console.error('Mystery score saving error:', error)
        setSaveStatus('error')
      }
    }

    saveScore()
  }, [isComplete, score])

  // Verify selected option securely on the server
  async function handleAnswer(option, index) {
    if (
      selectedAnswer !== null ||
      checkingAnswer ||
      !mystery
    ) {
      return
    }

    setCheckingAnswer(true)
    setAnswerError('')

    try {
      const { data, error } = await supabase.rpc(
        'check_mystery_answer',
        {
          p_mystery_id: mystery.id,
          p_selected_index: index,
        }
      )

      if (error) throw error

      const result = data?.[0]

      if (!result) {
        throw new Error('No answer verification result received.')
      }

      const correct = result.is_correct === true

      setSelectedAnswer(option)
      setAnswerCorrect(correct)
      setAnswerExplanation(
        result.explanation || 'Keep investigating and stay curious!'
      )

      if (correct) {
        setScore((previous) => previous + 10)
      }
    } catch (error) {
      console.error('Mystery answer verification error:', error)
      setAnswerError('Unable to check your answer. Please try again.')
    } finally {
      setCheckingAnswer(false)
    }
  }

  // Move to next mystery
  function nextMystery() {
    setSelectedAnswer(null)
    setAnswerCorrect(null)
    setAnswerExplanation('')
    setAnswerError('')
    setCheckingAnswer(false)
    setTimeLeft(45)
    setCurrentMystery((previous) => previous + 1)
  }

  // Restart game
  function restartGame() {
    setCurrentMystery(0)
    setSelectedAnswer(null)
    setAnswerCorrect(null)
    setAnswerExplanation('')
    setAnswerError('')
    setCheckingAnswer(false)
    setScore(0)
    setTimeLeft(45)
    setSaveStatus('')
    setAwardedXP(null)
    hasSavedScore.current = false
  }

  // Loading screen
  if (loading) {
    return (
      <div className="mystery-page">
        <div className="mystery-content-card">
          <h2>Loading today's mystery... 🔍</h2>
        </div>
      </div>
    )
  }

  // Error or empty screen
  if (error || mysteries.length === 0) {
    return (
      <div className="mystery-page">
        <div className="mystery-content-card">
          <h2>{error || 'No mystery available for today!'}</h2>

          <p>
            Today's mystery may not have been generated yet.
            Please check back later.
          </p>

          <button onClick={fetchMysteries}>
            Try Again
          </button>

          <button onClick={() => navigate('/')}>
            Back to Home
          </button>
        </div>
      </div>
    )
  }

  // Result screen
  if (isComplete) {
    const totalXP = mysteries.length * 10
    const accuracy = Math.round((score / totalXP) * 100)

    return (
      <div className="mystery-page">
        <div className="mystery-content-card mystery-result">
          <h1>🔍 Case Closed!</h1>

          <h2>Your Score: {score} / {totalXP}</h2>

          <h3>{accuracy}% Accuracy</h3>

          <p>
            You solved {score / 10} out of {mysteries.length} mysteries!
          </p>

          <h2>
            ⭐ XP Earned: {awardedXP === null ? '...' : awardedXP}
          </h2>

          {saveStatus === 'saving' && (
            <p>Saving your score... ⏳</p>
          )}

          {saveStatus === 'success' && (
            <p>✅ Your score has been saved successfully!</p>
          )}

          {saveStatus === 'already-earned' && (
            <p>
              🌟 You have already earned today's Mystery XP.
              Play again, and come back tomorrow for more XP!
            </p>
          )}

          {saveStatus === 'login' && (
            <p>⚠️ Please sign in to save your score.</p>
          )}

          {saveStatus === 'error' && (
            <p>❌ Unable to save your score. Please try again later.</p>
          )}

          <button onClick={restartGame}>Play Again</button>

          <button onClick={() => navigate('/')}>
            Back to Home
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="mystery-page">
      <div className="mystery-content-card">

        <p className="mystery-label">
          🕵️ DAILY DOSE OF CURIOSITY
        </p>

        <h1>Mystery of the Day</h1>

        <div className={`mystery-timer ${timeLeft <= 5 ? 'timer-warning' : ''}`}>
          ⏱️ Time Left: {timeLeft}s
        </div>

        <div className="mystery-progress">
          Case {currentMystery + 1} of {mysteries.length}
        </div>

        <h2>{mystery.title}</h2>

        <p className="mystery-story">{mystery.story}</p>

        <h3>🔎 Solve the Mystery</h3>

        <h3>{mystery.question}</h3>

        <div className="mystery-options">
          {mystery.options.map((option, index) => (
            <button
              key={index}
              onClick={() => handleAnswer(option, index)}
              disabled={selectedAnswer !== null || checkingAnswer}
              className={
                selectedAnswer === option
                  ? answerCorrect
                    ? 'mystery-correct'
                    : 'mystery-wrong'
                  : ''
              }
            >
              {option}
            </button>
          ))}
        </div>

        {checkingAnswer && (
          <p>Checking your answer... ⏳</p>
        )}

        {answerError && (
          <div className="mystery-feedback">
            <p>{answerError}</p>
            <button onClick={() => {
              const index = mystery.options.indexOf(selectedAnswer)
              if (index !== -1) handleAnswer(selectedAnswer, index)
            }}>
              Try Again
            </button>
          </div>
        )}

        {selectedAnswer !== null && (
          <div className="mystery-feedback">
            <h3>
              {selectedAnswer === 'TIME_UP'
                ? "⏰ Time's up!"
                : answerCorrect
                  ? '🎉 Case Solved! +10 XP'
                  : '❌ Not Quite!'}
            </h3>

            <p>{answerExplanation}</p>

            <button onClick={nextMystery}>
              See My Result →
            </button>
          </div>
        )}

      </div>
    </div>
  )
}

export default MysteryOfDay
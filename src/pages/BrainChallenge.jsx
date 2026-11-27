import { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../supabaseClient'
import './BrainChallenge.css'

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

function BrainChallenge() {
  const navigate = useNavigate()

  const [questions, setQuestions] = useState([])
  const [currentQuestion, setCurrentQuestion] = useState(0)
  const [selectedAnswer, setSelectedAnswer] = useState(null)
  const [answerCorrect, setAnswerCorrect] = useState(null)
  const [answerExplanation, setAnswerExplanation] = useState('')
  const [checkingAnswer, setCheckingAnswer] = useState(false)
  const [answerError, setAnswerError] = useState('')
  const [pendingAnswer, setPendingAnswer] = useState(null)

  const [score, setScore] = useState(0)
  const [timeLeft, setTimeLeft] = useState(20)
  const [saveStatus, setSaveStatus] = useState('')
  const [awardedXP, setAwardedXP] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const hasSavedScore = useRef(false)
  const answerLock = useRef(false)

  // Fetch today's public brain challenges.
  // Correct answers and explanations are not downloaded.
  async function fetchQuestions() {
    setLoading(true)
    setError('')

    try {
      const today = getIndiaDate()

      const { data, error } = await supabase
        .from('daily_brain_challenges_public')
        .select('id, question, puzzle, options')
        .eq('content_date', today)
        .order('created_at', { ascending: true })

      if (error) throw error

      const formattedQuestions = (data || [])
        .filter((item) => (
          item.question &&
          item.puzzle &&
          Array.isArray(item.options) &&
          item.options.length > 1
        ))
        .map((item) => ({
          id: item.id,
          question: item.question,
          puzzle: item.puzzle,
          options: item.options,
        }))

      setQuestions(formattedQuestions)
      setCurrentQuestion(0)
      setSelectedAnswer(null)
      setAnswerCorrect(null)
      setAnswerExplanation('')
      setCheckingAnswer(false)
      setAnswerError('')
      setPendingAnswer(null)
      answerLock.current = false
      setTimeLeft(20)
    } catch (error) {
      console.error('Brain Challenge fetch error:', error)
      setError("Unable to load today's brain challenges. Please try again.")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchQuestions()
  }, [])

  const question = questions[currentQuestion]
  const totalXP = questions.length * 10

  const isComplete =
    !loading &&
    questions.length > 0 &&
    currentQuestion >= questions.length

  // Timer
  useEffect(() => {
    if (
      loading ||
      !question ||
      selectedAnswer !== null ||
      checkingAnswer ||
      isComplete
    ) {
      return
    }

    if (timeLeft === 0) {
      answerLock.current = true
      setSelectedAnswer('TIME_UP')
      setAnswerCorrect(false)
      setAnswerExplanation('Time is up! Keep practising and stay curious.')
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
    question,
  ])

  // Save score and receive actual XP awarded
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
          p_game_name: 'Brain Challenge',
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
        console.error('Brain Challenge save error:', error)
        setSaveStatus('error')
      }
    }

    saveScore()
  }, [isComplete, score])

  // Verify answer securely on the server
  async function handleAnswer(option) {
    if (
      answerLock.current ||
      selectedAnswer !== null ||
      checkingAnswer ||
      !question ||
      !option
    ) {
      return
    }

    // Lock immediately so rapid clicks cannot submit multiple answers
    // and award more than 10 points for one question.
    answerLock.current = true
    setPendingAnswer(option)
    setCheckingAnswer(true)
    setAnswerError('')

    try {
      const { data, error } = await supabase.rpc(
        'check_brain_challenge_answer',
        {
          p_challenge_id: question.id,
          p_selected_answer: option,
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
        result.explanation || 'Keep thinking and stay curious!'
      )

      if (correct) {
        // Five questions maximum, 10 points each: never exceed 50.
        setScore((previous) => Math.min(previous + 10, 50))
      }
    } catch (error) {
      console.error('Brain Challenge answer verification error:', error)
      setAnswerError('Unable to check your answer. Please try again.')
      answerLock.current = false
    } finally {
      setCheckingAnswer(false)
    }
  }

  // Move to next question
  function nextQuestion() {
    answerLock.current = false
    setPendingAnswer(null)
    setSelectedAnswer(null)
    setAnswerCorrect(null)
    setAnswerExplanation('')
    setAnswerError('')
    setCheckingAnswer(false)
    setTimeLeft(20)
    setCurrentQuestion((previous) => previous + 1)
  }

  // Restart challenge
  function restartQuiz() {
    answerLock.current = false
    setPendingAnswer(null)
    setCurrentQuestion(0)
    setSelectedAnswer(null)
    setAnswerCorrect(null)
    setAnswerExplanation('')
    setAnswerError('')
    setCheckingAnswer(false)
    setScore(0)
    setTimeLeft(20)
    setSaveStatus('')
    setAwardedXP(null)
    hasSavedScore.current = false
  }

  // Loading screen
  if (loading) {
    return (
      <div className="brain-page">
        <div className="brain-card">
          <h1>🧠 Brain Challenge</h1>
          <h2>Loading today's puzzles...</h2>
        </div>
      </div>
    )
  }

  // Error screen
  if (error) {
    return (
      <div className="brain-page">
        <div className="brain-card">
          <h1>🧠 Brain Challenge</h1>
          <p>{error}</p>

          <button onClick={fetchQuestions}>
            Try Again
          </button>

          <button onClick={() => navigate('/')}>
            Back to Home
          </button>
        </div>
      </div>
    )
  }

  // No questions available
  if (questions.length === 0) {
    return (
      <div className="brain-page">
        <div className="brain-card">
          <h1>🧠 Brain Challenge</h1>

          <h2>No puzzles available today!</h2>

          <p>
            Today's challenges may not have been generated yet.
            Please check back later.
          </p>

          <button onClick={fetchQuestions}>
            Refresh Puzzles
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
    return (
      <div className="brain-page">
        <div className="brain-card brain-result">
          <h1>🧠 Challenge Completed!</h1>

          <h2>Your Score: {score} / {totalXP}</h2>

          <h3>{totalXP > 0 ? Math.round((score / totalXP) * 100) : 0}% Accuracy</h3>

          <p>
            {score === totalXP
              ? 'Brilliant! You are a logic master! 🏆'
              : score >= totalXP * 0.6
              ? 'Great thinking! Keep challenging yourself! 🎉'
              : score >= 10
              ? 'Good effort! Practice makes your brain stronger! 💜'
              : 'Keep trying! Every puzzle makes you smarter! 🌱'}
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
              🌟 You have already earned today's Brain Challenge XP.
              Play again, and come back tomorrow for more XP!
            </p>
          )}

          {saveStatus === 'login' && (
            <p>⚠️ Please sign in to save your score.</p>
          )}

          {saveStatus === 'error' && (
            <p>❌ Unable to save your score. Please try again later.</p>
          )}

          <button onClick={restartQuiz}>
            Play Again
          </button>

          <button onClick={() => navigate('/')}>
            Back to Home
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="brain-page">
      <div className="brain-card">

        <span className="brain-label">
          🧩 DAILY DOSE OF CURIOSITY
        </span>

        <h1>Brain Challenge</h1>

        <p className="brain-subtitle">
          Think. Solve. Sharpen your mind!
        </p>

        <div className="brain-progress-info">
          <span>
            Question {currentQuestion + 1} of {questions.length}
          </span>

          <span>
            {Math.round(
              ((currentQuestion + 1) / questions.length) * 100
            )}%
          </span>
        </div>

        <div className="brain-progress-track">
          <div
            className="brain-progress-fill"
            style={{
              width: `${
                ((currentQuestion + 1) / questions.length) * 100
              }%`,
            }}
          ></div>
        </div>

        <div className="brain-timer">
          <span>⏱️ Time Remaining</span>

          <strong className={timeLeft <= 5 ? 'brain-timer-warning' : ''}>
            {timeLeft}s
          </strong>
        </div>

        <h2>{question.question}</h2>

        <div className="brain-puzzle">
          {question.puzzle}
        </div>

        <div className="brain-options">
          {question.options.map((option, index) => (
            <button
              key={`${question.id}-${index}`}
              className={
                selectedAnswer === null
                  ? ''
                  : selectedAnswer === option
                    ? answerCorrect
                      ? 'brain-correct'
                      : 'brain-wrong'
                    : ''
              }
              onClick={() => handleAnswer(option)}
              disabled={selectedAnswer !== null || checkingAnswer}
            >
              {option}
            </button>
          ))}
        </div>

        {checkingAnswer && (
          <p>Checking your answer... ⏳</p>
        )}

        {answerError && (
          <div className="brain-feedback">
            <p>{answerError}</p>
            <button
              onClick={() => pendingAnswer && handleAnswer(pendingAnswer)}
              disabled={!pendingAnswer || checkingAnswer}
            >
              Try Again
            </button>
          </div>
        )}

        {selectedAnswer !== null && (
          <div className="brain-feedback">
            <h3>
              {selectedAnswer === 'TIME_UP'
                ? "Time's up! ⏰"
                : answerCorrect
                  ? 'Correct! 🎉'
                  : 'Not quite! Keep thinking 💡'}
            </h3>

            <p>{answerExplanation}</p>

            <button onClick={nextQuestion}>
              {currentQuestion === questions.length - 1
                ? 'See Results →'
                : 'Next Question →'}
            </button>
          </div>
        )}

      </div>
    </div>
  )
}

export default BrainChallenge
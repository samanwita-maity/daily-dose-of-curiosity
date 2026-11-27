import { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../supabaseClient'
import './DailyQuiz.css'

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

function DailyQuiz() {
  const navigate = useNavigate()

  const [questions, setQuestions] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')

  const [currentQuestion, setCurrentQuestion] = useState(0)
  const [selectedAnswer, setSelectedAnswer] = useState(null)
  const [selectedAnswerIndex, setSelectedAnswerIndex] = useState(null)
  const [answerResult, setAnswerResult] = useState(null)

  const [checkingAnswer, setCheckingAnswer] = useState(false)
  const [verificationError, setVerificationError] = useState('')

  const [score, setScore] = useState(0)
  const [timeLeft, setTimeLeft] = useState(15)

  const [saveStatus, setSaveStatus] = useState('')
  const [awardedXP, setAwardedXP] = useState(null)

  const scoreSaveStarted = useRef(false)

  // Fetch today's questions without downloading correct answers
  async function fetchQuestions() {
    setLoading(true)
    setLoadError('')

    try {
      const today = getIndiaDate()

      const { data, error } = await supabase
        .from('daily_quiz_public')
        .select('id, question, options, created_at, content_date')
        .eq('content_date', today)
        .order('created_at', { ascending: true })

      if (error) throw error

      const formattedQuestions = (data || [])
        .filter((item) => {
          return (
            item.question &&
            Array.isArray(item.options) &&
            item.options.length > 1
          )
        })
        .map((item) => ({
          id: item.id,
          question: item.question,
          options: item.options,
        }))

      setQuestions(formattedQuestions)
    } catch (error) {
      console.error('Error fetching quiz questions:', error)
      setLoadError("Unable to load today's quiz. Please try again.")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchQuestions()
  }, [])

  const isQuizComplete =
    !loading &&
    questions.length > 0 &&
    currentQuestion >= questions.length

  const question = questions[currentQuestion]
  const totalXP = questions.length * 10

  // Verify the selected answer securely through Supabase
  async function verifyAnswer(optionIndex) {
    if (!question) return

    setCheckingAnswer(true)
    setVerificationError('')
    setAnswerResult(null)

    try {
      const { data, error } = await supabase.rpc(
        'check_daily_quiz_answer',
        {
          p_question_id: question.id,
          p_selected_index: optionIndex,
        },
      )

      if (error) throw error

      const result = Array.isArray(data) ? data[0] : data

      if (!result || typeof result.is_correct !== 'boolean') {
        throw new Error('Invalid answer verification response.')
      }

      setAnswerResult({
        isCorrect: result.is_correct,
        explanation:
          result.explanation || 'Keep learning and stay curious!',
        correctOptionIndex: result.correct_option_index ?? null,
      })

      if (result.is_correct) {
        setScore((previousScore) => previousScore + 10)
      }
    } catch (error) {
      console.error('Answer verification failed:', error)

      setVerificationError(
        'Unable to verify your answer. Please try again.',
      )
    } finally {
      setCheckingAnswer(false)
    }
  }

  // Countdown timer
  useEffect(() => {
    if (
      loading ||
      !question ||
      selectedAnswer !== null ||
      isQuizComplete
    ) {
      return
    }

    if (timeLeft === 0) {
      setSelectedAnswer('TIME_UP')
      return
    }

    const timer = setTimeout(() => {
      setTimeLeft((previousTime) => previousTime - 1)
    }, 1000)

    return () => clearTimeout(timer)
  }, [timeLeft, selectedAnswer, isQuizComplete, loading, question])

  // Save completed quiz result and receive actual XP awarded
    // Save completed quiz result and receive actual XP awarded
  useEffect(() => {
    if (!isQuizComplete || scoreSaveStarted.current) return

    scoreSaveStarted.current = true

    async function saveScore() {
      try {
        setSaveStatus('Checking your login...')
        setAwardedXP(null)

        // Check whether a valid login session exists
        const {
          data: { session },
          error: sessionError,
        } = await supabase.auth.getSession()

        if (sessionError) throw sessionError

        // Guest mode: show the score and XP, but do not save them
        if (!session?.user) {
          setAwardedXP(score)
          setSaveStatus(
            'You are playing as a guest. Sign in to save your score and XP! 💜',
          )
          return
        }

        // Logged-in user: save the result to Supabase
        setSaveStatus('Saving your score...')

        const { data, error } = await supabase.rpc(
          'save_game_score',
          {
            p_game_name: 'Daily Quiz',
            p_score: score,
            p_xp_earned: score,
          },
        )

        if (error) throw error

        const actualXP = Number(data)

        if (!Number.isFinite(actualXP)) {
          throw new Error('Invalid XP response from server.')
        }

        setAwardedXP(actualXP)

        if (actualXP > 0) {
          setSaveStatus(
            'Your score has been saved successfully! 🎉',
          )
        } else {
          setSaveStatus(
            'You have already earned today’s Daily Quiz XP. Try again tomorrow! 🌟',
          )
        }
      } catch (error) {
        console.error('Error saving quiz score:', error)

        setSaveStatus(
          'Could not save your score. Please try again later.',
        )
      }
    }

    saveScore()
  }, [isQuizComplete, score])

  // Handle answer selection
  function handleAnswer(option, index) {
    if (selectedAnswer !== null || !question) return

    setSelectedAnswer(option)
    setSelectedAnswerIndex(index)

    verifyAnswer(index)
  }

  // Retry verification if the network fails
  function retryVerification() {
    if (selectedAnswerIndex === null) return

    verifyAnswer(selectedAnswerIndex)
  }

  // Move to the next question
  function nextQuestion() {
    setSelectedAnswer(null)
    setSelectedAnswerIndex(null)
    setAnswerResult(null)
    setVerificationError('')
    setTimeLeft(15)

    setCurrentQuestion((previousQuestion) => previousQuestion + 1)
  }

  // Restart the quiz
  function restartQuiz() {
    scoreSaveStarted.current = false

    setCurrentQuestion(0)
    setSelectedAnswer(null)
    setSelectedAnswerIndex(null)
    setAnswerResult(null)

    setCheckingAnswer(false)
    setVerificationError('')

    setScore(0)
    setTimeLeft(15)

    setSaveStatus('')
    setAwardedXP(null)
  }

  // Loading screen
  if (loading) {
    return (
      <div className="quiz-page">
        <div className="quiz-content">
          <h1>🧠 Daily Quiz</h1>
          <h2>Loading today's questions...</h2>
        </div>
      </div>
    )
  }

  // Error screen
  if (loadError) {
    return (
      <div className="quiz-page">
        <div className="quiz-content">
          <h1>🧠 Daily Quiz</h1>
          <p>{loadError}</p>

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
      <div className="quiz-page">
        <div className="quiz-content">
          <h1>🧠 Daily Quiz</h1>
          <h2>No questions available today!</h2>

          <p>
            Please check back later. Today's quiz may not have been generated yet.
          </p>

          <button onClick={fetchQuestions}>
            Refresh Questions
          </button>

          <button onClick={() => navigate('/')}>
            Back to Home
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="quiz-page">
      {isQuizComplete ? (
        <div className="quiz-result">
          <h1>🎉 Quiz Completed!</h1>

          <h2>
            Your Score: {score} / {totalXP}
          </h2>

          <h3>
            {Math.round((score / totalXP) * 100)}% Accuracy
          </h3>

          <p>
            {score === totalXP
              ? "Perfect score! You're amazing! 🌟"
              : score >= totalXP * 0.6
                ? 'Great work! You know your stuff! 🎉'
                : score >= 10
                  ? 'Good effort! Keep learning! 💜'
                  : "Don't give up! Every attempt helps you grow! 🌱"}
          </p>

          <h2>
            ⭐ XP Earned: {awardedXP === null ? '...' : awardedXP}
          </h2>

          {saveStatus && <p>{saveStatus}</p>}

          <button onClick={restartQuiz}>
            Play Again
          </button>

          <button onClick={() => navigate('/')}>
            Back to Home
          </button>
        </div>
      ) : (
        <div className="quiz-content">
          <h1>🧠 Daily Quiz</h1>

          <div className="quiz-progress">
            <div className="quiz-progress-info">
              <span>
                Question {currentQuestion + 1} of {questions.length}
              </span>

              <span>
                {Math.round(
                  ((currentQuestion + 1) / questions.length) * 100,
                )}%
              </span>
            </div>

            <div className="quiz-progress-track">
              <div
                className="quiz-progress-fill"
                style={{
                  width: `${
                    ((currentQuestion + 1) / questions.length) * 100
                  }%`,
                }}
              ></div>
            </div>
          </div>

          <div className="quiz-timer">
            <span>⏱️ Time Remaining</span>

            <strong className={timeLeft <= 5 ? 'timer-warning' : ''}>
              {timeLeft}s
            </strong>
          </div>

          <h2>{question.question}</h2>

          <div className="options">
            {question.options.map((option, index) => (
              <button
                key={`${question.id}-${index}`}
                className={
                  selectedAnswer === null
                    ? ''
                    : answerResult?.correctOptionIndex === index
                      ? 'correct-answer'
                      : selectedAnswerIndex === index &&
                          answerResult?.isCorrect === false
                        ? 'wrong-answer'
                        : ''
                }
                onClick={() => handleAnswer(option, index)}
                disabled={selectedAnswer !== null || checkingAnswer}
              >
                {option}
              </button>
            ))}
          </div>

          {selectedAnswer !== null && (
            <div className="feedback">
              {selectedAnswer === 'TIME_UP' ? (
                <>
                  <h3>Time's up! ⏰</h3>

                  <button onClick={nextQuestion}>
                    Next Question →
                  </button>
                </>
              ) : checkingAnswer ? (
                <h3>Checking your answer...</h3>
              ) : verificationError ? (
                <>
                  <h3>Answer verification failed ⚠️</h3>

                  <p>{verificationError}</p>

                  <button onClick={retryVerification}>
                    Retry Verification
                  </button>
                </>
              ) : answerResult ? (
                <>
                  <h3>
                    {answerResult.isCorrect
                      ? 'Correct! 🎉'
                      : 'Not quite! Keep learning 💡'}
                  </h3>

                  <p>{answerResult.explanation}</p>

                  <button onClick={nextQuestion}>
                    {currentQuestion === questions.length - 1
                      ? 'See Results →'
                      : 'Next Question →'}
                  </button>
                </>
              ) : null}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export default DailyQuiz
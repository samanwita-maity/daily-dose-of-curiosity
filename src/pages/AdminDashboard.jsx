
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../supabaseClient'
import './AdminDashboard.css'

const sections = {
  quiz: {
    table: 'quiz_questions',
    label: 'Quiz Questions',
    fields: ['question', 'options', 'correct_answer', 'explanation'],
  },
  facts: {
    table: 'daily_facts',
    label: 'Daily Facts',
    fields: ['title', 'content', 'category'],
  },
  mysteries: {
    table: 'mysteries',
    label: 'Mysteries',
    fields: [
      'title',
      'description',
      'options',
      'correct_answer',
      'explanation',
    ],
  },
}

const emptyForm = {
  title: '',
  question: '',
  description: '',
  content: '',
  category: 'General',
  options: '',
  correct_answer: '0',
  explanation: '',
}

function AdminDashboard() {
  const navigate = useNavigate()

  const [activeTab, setActiveTab] = useState('quiz')
  const [items, setItems] = useState([])
  const [form, setForm] = useState(emptyForm)
  const [editingId, setEditingId] = useState(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const [isAdmin, setIsAdmin] = useState(false)

  const currentSection = sections[activeTab]

  useEffect(() => {
    checkAdmin()
  }, [])

  useEffect(() => {
    if (isAdmin) fetchItems()
  }, [activeTab, isAdmin])

  async function checkAdmin() {
    const { data, error } = await supabase.auth.getUser()

    if (error || !data.user) {
      navigate('/signin')
      return
    }

    if (data.user.app_metadata?.role !== 'admin') {
      setMessage('Access denied. Admin permission is required.')
      setLoading(false)
      return
    }

    setIsAdmin(true)
  }

  async function fetchItems() {
    setLoading(true)
    setMessage('')

    const { data, error } = await supabase
      .from(currentSection.table)
      .select('*')
      .order('created_at', { ascending: false })

    if (error) {
      setMessage(error.message)
      setItems([])
    } else {
      setItems(data || [])
    }

    setLoading(false)
  }

  function handleChange(event) {
    const { name, value } = event.target
    setForm((previous) => ({ ...previous, [name]: value }))
  }

  function resetForm() {
    setForm(emptyForm)
    setEditingId(null)
  }

  async function handleSubmit(event) {
    event.preventDefault()
    setSaving(true)
    setMessage('')

    const payload = {}

    currentSection.fields.forEach((field) => {
      if (field === 'options') {
        payload.options = form.options
          .split('\n')
          .map((option) => option.trim())
          .filter(Boolean)
      } else if (field === 'correct_answer') {
        payload.correct_answer = Number(form.correct_answer)
      } else {
        payload[field] = form[field].trim()
      }
    })

    if (payload.options && payload.options.length < 2) {
      setMessage('Please enter at least two options.')
      setSaving(false)
      return
    }

    if (
      payload.correct_answer !== undefined &&
      (!Number.isInteger(payload.correct_answer) ||
        payload.correct_answer < 0 ||
        payload.correct_answer >= (payload.options?.length || 0))
    ) {
      setMessage('Correct answer index must match an available option.')
      setSaving(false)
      return
    }

    const query = editingId
      ? supabase
          .from(currentSection.table)
          .update(payload)
          .eq('id', editingId)
      : supabase.from(currentSection.table).insert(payload)

    const { error } = await query

    if (error) {
      setMessage(error.message)
    } else {
      setMessage(editingId ? 'Content updated successfully!' : 'Content added successfully!')
      resetForm()
      await fetchItems()
    }

    setSaving(false)
  }

  function handleEdit(item) {
    setEditingId(item.id)

    setForm({
      title: item.title || '',
      question: item.question || '',
      description: item.description || '',
      content: item.content || '',
      category: item.category || 'General',
      options: Array.isArray(item.options) ? item.options.join('\n') : '',
      correct_answer: String(item.correct_answer ?? 0),
      explanation: item.explanation || '',
    })

    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function handleDelete(id) {
    const confirmed = window.confirm(
      'Are you sure you want to delete this content? This cannot be undone.'
    )

    if (!confirmed) return

    const { error } = await supabase
      .from(currentSection.table)
      .delete()
      .eq('id', id)

    if (error) {
      setMessage(error.message)
    } else {
      setMessage('Content deleted successfully!')
      if (editingId === id) resetForm()
      fetchItems()
    }
  }

  if (loading && !isAdmin) {
    return <div className="admin-loading">Checking admin access...</div>
  }

  if (!isAdmin) {
    return (
      <div className="admin-access-denied">
        <h2>Access Denied</h2>
        <p>{message || 'You do not have permission to view this page.'}</p>
        <button onClick={() => navigate('/')}>Back to Home</button>
      </div>
    )
  }

  return (
    <main className="admin-dashboard">
      <header className="admin-header">
        <div>
          <span className="admin-tag">ADMIN PANEL</span>
          <h1>Content Dashboard</h1>
          <p>Manage the content of Daily Dose of Curiosity.</p>
        </div>

        <button className="admin-home-btn" onClick={() => navigate('/')}>
          ← Back to Home
        </button>
      </header>

      <nav className="admin-tabs">
        {Object.entries(sections).map(([key, section]) => (
          <button
            key={key}
            className={activeTab === key ? 'active' : ''}
            onClick={() => {
              setActiveTab(key)
              resetForm()
            }}
          >
            {section.label}
          </button>
        ))}
      </nav>

      <section className="admin-form-card">
        <h2>{editingId ? 'Edit Content' : `Add ${currentSection.label}`}</h2>

        <form onSubmit={handleSubmit}>
          {activeTab === 'quiz' && (
            <>
              <label>Question</label>
              <textarea
                name="question"
                value={form.question}
                onChange={handleChange}
                required
                placeholder="Enter your quiz question"
              />
            </>
          )}

          {activeTab === 'facts' && (
            <>
              <label>Fact Title</label>
              <input
                name="title"
                value={form.title}
                onChange={handleChange}
                required
                placeholder="Enter fact title"
              />

              <label>Fact Content</label>
              <textarea
                name="content"
                value={form.content}
                onChange={handleChange}
                required
                placeholder="Write the interesting fact"
              />

              <label>Category</label>
              <input
                name="category"
                value={form.category}
                onChange={handleChange}
                placeholder="Science, History, Space..."
              />
            </>
          )}

          {activeTab === 'mysteries' && (
            <>
              <label>Mystery Title</label>
              <input
                name="title"
                value={form.title}
                onChange={handleChange}
                required
                placeholder="Enter mystery title"
              />

              <label>Mystery Description</label>
              <textarea
                name="description"
                value={form.description}
                onChange={handleChange}
                required
                placeholder="Describe the mystery"
              />
            </>
          )}

          {(activeTab === 'quiz' || activeTab === 'mysteries') && (
            <>
              <label>Answer Options (one per line)</label>
              <textarea
                name="options"
                value={form.options}
                onChange={handleChange}
                required
                placeholder={'First option\nSecond option\nThird option\nFourth option'}
              />

              <label>Correct Answer Index (starting from 0)</label>
              <input
                type="number"
                name="correct_answer"
                value={form.correct_answer}
                onChange={handleChange}
                min="0"
                required
              />

              <small>
                Example: 0 = first option, 1 = second option, 2 = third option.
              </small>

              <label>Explanation</label>
              <textarea
                name="explanation"
                value={form.explanation}
                onChange={handleChange}
                required
                placeholder="Explain the correct answer"
              />
            </>
          )}

          <div className="admin-form-actions">
            <button type="submit" disabled={saving}>
              {saving ? 'Saving...' : editingId ? 'Update Content' : 'Add Content'}
            </button>

            {editingId && (
              <button type="button" className="cancel-btn" onClick={resetForm}>
                Cancel Edit
              </button>
            )}
          </div>
        </form>

        {message && <p className="admin-message">{message}</p>}
      </section>

      <section className="admin-content-list">
        <div className="admin-list-heading">
          <h2>Existing {currentSection.label}</h2>
          <button onClick={fetchItems}>↻ Refresh</button>
        </div>

        {loading ? (
          <p>Loading content...</p>
        ) : items.length === 0 ? (
          <p className="admin-empty">No content added yet.</p>
        ) : (
          items.map((item) => (
            <article className="admin-item" key={item.id}>
              <div>
                <h3>
                  {item.question || item.title}
                </h3>

                {item.content && <p>{item.content}</p>}
                {item.description && <p>{item.description}</p>}
                {item.category && <small>Category: {item.category}</small>}
                {item.options && (
                  <small>
                    {item.options.length} options · Correct option: {item.correct_answer + 1}
                  </small>
                )}
              </div>

              <div className="admin-item-actions">
                <button onClick={() => handleEdit(item)}>Edit</button>
                <button className="delete-btn" onClick={() => handleDelete(item.id)}>
                  Delete
                </button>
              </div>
            </article>
          ))
        )}
      </section>
    </main>
  )
}

export default AdminDashboard

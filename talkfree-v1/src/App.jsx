import { useEffect, useRef, useState } from 'react'
import { supabase } from './supabase'
import { Voice } from './voice'
import { unlockSound, playPing } from './sound'

const THEMES = [
  ['light', 'Light', '#ffffff'],
  ['dark', 'Dark', '#161922'],
  ['wheat', 'Wheat', '#e6d3a3'],
]
const CAPS = [['2', '2 people'], ['3', '3 people'], ['4', '4 people'], ['5', '5 people'], ['6', '6 people'], ['10', '10 people'], ['0', 'Unlimited']]

const ICONS = {
  mic: <><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></>,
  micOff: <><path d="M3 3l18 18" /><path d="M9 9v2a3 3 0 0 0 5 2.1M15 9.3V6a3 3 0 0 0-5.9-.8M5 11a7 7 0 0 0 11.5 5.3M19 11a7 7 0 0 1-.6 2.8M12 18v3" /></>,
  send: <path d="M22 2 11 13M22 2l-7 20-4-9-9-4 20-7Z" />,
  users: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14.5a6.5 6.5 0 0 1 3.5 5.5" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  refresh: <path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7" />,
  back: <path d="M15 18l-6-6 6-6" />,
  chat: <path d="M21 12a8 8 0 0 1-11.6 7.1L3 21l1.9-5.4A8 8 0 1 1 21 12Z" />,
  ban: <><circle cx="12" cy="12" r="9" /><path d="M5.6 5.6l12.8 12.8" /></>,
  shield: <path d="M12 3l8 3v6c0 4.5-3.2 8-8 9-4.8-1-8-4.5-8-9V6l8-3Z" />,
  logout: <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" />,
  bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.7 21a2 2 0 0 1-3.4 0" /></>,
  bellOff: <><path d="M13.7 21a2 2 0 0 1-3.4 0M18.6 13A17 17 0 0 1 18 8a6 6 0 0 0-9.3-5M6.3 6.3A6 6 0 0 0 6 8c0 7-3 9-3 9h14" /><path d="M3 3l18 18" /></>,
  reply: <><path d="M9 14 4 9l5-5" /><path d="M20 20v-7a4 4 0 0 0-4-4H4" /></>,
  trash: <path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 11v5M14 11v5" />,
  x: <path d="M18 6 6 18M6 6l12 12" />,
}
function Icon({ n, size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ICONS[n]}
    </svg>
  )
}

function Avatar({ name, size = 36 }) {
  let h = 0
  for (const c of name || '?') h = (h * 31 + c.charCodeAt(0)) % 360
  return (
    <span className="avatar" style={{ width: size, height: size, background: `hsl(${h} 55% 52%)`, fontSize: size * 0.42 }}>
      {(name || '?').trim().charAt(0).toUpperCase()}
    </span>
  )
}

function ThemePicker({ theme, setTheme }) {
  return (
    <div className="themes" role="group" aria-label="Theme">
      {THEMES.map(([id, label, color]) => (
        <button key={id} className={theme === id ? 'on' : ''} onClick={() => setTheme(id)} title={label + ' theme'}>
          <span className="sw" style={{ background: color }} />
          <span className="lbl">{label}</span>
        </button>
      ))}
    </div>
  )
}

function Logo() {
  return (
    <div className="logo">
      <span className="logo-mark"><Icon n="mic" size={18} /></span>
      <span>TalkSpace</span>
    </div>
  )
}

export default function App() {
  const [session, setSession] = useState(undefined)
  const [nick, setNick] = useState(() => localStorage.getItem('nick') || '')
  const [room, setRoom] = useState(null)
  const [theme, setTheme] = useState(() => document.documentElement.dataset.theme || 'dark')
  const [toast, setToast] = useState('')
  const timer = useRef()

  const notify = (msg) => {
    setToast(msg)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setToast(''), 4500)
  }

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    try { localStorage.setItem('theme', theme) } catch {}
  }, [theme])

  useEffect(() => {
    // browsers only allow notification sounds after the first click/keypress
    const u = () => unlockSound()
    window.addEventListener('pointerdown', u, { once: true })
    window.addEventListener('keydown', u, { once: true })
    return () => { window.removeEventListener('pointerdown', u); window.removeEventListener('keydown', u) }
  }, [])

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  async function enter(name) {
    if (!session) {
      const { error } = await supabase.auth.signInAnonymously()
      if (error) return notify(error.message)
    }
    localStorage.setItem('nick', name)
    setNick(name)
  }

  let view
  if (session === undefined) view = <div className="center muted">Loading…</div>
  else if (!session || !nick) view = <Welcome defaultNick={nick} onDone={enter} theme={theme} setTheme={setTheme} />
  else if (room) view = <Room room={room} me={session.user.id} nick={nick} onExit={() => setRoom(null)} notify={notify} theme={theme} setTheme={setTheme} />
  else view = <Lobby nick={nick} onRename={() => setNick('')} onOpen={setRoom} notify={notify} theme={theme} setTheme={setTheme} />

  return (
    <>
      {view}
      {toast && <div className="toast" role="status">{toast}</div>}
    </>
  )
}

function Welcome({ defaultNick, onDone, theme, setTheme }) {
  const [name, setName] = useState(defaultNick)
  return (
    <div className="center welcome">
      <div className="corner"><ThemePicker theme={theme} setTheme={setTheme} /></div>
      <form className="card hero" onSubmit={(e) => { e.preventDefault(); name.trim() && onDone(name.trim()) }}>
        <Logo />
        <h1>Talk to anyone,<br />right now.</h1>
        <p className="muted">Hop into a room and chat or talk with people. No sign-up needed.</p>
        <input autoFocus maxLength={24} placeholder="Pick a nickname" value={name} onChange={(e) => setName(e.target.value)} />
        <button className="btn primary lg">Enter TalkSpace</button>
      </form>
    </div>
  )
}

function Lobby({ nick, onRename, onOpen, notify, theme, setTheme }) {
  const [rooms, setRooms] = useState(null)
  const [name, setName] = useState('')
  const [topic, setTopic] = useState('')
  const [cap, setCap] = useState('0')
  const [busy, setBusy] = useState(false)

  const load = async () => {
    const { data } = await supabase.from('rooms').select('*, members(count)').order('created_at', { ascending: false })
    setRooms(data || [])
  }
  useEffect(() => {
    load()
    const t = setInterval(load, 10000)
    return () => clearInterval(t)
  }, [])

  const count = (r) => r.members?.[0]?.count ?? 0
  const isFull = (r) => r.max_members && count(r) >= r.max_members

  async function join(r) {
    const { error } = await supabase.rpc('join_room', { rid: r.id, nick })
    if (error) { notify(error.message); load() }
    else onOpen(r)
  }
  async function create(e) {
    e.preventDefault()
    if (!name.trim() || busy) return
    setBusy(true)
    const { data, error } = await supabase.from('rooms')
      .insert({ name: name.trim(), topic: topic.trim(), max_members: Number(cap) || null })
      .select().single()
    setBusy(false)
    if (error) return notify(error.message)
    await join(data)
  }

  return (
    <div className="page">
      <header className="topbar">
        <Logo />
        <div className="topbar-r">
          <button className="chip" onClick={onRename} title="Change nickname"><Avatar name={nick} size={22} /> {nick}</button>
          <ThemePicker theme={theme} setTheme={setTheme} />
        </div>
      </header>

      <form className="card create" onSubmit={create}>
        <h2>Start a room</h2>
        <div className="create-grid">
          <input maxLength={60} placeholder="Room name" value={name} onChange={(e) => setName(e.target.value)} />
          <input maxLength={120} placeholder="Topic (optional)" value={topic} onChange={(e) => setTopic(e.target.value)} />
          <label className="field">
            <span>Max people</span>
            <select value={cap} onChange={(e) => setCap(e.target.value)}>
              {CAPS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>
          <button className="btn primary" disabled={busy || !name.trim()}><Icon n="plus" /> Create room</button>
        </div>
      </form>

      <div className="section-head">
        <h2>Open rooms</h2>
        <button className="btn ghost sm" onClick={load}><Icon n="refresh" size={16} /> Refresh</button>
      </div>

      {rooms === null && <p className="muted">Loading rooms…</p>}
      {rooms?.length === 0 && (
        <div className="empty card"><Icon n="chat" size={28} /><p>No rooms yet.<br />Be the first to start one.</p></div>
      )}
      <div className="grid">
        {rooms?.map((r) => {
          const n = count(r)
          const full = isFull(r)
          return (
            <div key={r.id} className="card rcard">
              <div className="rcard-top">
                <h3>{r.name}</h3>
                <span className={'pill' + (full ? ' full' : '')}>{full ? 'Full' : r.max_members ? 'Open' : 'Open · No limit'}</span>
              </div>
              <p className="muted rtopic">{r.topic || 'Come say hi 👋'}</p>
              <div className="cap">
                <div className="cap-row"><Icon n="users" size={15} /> {n}{r.max_members ? ` / ${r.max_members}` : ''} inside</div>
                {r.max_members && <div className="bar"><i style={{ width: Math.min(100, (n / r.max_members) * 100) + '%' }} /></div>}
              </div>
              <button className={'btn ' + (full ? 'soft' : 'primary')} disabled={full} onClick={() => join(r)}>
                {full ? 'Room full' : 'Join room'}
              </button>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function Room({ room, me, nick, onExit, notify, theme, setTheme }) {
  const [members, setMembers] = useState([])
  const [messages, setMessages] = useState([])
  const [text, setText] = useState('')
  const [myRole, setMyRole] = useState('member')
  const [voiceState, setVoiceState] = useState({})
  const [mics, setMics] = useState([])
  const [micId, setMicId] = useState('')
  const [level, setLevel] = useState(0)
  const [peerState, setPeerState] = useState({})
  const [blocked, setBlocked] = useState(false)
  const [heard, setHeard] = useState(false)
  const [quiet, setQuiet] = useState(false)
  const [selected, setSelected] = useState(null)
  const [replyTo, setReplyTo] = useState(null)
  const [unread, setUnread] = useState(0)
  const [soundOn, setSoundOn] = useState(() => localStorage.getItem('sound') !== 'off')
  const tabRef = useRef('chat')
  const soundRef = useRef(true)
  const inputRef = useRef(null)
  const [tab, setTab] = useState('chat')
  const voiceRef = useRef(null)
  const endRef = useRef(null)

  useEffect(() => {
    let alive = true
    let wasMember = false

    const loadMembers = async () => {
      const { data } = await supabase.from('members').select('*').eq('room_id', room.id).order('joined_at')
      if (!alive || !data) return
      setMembers(data)
      const mine = data.find((m) => m.user_id === me)
      if (mine) { wasMember = true; setMyRole(mine.role) }
      else if (wasMember) { notify('You were removed from this room.'); onExit() }
    }
    const loadMessages = async () => {
      const { data } = await supabase.from('messages').select('*').eq('room_id', room.id).order('created_at', { ascending: false }).limit(100)
      if (alive && data) setMessages(data.reverse())
    }
    loadMembers(); loadMessages()

    const ch = supabase.channel(`room-db:${room.id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `room_id=eq.${room.id}` }, (p) => {
        setMessages((m) => (m.some((x) => x.id === p.new.id) ? m : [...m, p.new]))
        if (p.new.user_id !== me) {
          const away = document.hidden || !document.hasFocus() || tabRef.current === 'people'
          if (away && soundRef.current) playPing()
          if (document.hidden || !document.hasFocus()) setUnread((u) => u + 1)
        }
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'messages', filter: `room_id=eq.${room.id}` },
        (p) => setMessages((m) => m.map((x) => (x.id === p.new.id ? p.new : x))))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'members', filter: `room_id=eq.${room.id}` }, loadMembers)
      .subscribe()

    const voice = new Voice(room.id, me, nick, setVoiceState)
    voice.onLevel = (v) => { setLevel(v); if (v > 0.03) setHeard(true) }
    voice.onPeers = setPeerState
    voice.onBlocked = setBlocked
    voiceRef.current = voice
    voice.start()

    // heartbeat: rooms with nobody present for 30 min are deleted automatically
    const beat = () => supabase.rpc('touch_room', { rid: room.id })
    beat()
    const hb = setInterval(beat, 120000)

    return () => { alive = false; clearInterval(hb); supabase.removeChannel(ch); voice.stop() }
  }, [room.id])

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth' }) }, [messages, tab])

  async function send(e) {
    e.preventDefault()
    const body = text.trim()
    if (!body) return
    setText('')
    const reply_to = replyTo?.id ?? null
    setReplyTo(null)
    const { error } = await supabase.from('messages').insert({ room_id: room.id, body, reply_to })
    if (error) notify(error.message)
  }
  async function kick(m) {
    if (!confirm(`Remove ${m.nickname} from this room? They cannot rejoin.`)) return
    const { error } = await supabase.rpc('kick_member', { rid: room.id, uid: m.user_id })
    if (error) notify(error.message)
  }
  async function toggleMod(m) {
    const { error } = await supabase.rpc('set_mod', { rid: room.id, uid: m.user_id, make: m.role !== 'mod' })
    if (error) notify(error.message)
  }
  async function leave() {
    if (myRole === 'owner') {
      if (!confirm('Close this room for everyone?')) return
      await supabase.from('rooms').delete().eq('id', room.id)
    } else {
      await supabase.from('members').delete().eq('room_id', room.id).eq('user_id', me)
    }
    onExit()
  }

  tabRef.current = tab
  soundRef.current = soundOn
  useEffect(() => { localStorage.setItem('sound', soundOn ? 'on' : 'off') }, [soundOn])
  useEffect(() => { document.title = unread ? `(${unread}) New message · TalkSpace` : 'TalkSpace' }, [unread])
  useEffect(() => {
    const clear = () => { if (!document.hidden && document.hasFocus()) setUnread(0) }
    document.addEventListener('visibilitychange', clear)
    window.addEventListener('focus', clear)
    return () => {
      document.removeEventListener('visibilitychange', clear)
      window.removeEventListener('focus', clear)
      document.title = 'TalkSpace'
    }
  }, [])

  const roleOf = (uid) => members.find((x) => x.user_id === uid)?.role
  const canDelete = (m) => m.user_id === me || myRole === 'owner' || (myRole === 'mod' && roleOf(m.user_id) !== 'owner')
  function startReply(m) { setReplyTo(m); setSelected(null); inputRef.current?.focus() }
  async function removeMsg(m) {
    if (!confirm('Delete this message for everyone?')) return
    setSelected(null)
    const { error } = await supabase.rpc('delete_message', { mid: m.id })
    if (error) return notify(error.message)
    setMessages((ms) => ms.map((x) => (x.id === m.id ? { ...x, deleted: true, body: 'deleted' } : x)))
  }
  function jump(id) {
    const el = document.getElementById('msg-' + id)
    if (!el) return
    el.scrollIntoView({ behavior: 'smooth', block: 'center' })
    el.classList.add('flash')
    setTimeout(() => el.classList.remove('flash'), 1200)
  }
  function toggleSound() {
    unlockSound()
    if (!soundOn) playPing()
    setSoundOn((v) => !v)
  }

  const mine = voiceState[me]
  const inVoice = !!mine
  const voiceCount = Object.keys(voiceState).length
  async function joinVoice() {
    try { await voiceRef.current.join() } catch (e) { notify(e.message || 'Microphone access is needed for voice.') }
  }
  useEffect(() => {
    if (!inVoice) return
    const refresh = async () => {
      setMics(await voiceRef.current.mics())
      setMicId(voiceRef.current.deviceId)
    }
    refresh()
    navigator.mediaDevices.addEventListener('devicechange', refresh)
    return () => navigator.mediaDevices.removeEventListener('devicechange', refresh)
  }, [inVoice])
  useEffect(() => {
    if (!inVoice) { setPeerState({}); setBlocked(false); return }
    setHeard(false); setQuiet(false)
    const t = setTimeout(() => setQuiet(true), 6000)
    return () => clearTimeout(t)
  }, [inVoice])
  const connLabel = { connected: ['Audio connected', 'ok'], failed: ["Can't connect audio", 'bad'], disconnected: ['Reconnecting…', 'warn'] }
  async function pickMic(id) {
    try { await voiceRef.current.changeMic(id); setMicId(id) } catch (e) { notify('Could not use that microphone: ' + e.message) }
  }
  const canKick = (m) => m.user_id !== me && ((myRole === 'owner' && m.role !== 'owner') || (myRole === 'mod' && m.role === 'member'))
  const time = (t) => (t ? new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '')

  return (
    <div className="room" data-tab={tab}>
      <header className="room-head">
        <div className="rh-title">
          <h1>{room.name}</h1>
          <span className="muted">
            {members.length}{room.max_members ? ` / ${room.max_members}` : ''} in room{room.topic ? ` · ${room.topic}` : ''}
          </span>
        </div>
        <div className="topbar-r">
          <button className="btn ghost sm" onClick={toggleSound} title={soundOn ? 'Message sound on' : 'Message sound off'} aria-label="Toggle message sound">
            <Icon n={soundOn ? 'bell' : 'bellOff'} size={16} />
          </button>
          <ThemePicker theme={theme} setTheme={setTheme} />
          <button className="btn danger-soft sm" onClick={leave}>
            <Icon n="logout" size={16} /> <span className="hide-sm">{myRole === 'owner' ? 'Close room' : 'Leave'}</span>
          </button>
        </div>
      </header>

      <div className="voicebar card">
        {!inVoice ? (
          <>
            <div className="vb-info">
              <span className="vb-icon"><Icon n="mic" /></span>
              <div><b>Voice</b><div className="muted">{voiceCount ? `${voiceCount} talking now` : 'Nobody in voice yet'}</div></div>
            </div>
            <button className="btn primary" onClick={joinVoice}><Icon n="mic" /> Join voice</button>
          </>
        ) : (
          <>
            <div className="vb-info grow">
              <span className={'vb-icon live' + (mine.muted ? ' off' : '')}><Icon n={mine.muted ? 'micOff' : 'mic'} /></span>
              <div className="vb-meter">
                <div className="meter"><i style={{ width: level * 100 + '%' }} /></div>
                <select value={micId} onChange={(e) => pickMic(e.target.value)} aria-label="Microphone">
                  {mics.map((d, i) => <option key={d.deviceId} value={d.deviceId}>{d.label || `Microphone ${i + 1}`}</option>)}
                </select>
              </div>
            </div>
            <div className="vb-actions">
              <button className={'btn ' + (mine.muted ? 'warn' : 'soft')} onClick={() => voiceRef.current.setMuted(!mine.muted)}>
                <Icon n={mine.muted ? 'micOff' : 'mic'} /> {mine.muted ? 'Unmute' : 'Mute'}
              </button>
              <button className="btn danger-soft" onClick={() => voiceRef.current.leave()}>Leave voice</button>
            </div>
          </>
        )}
      </div>

      {inVoice && blocked && (
        <button className="banner" onClick={() => voiceRef.current.unlock()}>🔊 Tap here to turn on sound (your browser blocked it)</button>
      )}
      {inVoice && quiet && !heard && !mine.muted && (
        <div className="banner warn">We can't hear your mic. Pick another microphone above, or check mic permission in your browser and system settings.</div>
      )}
      {inVoice && Object.values(peerState).includes('failed') && (
        <div className="banner bad">Couldn't connect audio with someone. Their network or yours is blocking direct connections (common on office, college or some mobile networks). Try another network. Chat still works.</div>
      )}

      <div className="room-main">
        <section className="card panel panel-chat">
          <div className="messages" onClick={() => setSelected(null)}>
            {messages.length === 0 && <p className="muted center-text">No messages yet. Say hello 👋</p>}
            {messages.map((m) => {
              const orig = m.reply_to ? messages.find((x) => x.id === m.reply_to) : null
              const sel = selected === m.id
              return (
                <div key={m.id} id={'msg-' + m.id} className={'msg' + (m.user_id === me ? ' mine' : '') + (sel ? ' sel' : '')}>
                  {m.user_id !== me && <span className="who">{m.nickname || 'Someone'}</span>}
                  <div
                    className={'bubble' + (m.deleted ? ' gone' : '')}
                    onClick={(e) => { e.stopPropagation(); if (!m.deleted) setSelected(sel ? null : m.id) }}
                  >
                    {m.reply_to && !m.deleted && (
                      <button type="button" className="quote" onClick={(e) => { e.stopPropagation(); jump(m.reply_to) }}>
                        <b>{orig?.nickname || 'Message'}</b>
                        <span>{orig ? (orig.deleted ? 'Message deleted' : orig.body) : 'Earlier message'}</span>
                      </button>
                    )}
                    {m.deleted ? <em>This message was deleted</em> : m.body}
                    <time>{time(m.created_at)}</time>
                  </div>
                  {sel && (
                    <div className="msg-actions">
                      <button className="btn soft xs" onClick={(e) => { e.stopPropagation(); startReply(m) }}><Icon n="reply" size={14} /> Reply</button>
                      {canDelete(m) && (
                        <button className="btn danger-soft xs" onClick={(e) => { e.stopPropagation(); removeMsg(m) }}><Icon n="trash" size={14} /> Delete</button>
                      )}
                    </div>
                  )}
                </div>
              )
            })}
            <div ref={endRef} />
          </div>
          {replyTo && (
            <div className="replying">
              <Icon n="reply" size={16} />
              <div><b>Replying to {replyTo.nickname || 'message'}</b><span>{replyTo.body}</span></div>
              <button type="button" className="btn ghost xs" onClick={() => setReplyTo(null)} aria-label="Cancel reply"><Icon n="x" size={14} /></button>
            </div>
          )}
          <form className="composer" onSubmit={send}>
            <input ref={inputRef} maxLength={1000} placeholder="Type a message…" value={text} onChange={(e) => setText(e.target.value)} />
            <button className="btn primary round" aria-label="Send" disabled={!text.trim()}><Icon n="send" /></button>
          </form>
        </section>

        <aside className="card panel panel-people">
          <h3 className="ptitle"><Icon n="users" size={16} /> In this room · {members.length}</h3>
          <div className="people">
            {members.map((m) => {
              const v = voiceState[m.user_id]
              return (
                <div key={m.user_id} className="person">
                  <Avatar name={m.nickname} />
                  <div className="pname">
                    <span>{m.nickname}{m.user_id === me ? ' (you)' : ''}</span>
                    {m.role !== 'member' && <small className="badge">{m.role === 'owner' ? 'Host' : 'Mod'}</small>}
                    {inVoice && v && m.user_id !== me && (() => {
                      const [txt, cls] = connLabel[peerState[m.user_id]] || ['Connecting…', 'warn']
                      return <small className={'conn ' + cls}>{txt}</small>
                    })()}
                  </div>
                  {v && <span className={'vi ' + (v.muted ? 'off' : 'on')}><Icon n={v.muted ? 'micOff' : 'mic'} size={14} /></span>}
                  <div className="actions">
                    {myRole === 'owner' && m.role !== 'owner' && (
                      <button className="btn ghost xs" onClick={() => toggleMod(m)} title={m.role === 'mod' ? 'Remove mod' : 'Make mod'}>
                        <Icon n="shield" size={14} />
                      </button>
                    )}
                    {canKick(m) && (
                      <button className="btn danger-soft xs" onClick={() => kick(m)}><Icon n="ban" size={14} /> Kick</button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </aside>
      </div>

      <nav className="tabs">
        <button className={tab === 'chat' ? 'on' : ''} onClick={() => setTab('chat')}><Icon n="chat" /> Chat</button>
        <button className={tab === 'people' ? 'on' : ''} onClick={() => setTab('people')}><Icon n="users" /> People · {members.length}</button>
      </nav>
    </div>
  )
}

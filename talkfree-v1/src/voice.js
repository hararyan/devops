import { supabase } from './supabase'

// Group voice using a WebRTC mesh. Supabase Realtime (a private channel per room)
// carries presence (who is in voice) and the offer/answer/ICE signaling.
const ICE = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
}
export const MAX_VOICE = 6

export class Voice {
  constructor(roomId, me, nickname, onChange) {
    this.roomId = roomId
    this.me = me
    this.nickname = nickname
    this.onChange = onChange
    this.pcs = new Map()
    this.audios = new Map()
    this.queued = new Map()
    this.stream = null
    this.muted = false
  }

  start() {
    this.ch = supabase.channel(`voice:${this.roomId}`, {
      config: { private: true, presence: { key: this.me } },
    })
    this.ch
      .on('presence', { event: 'sync' }, () => this.sync())
      .on('broadcast', { event: 'signal' }, ({ payload }) => this.onSignal(payload))
      .subscribe()
  }

  async join() {
    if (Object.keys(this.ch.presenceState()).length >= MAX_VOICE) {
      throw new Error(`Voice is full (max ${MAX_VOICE} people). You can still chat.`)
    }
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    })
    this.muted = false
    await this.ch.track({ nickname: this.nickname, muted: false })
  }

  async leave() {
    if (this.stream) this.stream.getTracks().forEach((t) => t.stop())
    this.stream = null
    for (const id of [...this.pcs.keys()]) this.drop(id)
    try { await this.ch.untrack() } catch {}
  }

  setMuted(m) {
    if (!this.stream) return
    this.muted = m
    this.stream.getAudioTracks().forEach((t) => (t.enabled = !m))
    this.ch.track({ nickname: this.nickname, muted: m })
  }

  stop() {
    this.leave()
    supabase.removeChannel(this.ch)
  }

  sync() {
    const raw = this.ch.presenceState()
    const state = {}
    for (const k in raw) state[k] = raw[k][0]
    this.onChange(state)
    if (!this.stream || !state[this.me]) return
    for (const id of Object.keys(state)) {
      // the peer with the smaller id makes the offer, so both sides never offer at once
      if (id !== this.me && !this.pcs.has(id) && this.me < id) this.connect(id)
    }
    for (const id of [...this.pcs.keys()]) if (!state[id]) this.drop(id)
  }

  send(to, msg) {
    this.ch.send({ type: 'broadcast', event: 'signal', payload: { to, from: this.me, ...msg } })
  }

  make(id) {
    const pc = new RTCPeerConnection(ICE)
    this.pcs.set(id, pc)
    this.stream.getTracks().forEach((t) => pc.addTrack(t, this.stream))
    pc.onicecandidate = (e) => e.candidate && this.send(id, { type: 'ice', candidate: e.candidate })
    pc.ontrack = (e) => {
      let a = this.audios.get(id)
      if (!a) {
        a = document.createElement('audio')
        a.autoplay = true
        document.body.appendChild(a)
        this.audios.set(id, a)
      }
      a.srcObject = e.streams[0]
      a.play().catch(() => {})
    }
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed') {
        this.drop(id)
        setTimeout(() => this.stream && this.sync(), 2000)
      }
    }
    return pc
  }

  async connect(id) {
    const pc = this.make(id)
    const offer = await pc.createOffer()
    await pc.setLocalDescription(offer)
    this.send(id, { type: 'offer', sdp: pc.localDescription })
  }

  drop(id) {
    this.pcs.get(id)?.close()
    this.pcs.delete(id)
    this.queued.delete(id)
    const a = this.audios.get(id)
    if (a) { a.srcObject = null; a.remove() }
    this.audios.delete(id)
  }

  async flush(id, pc) {
    for (const c of this.queued.get(id) || []) await pc.addIceCandidate(c).catch(() => {})
    this.queued.delete(id)
  }

  async onSignal(p) {
    if (p.to !== this.me || !this.stream) return
    try {
      if (p.type === 'offer') {
        if (this.pcs.has(p.from)) this.drop(p.from)
        const pc = this.make(p.from)
        await pc.setRemoteDescription(p.sdp)
        await this.flush(p.from, pc)
        const answer = await pc.createAnswer()
        await pc.setLocalDescription(answer)
        this.send(p.from, { type: 'answer', sdp: pc.localDescription })
      } else if (p.type === 'answer') {
        const pc = this.pcs.get(p.from)
        if (pc && pc.signalingState === 'have-local-offer') {
          await pc.setRemoteDescription(p.sdp)
          await this.flush(p.from, pc)
        }
      } else if (p.type === 'ice') {
        const pc = this.pcs.get(p.from)
        if (pc && pc.remoteDescription) await pc.addIceCandidate(p.candidate).catch(() => {})
        else this.queued.set(p.from, [...(this.queued.get(p.from) || []), p.candidate])
      }
    } catch (e) {
      console.warn('signal error', e)
    }
  }
}

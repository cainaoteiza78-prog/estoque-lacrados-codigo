// Retorno sonoro a cada bipe (o leitor nem sempre apita sozinho).
let ctx: AudioContext | null = null

function tone(freq: number, start: number, dur: number, gain = 0.08) {
  ctx ??= new AudioContext()
  const o = ctx.createOscillator()
  const g = ctx.createGain()
  o.type = 'sine'
  o.frequency.value = freq
  g.gain.setValueAtTime(gain, ctx.currentTime + start)
  g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + start + dur)
  o.connect(g).connect(ctx.destination)
  o.start(ctx.currentTime + start)
  o.stop(ctx.currentTime + start + dur)
}

export const beep = {
  ok() {
    try { tone(1320, 0, 0.09) } catch { /* sem áudio */ }
  },
  done() {
    try { tone(988, 0, 0.1); tone(1480, 0.11, 0.16) } catch { /* sem áudio */ }
  },
  error() {
    try { tone(220, 0, 0.16, 0.12); tone(180, 0.18, 0.22, 0.12) } catch { /* sem áudio */ }
  },
}

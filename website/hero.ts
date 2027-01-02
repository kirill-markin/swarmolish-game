import { playVideo, pauseVideo } from '../src/locale/en/landing.ts'

function enablePlayback(video: HTMLVideoElement, toggle: HTMLButtonElement): void {
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  function play() {
    video.play().catch(error => {
      if (error.name !== 'NotAllowedError' && error.name !== 'AbortError') console.warn('Cannot play the siege video.', error)
    })
  }
  toggle.hidden = false
  toggle.onclick = () => video.paused ? play() : video.pause()
  function update() {
    toggle.dataset.playing = String(!video.paused)
    toggle.setAttribute('aria-label', video.paused ? playVideo : pauseVideo)
  }
  video.onplay = update
  video.onpause = update
  motion.onchange = () => { if (motion.matches) video.pause() }
  if (!motion.matches) play()
}

const video = document.querySelector<HTMLVideoElement>('#gameplay')
if (video) enablePlayback(video, document.querySelector<HTMLButtonElement>('#toggle-gameplay')!)

// Turns the frames `npm run screenshots` records into out/frames/<name>/ into docs/<name>.gif.
// Needs ffmpeg on PATH, or its path in the FFMPEG environment variable.
import { execFileSync } from 'child_process'
import { existsSync, readdirSync, statSync } from 'fs'
import { join } from 'path'

const ffmpeg = process.env.FFMPEG ?? 'ffmpeg'
const frames = join('out', 'frames')
if (!existsSync(frames)) throw new Error('No frames: run npm run screenshots first.')

for (const name of readdirSync(frames)) {
  const out = join('docs', `${name}.gif`)
  const filter = 'scale=960:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=96:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle'
  execFileSync(ffmpeg, ['-y', '-loglevel', 'error', '-framerate', '10', '-i', join(frames, name, '%04d.png'), '-vf', filter, '-loop', '0', out], { stdio: 'inherit' })
  console.log(`${out} ${(statSync(out).size / 1024).toFixed(0)} KB`)
}
